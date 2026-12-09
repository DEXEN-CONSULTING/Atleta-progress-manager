// Herramientas MCP de planes de entrenamiento multi-semana (flag `training_plans`), el
// prompt `planificar_mesociclo`, la plantilla de resource atleta://planes/{planId} y el tipo
// "plan:<uuid>" de search/fetch. Todo llama al router plans.* con el caller del usuario
// (mismas reglas de rol y flag que la web). Ver docs/mcp.md, "Planes".

import { type McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { normalizeText } from "../../services/ai-routine-editor/avoid"
import {
  MAX_PLAN_WEEKS,
  MAX_PLAN_WORKOUTS,
  MAX_SCHEDULE_SESSIONS,
  MAX_ROUTINE_KEY_CHARS,
  planCancelAssignmentShape,
  planCreateShapeWith,
  planDuplicateShape,
  planEstimateInputSchema,
  boundedDateSchema,
  PLAN_DATE_RANGE,
  planInlineStrengthRoutineSchema,
  planScheduleShape,
  planUpdateShapeWith,
} from "../../services/training-plan-input"
import { ROUTINE_DISCIPLINES } from "../../services/endurance-content-input"
import { routineContentInputSchema } from "../../services/routine-content-input"
import { resolveTeamId } from "../context"
import { McpToolError } from "../errors"
import { toResourceError } from "../resources"
import { isToolAvailable, registerAtletaTool } from "../tool"
import type { McpToolContext } from "../types"
import { enduranceCompactSchema } from "./routines"
import { attributeFiltersInput, attributesInput } from "./template-attributes"
import { addSearchFetchProvider, webUrl, type FetchResult, type SearchResult } from "./search-fetch"

const FEATURE = "training_plans" as const
const teamIdInput = z.string().uuid().optional().describe("Equipo; si se omite, el único donde eres coach")

const CALENDAR_RULES =
  "Calendario: weekday ISO (1 = lunes … 7 = domingo); la semana 1 es la semana lunes–domingo que contiene startDate; " +
  "fecha = lunes de esa semana + (semana − 1)·7 + (weekday − 1). Los huecos antes de startDate, antes de hoy (UTC) o sin rutina se omiten y se reportan en skipped."

/**
 * Rutina nueva dentro de `routines[]`. Sin el flag `endurance` es la de fuerza de siempre (mismo schema publicado
 * que antes de P4b); con él admite también `discipline` + `endurance` (formato de create_routine, compacto: se
 * valida completo al guardar; D45, D47).
 */
function inlineRoutineInput(ctx: McpToolContext): z.ZodTypeAny {
  if (!ctx.features.has("endurance")) return planInlineStrengthRoutineSchema
  return z
    .object({
      key: z.string().trim().min(1).max(MAX_ROUTINE_KEY_CHARS).describe("Clave local para referenciarla desde workouts[].routineKey"),
      name: z.string().trim().min(1).max(120),
      content: routineContentInputSchema.optional().describe("Rutina de fuerza (sin discipline o con strength)"),
      discipline: z.enum(ROUTINE_DISCIPLINES).optional().describe("swim, bike o run: la rutina usa `endurance` en vez de `content`"),
      endurance: enduranceCompactSchema.optional().describe("Con discipline swim|bike|run: mismo formato que create_routine.endurance (atleta://guia/resistencia)"),
    })
    .strict()
}

// Borrador publicado para estimate_plan: compacto (D45). Las rutinas nuevas llevan `endurance` compacto o `content`
// sin tipar; plans.estimate valida todo con planEstimateInputSchema (mismos schemas que create_plan, D47).
const estimateDraftPublished = z
  .object({
    weeks: z.number().int().min(1).max(MAX_PLAN_WEEKS),
    routines: z
      .array(
        z
          .object({
            key: z.string().trim().min(1).max(MAX_ROUTINE_KEY_CHARS),
            name: z.string().trim().min(1).max(120),
            discipline: z.enum(ROUTINE_DISCIPLINES).optional(),
            content: z.object({}).passthrough().optional().describe("Fuerza: formato de create_routine.content"),
            endurance: z.object({}).passthrough().optional().describe("Formato de create_routine.endurance"),
          })
          .strict(),
      )
      .optional(),
    workouts: z.array(z.object({ week: z.number().int(), weekday: z.number().int(), routineId: z.string().optional(), routineKey: z.string().optional() }).passthrough()),
  })
  .strict()
  .optional()
  .describe("Plan sin guardar: { weeks, routines?[{key,name,discipline?,endurance?|content?}], workouts[{week,weekday,routineId|routineKey}] } como en create_plan")

export function registerPlanTools(server: McpServer, ctx: McpToolContext): void {
  const inlineRoutine = inlineRoutineInput(ctx)
  const planCreateShape = planCreateShapeWith(inlineRoutine)
  const planUpdateShape = planUpdateShapeWith(inlineRoutine)
  const ENDURANCE_NOTE = ctx.features.has("endurance")
    ? " Las rutinas de resistencia nuevas llevan discipline (swim, bike, run) y endurance en vez de content."
    : ""
  registerAtletaTool(server, ctx, {
    name: "list_plans",
    title: "Listar planes",
    description:
      "Lista los planes de entrenamiento de varias semanas del equipo (sin archivados salvo includeArchived). " +
      "Devuelve planId, nombre, objetivo, semanas, estado, número de entrenamientos y asignaciones activas." +
      (ctx.features.has("endurance") ? " Con attributeFilters filtra por attributes (deporte, distancia, nivel, contenido)." : ""),
    scope: "atleta:read",
    feature: FEATURE,
    input: { teamId: teamIdInput, includeArchived: z.boolean().optional(), ...attributeFiltersInput(ctx) },
    run: async (args, c) => {
      const teamId = await resolveTeamId(c, args.teamId, "member")
      return c.caller.plans.list({ teamId, includeArchived: args.includeArchived ?? false, ...args.attributeFilters })
    },
  })

  registerAtletaTool(server, ctx, {
    name: "get_plan",
    title: "Ver plan",
    description:
      "Detalle de un plan: semanas (nombre, enfoque, notas) con sus días y entrenamientos (workoutId, rutina), y las " +
      "asignaciones (assignmentId, fecha de inicio, atletas y avance). Usa updatedAt como expectedUpdatedAt en update_plan.",
    scope: "atleta:read",
    feature: FEATURE,
    input: { planId: z.string().uuid() },
    run: (args, c) => c.caller.plans.get({ planId: args.planId }),
  })

  registerAtletaTool(server, ctx, {
    name: "create_plan",
    title: "Crear plan",
    description:
      `Crea un plan de 1 a ${MAX_PLAN_WEEKS} semanas en una sola transacción. Cada entrenamiento (workouts[]) va en una semana y un día ` +
      "ISO (1 = lunes … 7 = domingo) y referencia exactamente una rutina: routineId (rutina de entrenamiento existente, no archivada) " +
      "o routineKey (una rutina nueva definida en routines[] con key, name y content, con el mismo formato de contenido que create_routine). " +
      ENDURANCE_NOTE.trimStart() + (ENDURANCE_NOTE ? " " : "") +
      `Varios entrenamientos el mismo día se ordenan como llegan. Máximo ${MAX_PLAN_WORKOUTS} entrenamientos. El plan se crea en borrador ` +
      "y no asigna nada: después usa schedule_plan. Confirma el plan con el usuario antes de crearlo.",
    scope: "atleta:write",
    feature: FEATURE,
    annotations: { destructiveHint: false },
    input: { teamId: teamIdInput, ...planCreateShape, ...attributesInput(ctx) },
    run: async (args, c) => {
      const teamId = await resolveTeamId(c, args.teamId, "coach")
      return c.caller.plans.create({ ...args, teamId } as Parameters<typeof c.caller.plans.create>[0])
    },
  })

  registerAtletaTool(server, ctx, {
    name: "update_plan",
    title: "Modificar plan",
    description:
      "Modifica un plan con concurrencia optimista (expectedUpdatedAt = updatedAt de get_plan; si cambió → CONFLICT). " +
      "Permite cambiar nombre, descripción, objetivo, semanas, estado (draft/active/archived), metadatos por semana, " +
      "agregar huecos (addWorkouts, con rutinas nuevas en routines[]), quitarlos (removeWorkoutIds) o reemplazarlos todos " +
      "(replaceWorkouts). Reducir semanas solo se permite si no quedan huecos fuera. No cambia lo ya programado." + ENDURANCE_NOTE,
    scope: "atleta:write",
    feature: FEATURE,
    annotations: { destructiveHint: true },
    input: { ...planUpdateShape, ...attributesInput(ctx) },
    run: (args, c) => c.caller.plans.update(args as Parameters<typeof c.caller.plans.update>[0]),
  })

  // Estimar un plan exige además el flag `endurance` (la herramienta no existe sin él)
  if (ctx.features.has("endurance")) {
    registerAtletaTool(server, ctx, {
      name: "estimate_plan",
      title: "Estimar carga de un plan",
      description:
        "Carga estimada de un plan, sin guardar nada: por semana y disciplina, sesiones, minutos, metros y minutos por zona (fuerza solo cuenta sesiones). " +
        "Indica planId (plan guardado, cualquier miembro) o draft (weeks, routines[] y workouts[] con la misma forma que create_plan; solo coach, nada se guarda). " +
        "Con athleteId usa las zonas de ese atleta vigentes en la fecha de cada sesión (si cambian a mitad del plan, se nota); sin él, ritmos por defecto (estimated: true). " +
        "startDate (por defecto hoy UTC) fija las fechas: la semana 1 es la lunes–domingo que la contiene. Úsala para equilibrar volumen e intensidad antes de create_plan o schedule_plan.",
      scope: "atleta:read",
      feature: FEATURE,
      input: {
        teamId: z.string().uuid().optional().describe("Solo con draft (si se omite, el único donde eres coach); con planId no se admite"),
        planId: z.string().uuid().optional(),
        draft: estimateDraftPublished,
        athleteId: z.string().min(1).optional().describe("Usa las zonas de este atleta (coach del equipo o el propio atleta)"),
        startDate: boundedDateSchema.optional().describe(`YYYY-MM-DD, ${PLAN_DATE_RANGE[0]} a ${PLAN_DATE_RANGE[1]}; por defecto hoy UTC`),
      },
      run: async (args, c) => {
        const xor = (args.planId === undefined) === (args.draft === undefined)
        if (xor) throw new McpToolError("INVALID_INPUT", "Indica exactamente uno de planId o draft.")
        if (args.planId && args.teamId) throw new McpToolError("INVALID_INPUT", "Con planId no se indica teamId (es el del plan).")
        const input = args.draft
          ? { draft: args.draft, teamId: await resolveTeamId(c, args.teamId, "coach"), athleteId: args.athleteId, startDate: args.startDate }
          : { planId: args.planId, athleteId: args.athleteId, startDate: args.startDate }
        return c.caller.plans.estimate(planEstimateInputSchema.parse(input))
      },
    })
  }

  registerAtletaTool(server, ctx, {
    name: "duplicate_plan",
    title: "Duplicar plan",
    description:
      "Copia un plan (semanas y entrenamientos) como borrador nuevo. Con copyRoutines también duplica cada rutina del plan " +
      "y la copia apunta a las rutinas nuevas (útil para ajustarlas sin tocar el original).",
    scope: "atleta:write",
    feature: FEATURE,
    annotations: { destructiveHint: false },
    input: planDuplicateShape,
    run: (args, c) => c.caller.plans.duplicate(args),
  })

  registerAtletaTool(server, ctx, {
    name: "schedule_plan",
    title: "Programar plan",
    description:
      "Aplica un plan a atletas a partir de startDate: crea una sesión asignada por entrenamiento con su fecha (los atletas " +
      `la ven en su app como cualquier asignado). ${CALENDAR_RULES} ` +
      `Máximo ${MAX_SCHEDULE_SESSIONS} sesiones de atleta (entrenamientos × atletas) por llamada. ` +
      "Usa primero dryRun: true para mostrar las fechas al usuario y confirma antes de programar de verdad. " +
      "Si el atleta ya tiene otro mesociclo en esas fechas (dryRun lo lista en overlaps), con replaceOverlap (por defecto true) " +
      "el nuevo lo sobrescribe: se cancelan las sesiones aún no empezadas del anterior en esa ventana; avisa al usuario antes. " +
      "Con replaceOverlap: false, repetir la misma asignación (mismo plan, startDate y atletas) responde CONFLICT con su " +
      "assignmentId en details y no crea nada (en dryRun lo indica duplicateOf).",
    scope: "atleta:write",
    feature: FEATURE,
    annotations: { destructiveHint: false },
    input: planScheduleShape,
    run: async (args, c) => {
      if (!args.dryRun) {
        const limit = c.limiters.schedule.hit(c.principal.user.id)
        if (!limit.ok) {
          throw new McpToolError(
            "RATE_LIMITED",
            `Demasiadas asignaciones seguidas. Reintenta en ${limit.retryAfterSeconds} s.`,
            { retryAfterSeconds: limit.retryAfterSeconds },
          )
        }
      }
      return c.caller.plans.schedule(args)
    },
  })

  registerAtletaTool(server, ctx, {
    name: "cancel_plan_assignment",
    title: "Cancelar plan asignado",
    description:
      "Cancela las sesiones de una asignación de plan (assignmentId de get_plan) que ningún atleta ha empezado; las " +
      "iniciadas o completadas se conservan. Con fromDate solo cancela desde esa fecha (la asignación sigue activa); " +
      "sin fromDate la asignación queda cancelada. Confirma con el usuario antes de cancelar.",
    scope: "atleta:write",
    feature: FEATURE,
    annotations: { destructiveHint: true },
    input: planCancelAssignmentShape,
    run: (args, c) => c.caller.plans.cancelAssignment(args),
  })

  registerPlanPrompt(server, ctx)
  registerPlanDocuments(server, ctx)
}

// ─── search / fetch y resource atleta://planes/{planId} ──────────────────────

const MAX_TEAMS_SEARCHED = 10
const WEEKDAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
const STATUS_LABEL: Record<string, string> = { draft: "borrador", active: "activo", archived: "archivado", cancelled: "cancelada" }

type PlanView = Awaited<ReturnType<McpToolContext["caller"]["plans"]["get"]>>

const planUrl = (teamId: string) => `${webUrl()}/teams/${teamId}`

/** Planes no archivados de los equipos del usuario cuyo nombre u objetivo contiene la consulta. */
async function searchPlans(query: string, ctx: McpToolContext): Promise<SearchResult[]> {
  const needle = normalizeText(query)
  const teams = (await ctx.caller.teams.list()).slice(0, MAX_TEAMS_SEARCHED)
  const perTeam = await Promise.all(
    teams.map(async (t) => {
      const { plans } = await ctx.caller.plans.list({ teamId: t.team.id, includeArchived: false })
      return plans
        .filter((p) => !needle || normalizeText(`${p.name} ${p.goal ?? ""}`).includes(needle))
        .map((p) => ({
          id: `plan:${p.planId}`,
          title: teams.length > 1 ? `${p.name} — ${t.team.name}` : p.name,
          url: planUrl(t.team.id),
          updatedAt: Date.parse(p.updatedAt),
        }))
    }),
  )
  return perTeam.flat().sort((a, b) => b.updatedAt - a.updatedAt).map(({ updatedAt: _u, ...r }) => r)
}

/** Texto legible de un plan (semanas, días, rutinas y asignaciones) para fetch. */
function planText(p: PlanView): string {
  const lines = [`# ${p.name}`, ""]
  if (p.goal) lines.push(`Objetivo: ${p.goal}`)
  lines.push(`${p.weeks} semana${p.weeks === 1 ? "" : "s"} · estado: ${STATUS_LABEL[p.status] ?? p.status}`)
  if (p.description) lines.push("", p.description)
  for (const w of p.schedule) {
    const title = [w.name, w.focus].filter(Boolean).join(" — ")
    lines.push("", `## Semana ${w.week}${title ? `: ${title}` : ""}`)
    if (w.notes) lines.push(w.notes)
    if (w.days.length === 0) lines.push("(sin entrenamientos)")
    for (const d of w.days) {
      const workouts = d.workouts.map((x) => `${x.routineName ?? "(rutina eliminada)"}${x.notes ? ` (${x.notes})` : ""}`)
      lines.push(`- ${WEEKDAYS[d.weekday - 1] ?? d.weekday}: ${workouts.join("; ")}`)
    }
  }
  if (p.assignments.length > 0) {
    lines.push("", "## Asignaciones")
    for (const a of p.assignments) {
      const athletes = a.athletes.map((x) => x.name).join(", ") || "—"
      lines.push(`- Desde ${a.startDate} (${STATUS_LABEL[a.status] ?? a.status}): ${athletes}; ${a.sessions.completed}/${a.sessions.total} sesiones completadas`)
    }
  }
  return lines.join("\n")
}

async function fetchPlan(id: string, ctx: McpToolContext): Promise<FetchResult> {
  const p = await ctx.caller.plans.get({ planId: id })
  return {
    id: `plan:${p.planId}`,
    title: p.name,
    text: planText(p),
    url: planUrl(p.teamId),
    metadata: { type: "plan", teamId: p.teamId, status: p.status, weeks: p.weeks, updatedAt: p.updatedAt },
  }
}

function registerPlanDocuments(server: McpServer, ctx: McpToolContext) {
  if (!isToolAvailable(ctx, { scope: "atleta:read", feature: FEATURE })) return

  addSearchFetchProvider(server, { kind: "plan", search: searchPlans, fetch: fetchPlan })

  server.registerResource(
    "plan",
    new ResourceTemplate("atleta://planes/{planId}", { list: undefined }),
    { title: "Plan de entrenamiento", description: "Un plan por id, con el mismo JSON que get_plan.", mimeType: "application/json" },
    async (uri, variables) => {
      const planId = String(Array.isArray(variables.planId) ? variables.planId[0] : variables.planId)
      try {
        const plan = await ctx.caller.plans.get({ planId })
        return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(plan) }] }
      } catch (err) {
        throw toResourceError(err, ctx)
      }
    },
  )
}

