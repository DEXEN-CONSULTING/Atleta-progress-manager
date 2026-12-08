// Herramientas de rutinas (plantillas): list_routines, get_routine, create_routine, update_routine,
// edit_routine, duplicate_routine y archive_routine. Todas pasan por los procedimientos routines.*
// (mismas reglas de rol, flag `evaluation` y visibilidad de ejercicios que la web). Las ediciones
// atómicas (add_exercise, update_sets…) son las habilidades del editor (tools/skills.ts).

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z, ZodError } from "zod"
import { applyEdits, editOpSchema, RoutineEditError } from "../../services/ai-routine-edits"
import { applyEnduranceEdits, ENDURANCE_EDIT_OP_NAMES, EnduranceEditError, MAX_ENDURANCE_EDIT_OPS } from "../../services/endurance-edits"
import { normalizeText } from "../../services/ai-routine-editor/avoid"
import { buildEnduranceView, type EnduranceView } from "../../services/endurance-view"
import { MAX_ENDURANCE_NODES } from "../../services/endurance-content-schema"
import { normalizeEnduranceContent, ROUTINE_DISCIPLINES } from "../../services/endurance-content-input"
import { normalizeRoutineContent, routineContentInputSchema } from "../../services/routine-content-input"
import { todayUtc } from "../../services/session-assign"
import { DEFAULT_KIND_POSITION, ROUTINE_KINDS } from "../../services/routine-kind"
import { resolveTeamId } from "../context"
import { McpToolError } from "../errors"
import { toRoutineSummary, toRoutineView } from "../format"
import { registerAtletaTool } from "../tool"
import type { McpToolContext } from "../types"
import { attributeFiltersInput, attributesField, attributesInput } from "./template-attributes"
import {
  compactChanges,
  expectedUpdatedAtInput,
  knownExercises,
  loadRoutineForEdit,
  referencedExerciseIds,
  routineIdInput,
  saveRoutineContent,
} from "./skills"

const MAX_EDIT_OPS = 25
const DEFAULT_LIST_LIMIT = 50
const MAX_LIST_LIMIT = 100

const kindInput = z
  .enum(ROUTINE_KINDS)
  .describe(`Tipo del entrenamiento: warmup (calentamiento), main (principal) o recovery (recuperación). Orden por defecto en el día: warmup ${DEFAULT_KIND_POSITION.warmup}, main ${DEFAULT_KIND_POSITION.main}, recovery ${DEFAULT_KIND_POSITION.recovery}. Las evaluaciones no tienen tipo.`)

const teamIdInput = z.string().uuid().optional().describe("Equipo; omítelo si solo eres coach de uno (ver whoami)")

const CONTENT_HELP =
  "Contenido: { items: [...] } con hasta 20 elementos; cada uno es un ejercicio { type: \"exercise\", exerciseId, sets, restSeconds?, tempo?, goal?, notes?, perSide? } o un circuito { type: \"block\", name?, rounds 2–20, restBetweenRoundsSeconds?, exercises[1..10] }. `sets` es una lista de series o el atajo { count, setType, targetReps?, … }. Formato completo en el resource atleta://guia/contenido-rutina."

// Schema PUBLICADO de `endurance`: compacto a propósito. El schema completo (enduranceContentInputSchema, con
// pasos anidados sin $ref) pesaba ~8.000 caracteres por herramienta en tools/list (límite de ~80.000 en
// adversarial.itest.ts); aquí se describe el formato en texto y se valida completo en run()
// (normalizeEnduranceContent), con errores por ruta igual que cualquier otro campo.
export const enduranceCompactSchema = z
  .object({
    environment: z.enum(["pool_25", "pool_50", "open_water", "indoor", "outdoor", "track", "trail"]).optional(),
    notes: z.string().max(2000).optional(),
    steps: z.array(z.object({ type: z.enum(["step", "repeat"]) }).passthrough()).max(MAX_ENDURANCE_NODES),
  })