// ─── Prompt planificar_mesociclo ──────────────────────────────────────────────

function registerPlanPrompt(server: McpServer, ctx: McpToolContext) {
  // El flujo termina en create_plan / schedule_plan: sin esas herramientas no tiene sentido
  if (!isToolAvailable(ctx, { scope: "atleta:write", feature: FEATURE })) return

  server.registerPrompt(
    "planificar_mesociclo",
    {
      title: "Planificar mesociclo",
      description: "Diseña un plan de varias semanas (mesociclo) en Atleta y, si el usuario lo confirma, lo programa a sus atletas.",
      argsSchema: {
        objetivo: z.string().describe("Objetivo del bloque, p. ej. fuerza máxima, hipertrofia, preparación de carrera"),
        semanas: z.string().describe(`Número de semanas (1..${MAX_PLAN_WEEKS})`),
        dias_por_semana: z.string().describe("Días de entrenamiento por semana, p. ej. 3"),
        nivel: z.string().optional().describe("principiante, intermedio o avanzado"),
        equipamiento: z.string().optional().describe("Material disponible"),
        fecha_inicio: z.string().optional().describe("YYYY-MM-DD"),
        atletas: z.string().optional().describe("Nombres de los atletas a los que se programará"),
      },
    },
    (args) => {
      const extra = [
        args.nivel && `- Nivel: ${args.nivel}`,
        args.equipamiento && `- Equipamiento: ${args.equipamiento}`,
        args.fecha_inicio && `- Fecha de inicio: ${args.fecha_inicio}`,
        args.atletas && `- Atletas: ${args.atletas}`,
      ].filter(Boolean)
      const text = [
        "Quiero planificar un mesociclo en Atleta.",
        `- Objetivo: ${args.objetivo}`,
        `- Semanas: ${args.semanas}`,
        `- Días por semana: ${args.dias_por_semana}`,
        ...extra,
        "",
        "Sigue este flujo con las herramientas de Atleta:",
        "1. whoami: confirma el equipo y la fecha de hoy (UTC).",
        "2. list_athletes: identifica a los atletas (ids) si hay que programar.",
        "3. search_exercises (y list_routines para reutilizar rutinas existentes): elige ejercicios adecuados al nivel y al equipamiento.",
        "4. Propón la estructura (semanas, enfoque de cada una, días y rutinas con series, repeticiones, carga y descanso) y espera mi confirmación.",
        "5. create_plan con las rutinas nuevas en routines[] (key, name, content) y los entrenamientos en workouts[] referenciándolas por routineKey; " +
          "usa weekMeta para nombrar cada semana (p. ej. acumulación, intensificación, descarga).",
        "6. schedule_plan con dryRun: true y muéstrame las fechas resultantes y lo que se omite (skipped).",
        "7. Solo si confirmo, schedule_plan sin dryRun.",
        "",
        `${CALENDAR_RULES} No guardes, asignes ni archives nada sin mi confirmación.`,
      ].join("\n")
      return { messages: [{ role: "user", content: { type: "text", text } }] }
    },
  )
}