const ENDURANCE_HELP =
  "Contenido de resistencia (natación, ciclismo, carrera): { environment?, notes?, steps: [...] }. Cada paso es { type: \"step\", phase: warmup|main|cooldown|drills|recovery, measure: { kind: \"distance\", meters } | { kind: \"time\", seconds } | { kind: \"open\" }, target?: { zone?, zoneTo?, rpe?, paceSecondsPer100m?, paceSecondsPerKm?, powerPctFtp?, cadenceRpm? }, swim?: { stroke?: free|back|breast|fly|im|choice, variant?: full|kick|pull|drill, equipment?: [pull_buoy|paddles|fins|kickboard|snorkel] }, rest?: { kind: \"rest\" | \"sendoff\", seconds }, label?, notes? } o una repetición { type: \"repeat\", times 2–50, steps[], restAfterSeconds?, label? } (hasta 2 niveles). El id de pasos y bloques es opcional; conserva el de los que no cambien. Se valida completo al guardar; guía y ejemplos en atleta://guia/resistencia. No uses `content` junto con `endurance`."

const ENDURANCE_EDIT_HELP =
  `Edita una rutina de resistencia (natación, ciclismo, carrera) con 1 a ${MAX_ENDURANCE_EDIT_OPS} operaciones en orden; se guardan juntas y es atómica (si una falla no se aplica ninguna). Los nodeId/parentId (pasos y bloques repeat) salen de get_routine format "detail"; los nodos nuevos reciben id (se devuelve en changes). Cada operación es { op, … }: ` +
  "add_step { parentId?, index?, step } y add_repeat { parentId?, index?, repeat } (sin parentId en la raíz; sin index al final; step/repeat con el formato de create_routine.endurance), " +
  "update_step { nodeId, patch: { phase?, measure?, target?, swim?, rest?, label?, notes? } } (merge parcial: target y swim se mezclan campo a campo; null borra el campo o el objeto entero; measure y rest se reemplazan), " +
  "update_repeat { nodeId, patch: { times?, restAfterSeconds?, label? } } (null borra), remove_node { nodeId } (un bloque se quita con sus pasos), " +
  "move_node { nodeId, parentId?, index } (index = posición final en el destino; sin parentId a la raíz), set_meta { notes?, environment? } (null borra). " +
  "Cada operación debe dejar la sesión válida. Guarda en la rutina (no es borrador): confirma con el usuario. expectedUpdatedAt opcional (CONFLICT si la rutina cambió). Devuelve updatedAt, changes y lines (notación de la sesión resultante)."

/** Sin el flag `evaluation` la categoría solo admite "training" (igual que en la web). */
function categoryInput(ctx: McpToolContext) {
  return (ctx.features.has("evaluation") ? z.enum(["training", "evaluation"]) : z.enum(["training"])) as z.ZodEnum<["training", "evaluation"]>
}

/**
 * Parámetros de resistencia (`discipline`, `endurance`): solo se publican con el flag `endurance`; sin él el
 * schema es estricto y rechaza esos campos como desconocidos.
 */
function enduranceInputs(ctx: McpToolContext, opts: { discipline: boolean }) {
  const shape = {
    discipline: z.enum(ROUTINE_DISCIPLINES).optional().describe("Disciplina: strength (por defecto, usa content) o swim, bike, run (exigen endurance)"),
    endurance: enduranceCompactSchema.optional().describe(ENDURANCE_HELP),
  }
  return onlyWithEndurance(ctx, opts.discipline ? shape : ({ endurance: shape.endurance } as typeof shape))
}

/** Los parámetros de `shape` solo se publican con el flag `endurance` (el tipo es el completo; sin flag no existen). */
function onlyWithEndurance<T extends z.ZodRawShape>(ctx: McpToolContext, shape: T): T {
  return ctx.features.has("endurance") ? shape : ({} as T)
}

/** Valida y normaliza `endurance`; los errores de zod llevan la ruta completa (`endurance.steps.0.measure`). */
function normalizeEndurance(input: unknown, discipline: "swim" | "bike" | "run") {
  try {
    return normalizeEnduranceContent(input, discipline)
  } catch (err) {
    if (err instanceof ZodError) throw new ZodError(err.issues.map((i) => ({ ...i, path: ["endurance", ...i.path] })))
    throw err
  }
}

/** Zonas vigentes hoy del atleta (permisos de zones.get: coach del equipo o el propio atleta) → estimación y líneas. */
async function enduranceViewFor(ctx: McpToolContext, r: { teamId: string; discipline: string; endurance: NonNullable<Awaited<ReturnType<McpToolContext["caller"]["routines"]["get"]>>["endurance"]> }, athleteId: string | undefined): Promise<EnduranceView | undefined> {
  if (!athleteId) return undefined
  const discipline = r.discipline as "swim" | "bike" | "run"
  const eff = await ctx.caller.zones.get({ teamId: r.teamId, athleteId, discipline, date: todayUtc(ctx.now()) })
  return buildEnduranceView(r.endurance, eff?.zones, eff?.reference?.ftp)
}

export function registerRoutineTools(server: McpServer, ctx: McpToolContext): void {
  const category = categoryInput(ctx)

  registerAtletaTool(server, ctx, {
    name: "list_routines",
    title: "Listar rutinas",
    description:
      "Lista las rutinas (plantillas) de un equipo, de la editada más recientemente a la más antigua, con su id, categoría, tipo (kind), updatedAt y tamaño. `query` filtra por nombre (sin distinguir acentos ni mayúsculas). Las archivadas solo salen con includeArchived." + (ctx.features.has("endurance") ? " Las de resistencia traen su disciplina (discipline filtra por ella); attributeFilters filtra por attributes (deporte, distancia, nivel, contenido)." : ""),
    scope: "atleta:read",
    input: {
      teamId: teamIdInput,
      category: category.optional(),
      kind: kindInput.optional().describe("Solo entrenamientos de este tipo"),
      ...onlyWithEndurance(ctx, { discipline: z.enum(ROUTINE_DISCIPLINES).optional().describe("Solo rutinas de esta disciplina (strength, swim, bike, run)") }),
      ...attributeFiltersInput(ctx),
      query: z.string().max(80).optional(),
      includeArchived: z.boolean().optional(),
      limit: z.number().int().min(1).max(MAX_LIST_LIMIT).optional().describe(`Por defecto ${DEFAULT_LIST_LIMIT}`),
    },
    async run(args, ctx) {
      const teamId = await resolveTeamId(ctx, args.teamId, "member")
      const rows = await ctx.caller.routines.list({ teamId, category: args.category, kind: args.kind, includeArchived: args.includeArchived, discipline: args.discipline, ...args.attributeFilters })
      const needle = args.query ? normalizeText(args.query) : ""
      const matching = rows
        .filter((r) => !needle || normalizeText(r.name).includes(needle))
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      return { teamId, total: matching.length, routines: matching.slice(0, args.limit ?? DEFAULT_LIST_LIMIT).map((r) => ({ ...toRoutineSummary(r), ...attributesField(ctx, r) })) }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "get_routine",
    title: "Ver rutina",
    description:
      "Devuelve una rutina con su updatedAt (para expectedUpdatedAt). format \"outline\" (por defecto): elementos legibles con sus ids (itemId de las herramientas de edición), nombre del ejercicio y series resumidas. format \"detail\": `content` en el formato exacto que acepta update_routine, más exerciseNames." + (ctx.features.has("endurance") ? " Rutinas de resistencia: \"outline\" devuelve `lines` (notación) y `estimate` (duración, distancia y minutos por zona); con athleteId usa las zonas vigentes hoy de ese atleta (coach del equipo), sin él ritmos por defecto (estimate.estimated: true); \"detail\" devuelve `endurance` (con ids, listo para update_routine)." : ""),
    scope: "atleta:read",
    input: {
      routineId: routineIdInput,
      format: z.enum(["outline", "detail"]).optional(),
      ...onlyWithEndurance(ctx, { athleteId: z.string().min(1).optional().describe("Solo resistencia: atleta cuyas zonas vigentes hoy se usan para estimar y mostrar (athleteId de list_athletes)") }),
    },
    async run(args, ctx) {
      const r = await ctx.caller.routines.get({ id: args.routineId })
      const format = args.format ?? "outline"
      // Las zonas solo importan en el outline de resistencia; fuerza y detail no hacen la consulta
      const view = r.endurance && format === "outline" ? await enduranceViewFor(ctx, { ...r, endurance: r.endurance }, args.athleteId) : undefined
      return { ...toRoutineView(r, format, { view }), ...attributesField(ctx, r) }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "create_routine",
    title: "Crear rutina",
    description:
      `Crea una rutina (plantilla) en un equipo del que eres coach, vacía o con contenido. Los exerciseId salen de search_exercises. ${CONTENT_HELP} Confirma con el usuario antes de guardarla.`,
    scope: "atleta:write",
    annotations: { destructiveHint: false },
    input: {
      teamId: teamIdInput,
      name: z.string().trim().min(1).max(120),
      category: category.optional().describe("Por defecto \"training\""),
      kind: kindInput.optional().describe("Solo entrenamientos; por defecto \"main\""),
      content: routineContentInputSchema.optional(),
      ...enduranceInputs(ctx, { discipline: true }),
      ...attributesInput(ctx),
    },
    async run(args, ctx) {
      const teamId = await resolveTeamId(ctx, args.teamId, "coach")
      const discipline = args.discipline ?? "strength"
      if (discipline === "strength") {
        if (args.endurance) throw new McpToolError("INVALID_INPUT", "`endurance` solo aplica a rutinas de natación, ciclismo o carrera: indica discipline (swim, bike o run) o usa `content` para fuerza.")
      } else {
        if (args.content) throw new McpToolError("INVALID_INPUT", `Una rutina de ${discipline} usa \`endurance\`, no \`content\` (que es para fuerza).`)
        if (!args.endurance) throw new McpToolError("INVALID_INPUT", `Una rutina de ${discipline} requiere \`endurance\` con sus pasos (formato en atleta://guia/resistencia).`)
      }
      const r = discipline === "strength"
        ? await ctx.caller.routines.create({ teamId, name: args.name, category: args.category ?? "training", kind: args.kind, content: args.content ? normalizeRoutineContent(args.content) : undefined, attributes: args.attributes })
        : await ctx.caller.routines.create({ teamId, name: args.name, category: args.category ?? "training", kind: args.kind, discipline, content: normalizeEndurance(args.endurance, discipline), attributes: args.attributes })
      return {
        routineId: r!.id, teamId, name: r!.name, kind: r!.kind, ...(r!.endurance && { discipline: r!.discipline }),
        updatedAt: r!.updatedAt.toISOString(), itemCount: r!.endurance ? r!.endurance.steps.length : r!.content.items.length,
      }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "update_routine",
    title: "Reemplazar rutina",
    description:
      `Renombra una rutina, cambia su tipo (kind) y/o reemplaza TODO su contenido (para cambios puntuales usa edit_routine o las herramientas de edición). Exige expectedUpdatedAt: si la rutina cambió desde que la leíste falla con CONFLICT. Conserva el id de cada elemento que no cambie (get_routine format "detail") para no perder su historial. ${CONTENT_HELP}` + (ctx.features.has("endurance") ? " Rutinas de resistencia: se reemplazan completas con `endurance` (get_routine format \"detail\" lo devuelve con ids), no con `content`." : ""),
    scope: "atleta:write",
    annotations: { destructiveHint: true, idempotentHint: true },
    input: {
      routineId: routineIdInput,
      expectedUpdatedAt: z.string().datetime({ offset: true }).describe("updatedAt que leíste con get_routine"),
      name: z.string().trim().min(1).max(120).optional(),
      kind: kindInput.optional().describe("Cambia el tipo (solo entrenamientos)"),
      content: routineContentInputSchema.optional(),
      ...enduranceInputs(ctx, { discipline: false }),
      ...attributesInput(ctx),
    },
    async run(args, ctx) {
      if (args.name === undefined && args.content === undefined && args.endurance === undefined && args.kind === undefined && args.attributes === undefined) {
        throw new McpToolError("INVALID_INPUT", ctx.features.has("endurance") ? "Indica name, kind, content, endurance, attributes o varios." : "Indica name, kind, content o varios.")
      }
      if (args.content !== undefined && args.endurance !== undefined) {
        throw new McpToolError("INVALID_INPUT", "Usa `content` (fuerza) o `endurance` (natación, ciclismo, carrera), no los dos.")
      }
      let content: ReturnType<typeof normalizeRoutineContent> | ReturnType<typeof normalizeEnduranceContent> | undefined
      if (args.endurance || (args.content && ctx.features.has("endurance"))) {
        // La disciplina no se puede cambiar (D29): el contenido debe corresponder a la de la rutina guardada
        const current = await ctx.caller.routines.get({ id: args.routineId })
        if (args.endurance) {
          if (current.discipline === "strength") throw new McpToolError("INVALID_INPUT", "Esta rutina es de fuerza: usa `content`, no `endurance`. La disciplina de una rutina no se puede cambiar (duplica o crea otra).")
          content = normalizeEndurance(args.endurance, current.discipline as "swim" | "bike" | "run")
        } else if (current.discipline !== "strength") {
          throw new McpToolError("INVALID_INPUT", `Esta rutina es de ${current.discipline}: usa \`endurance\`, no \`content\`.`)
        }
      }
      if (!content && args.content) content = normalizeRoutineContent(args.content)
      const updated = content
        ? await ctx.caller.routines.updateContent({
            id: args.routineId,
            content,
            name: args.name,
            kind: args.kind,
            attributes: args.attributes,
            expectedUpdatedAt: args.expectedUpdatedAt,
          })
        : await ctx.caller.routines.rename({ id: args.routineId, name: args.name, kind: args.kind, attributes: args.attributes, expectedUpdatedAt: args.expectedUpdatedAt })
      return {
        routineId: updated.id, name: updated.name, kind: updated.kind, ...(updated.endurance && { discipline: updated.discipline }),
        updatedAt: updated.updatedAt.toISOString(), itemCount: updated.endurance ? updated.endurance.steps.length : updated.content.items.length,
      }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "edit_routine",
    title: "Editar rutina (varias operaciones)",
    description:
      `Aplica de 1 a ${MAX_EDIT_OPS} operaciones de edición en orden y las guarda juntas; es atómica: si una falla no se aplica ninguna. Cada operación es { op, … } con op = add_exercise, replace_exercise, remove_item, move_item, update_sets, update_item_fields o update_block (mismos campos que la herramienta homónima). Los itemId salen de get_routine; los ids de ejercicios o bloques creados en la misma llamada no se conocen hasta la respuesta. expectedUpdatedAt opcional (CONFLICT si la rutina cambió).`,
    scope: "atleta:write",
    annotations: { destructiveHint: true, idempotentHint: false },
    input: {
      routineId: routineIdInput,
      expectedUpdatedAt: expectedUpdatedAtInput,
      ops: z.array(editOpSchema).min(1).max(MAX_EDIT_OPS),
    },
    async run(args, ctx) {
      const { routine, expected } = await loadRoutineForEdit(ctx, args.routineId, args.expectedUpdatedAt)
      const { known, names } = await knownExercises(ctx, routine, referencedExerciseIds(args.ops))
      let edited: ReturnType<typeof applyEdits>
      try {
        edited = applyEdits(routine.content, args.ops, { knownExerciseIds: known, exerciseNames: names, allowFixedKg: true, allowPercentRm: true })
      } catch (err) {
        if (!(err instanceof RoutineEditError)) throw err
        const where = err.opIndex !== undefined ? `Operación ${err.opIndex + 1} (${args.ops[err.opIndex]?.op}): ` : ""
        throw new McpToolError("BAD_REQUEST", `${where}${err.message} No se aplicó ningún cambio.`, err.opIndex !== undefined ? { opIndex: err.opIndex } : undefined)
      }
      const updated = await saveRoutineContent(ctx, args.routineId, edited.content, expected)
      return { routineId: args.routineId, updatedAt: updated.updatedAt.toISOString(), changes: compactChanges(edited.changes) }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "edit_endurance_routine",
    title: "Editar rutina de resistencia (varias operaciones)",
    description: ENDURANCE_EDIT_HELP,
    scope: "atleta:write",
    feature: "endurance",
    annotations: { destructiveHint: true, idempotentHint: false },
    input: {
      routineId: routineIdInput,
      expectedUpdatedAt: expectedUpdatedAtInput,
      // Schema compacto (D45): el formato de cada operación va en la descripción y se valida completo aquí
      ops: z.array(z.object({ op: z.enum(ENDURANCE_EDIT_OP_NAMES) }).passthrough()).min(1).max(MAX_ENDURANCE_EDIT_OPS),
    },
    async run(args, ctx) {
      const { routine, expected } = await loadRoutineForEdit(ctx, args.routineId, args.expectedUpdatedAt, "endurance")
      let edited: ReturnType<typeof applyEnduranceEdits>
      try {
        edited = applyEnduranceEdits(routine.endurance!, args.ops)
      } catch (err) {
        if (err instanceof EnduranceEditError) throw new McpToolError("BAD_REQUEST", `${err.message}. No se aplicó ningún cambio.`, { opIndex: err.opIndex })
        if (err instanceof ZodError) throw new ZodError(err.issues.map((i) => ({ ...i, path: ["ops", ...i.path] })))
        throw err
      }
      const updated = await saveRoutineContent(ctx, args.routineId, edited.content, expected)
      const view = buildEnduranceView(edited.content)
      return { routineId: args.routineId, updatedAt: updated.updatedAt.toISOString(), changes: edited.changes, lines: view.lines }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "duplicate_routine",
    title: "Duplicar rutina",
    description: "Copia una rutina (con ids nuevos) en el mismo equipo. Sin name se llama \"<nombre> (copia)\".",
    scope: "atleta:write",
    annotations: { destructiveHint: false },
    input: { routineId: routineIdInput, name: z.string().trim().min(1).max(120).optional() },
    async run(args, ctx) {
      const copy = await ctx.caller.routines.duplicate({ id: args.routineId, name: args.name })
      return { routineId: copy!.id, name: copy!.name, updatedAt: copy!.updatedAt.toISOString() }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "archive_routine",
    title: "Archivar rutina",
    description:
      "Archiva una rutina (sale de list_routines y no se puede asignar; lo ya asignado no cambia) o la restaura con archived: false. Confirma con el usuario antes de archivar.",
    scope: "atleta:write",
    annotations: { destructiveHint: true, idempotentHint: true },
    input: { routineId: routineIdInput, archived: z.boolean().optional().describe("Por defecto true; false la restaura") },
    async run(args, ctx) {
      const r = await ctx.caller.routines.archive({ id: args.routineId, archived: args.archived ?? true })
      return { routineId: r.id, archived: r.archivedAt != null, updatedAt: r.updatedAt.toISOString() }
    },
  })
}
