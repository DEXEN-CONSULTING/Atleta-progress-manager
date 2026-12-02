// Esquema zod del contenido de resistencia (`v: 2`): natación, ciclismo y carrera.
// Módulo puro, sin acceso a la base de datos. Ver docs/multideporte/plan-fase-1.md §3.2.
import type {
  Discipline,
  EnduranceContent,
  EnduranceNode,
  EnduranceRepeat,
  EnduranceStep,
  RoutineContent,
} from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { z } from "zod"
import { routineContentSchema } from "./routine-content-schema"

// ─── Límites (constantes con nombre) ──────────────────────────────────────────

/** Zonas por atleta: de 1 a 10 (D12). */
export const MIN_ZONE = 1
export const MAX_ZONE = 10
/** Repeticiones de un bloque `repeat`. */
export const MIN_REPEAT_TIMES = 2
export const MAX_REPEAT_TIMES = 50
/** Niveles de anidación de bloques: `2 × (5 × 300 m)` son 2. */
export const MAX_REPEAT_DEPTH = 2
/** Nodos (pasos y bloques) escritos en la sesión, sin expandir repeticiones. */
export const MAX_ENDURANCE_NODES = 100
/** Pasos efectivos de la sesión ya expandidos (`4 × 25 m` cuenta 4). */
export const MAX_ENDURANCE_EXPANDED_STEPS = 500
/** Tiempo máximo explícito por sesión (pasos por tiempo + descansos): 12 h. */
export const MAX_SESSION_SECONDS = 12 * 3600
/** Distancia máxima explícita por sesión, por disciplina (metros). */
export const MAX_SESSION_METERS: Record<"swim" | "bike" | "run", number> = {
  swim: 15_000,
  bike: 300_000,
  run: 60_000,
}
/** Rangos de ritmo y potencia aceptados en un objetivo. */
export const PACE_SECONDS_PER_KM_RANGE = [90, 1800] as const
export const PACE_SECONDS_PER_100M_RANGE = [30, 600] as const
export const POWER_PCT_FTP_RANGE = [20, 250] as const
export const CADENCE_RPM_RANGE = [20, 220] as const
export const MAX_TEXT_CHARS = 500

// ─── Piezas ───────────────────────────────────────────────────────────────────

const text = z.string().max(MAX_TEXT_CHARS)
const seconds = z.number().int().positive().max(MAX_SESSION_SECONDS)
const int = (range: readonly [number, number]) => z.number().int().min(range[0]).max(range[1])

export const enduranceMeasureSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("distance"), meters: z.number().int().positive().max(MAX_SESSION_METERS.bike) }).strict(),
  z.object({ kind: z.literal("time"), seconds }).strict(),
  z.object({ kind: z.literal("open") }).strict(),
])

export const enduranceTargetSchema = z
  .object({
    zone: z.number().int().min(MIN_ZONE).max(MAX_ZONE).optional(),
    zoneTo: z.number().int().min(MIN_ZONE).max(MAX_ZONE).optional(),
    progressive: z.boolean().optional(),
    rpe: z.number().int().min(1).max(10).optional(),
    paceSecondsPerKm: int(PACE_SECONDS_PER_KM_RANGE).optional(),
    paceSecondsPer100m: int(PACE_SECONDS_PER_100M_RANGE).optional(),
    powerPctFtp: z.number().min(POWER_PCT_FTP_RANGE[0]).max(POWER_PCT_FTP_RANGE[1]).optional(),
    cadenceRpm: z.tuple([int(CADENCE_RPM_RANGE), int(CADENCE_RPM_RANGE)]).optional(),
  })
  .strict()
  .superRefine((t, ctx) => {
    if (t.zoneTo !== undefined && t.zone === undefined) {
      ctx.addIssue({ code: "custom", path: ["zoneTo"], message: "zoneTo requiere zone" })
    } else if (t.zoneTo !== undefined && t.zone !== undefined && t.zoneTo <= t.zone) {
      ctx.addIssue({ code: "custom", path: ["zoneTo"], message: "zoneTo debe ser mayor que zone" })
    }
    if (t.progressive && t.zoneTo === undefined) {
      ctx.addIssue({ code: "custom", path: ["progressive"], message: "progressive requiere un rango de zonas (zone y zoneTo)" })
    }
    if (t.cadenceRpm && t.cadenceRpm[0] > t.cadenceRpm[1]) {
      ctx.addIssue({ code: "custom", path: ["cadenceRpm"], message: "cadenceRpm debe ir de menor a mayor" })
    }
  })

const enduranceRestSchema = z.object({ kind: z.enum(["rest", "sendoff"]), seconds }).strict()

const swimSchema = z
  .object({
    stroke: z.enum(["free", "back", "breast", "fly", "im", "choice"]).optional(),
    variant: z.enum(["full", "kick", "pull", "drill"]).optional(),
    equipment: z.array(z.enum(["pull_buoy", "paddles", "fins", "kickboard", "snorkel"])).max(5).optional(),
  })
  .strict()

export const enduranceStepSchema = z
  .object({
    type: z.literal("step"),
    id: z.string().uuid(),
    phase: z.enum(["warmup", "main", "cooldown", "drills", "recovery"]),
    measure: enduranceMeasureSchema,
    target: enduranceTargetSchema.optional(),
    swim: swimSchema.optional(),
    rest: enduranceRestSchema.optional(),
    label: text.optional(),
    notes: text.optional(),
  })
  .strict() satisfies z.ZodType<EnduranceStep>

const repeatBase = {
  type: z.literal("repeat"),
  id: z.string().uuid(),
  times: z.number().int().min(MIN_REPEAT_TIMES).max(MAX_REPEAT_TIMES),
  restAfterSeconds: seconds.optional(),
  label: text.optional(),
}

// Anidación explícita (sin z.lazy): bloque de nivel 2 solo contiene pasos
const innerRepeatSchema = z
  .object({ ...repeatBase, steps: z.array(enduranceStepSchema).min(1).max(MAX_ENDURANCE_NODES) })
  .strict() satisfies z.ZodType<EnduranceRepeat>

const outerRepeatSchema = z
  .object({
    ...repeatBase,
    steps: z.array(z.union([enduranceStepSchema, innerRepeatSchema])).min(1).max(MAX_ENDURANCE_NODES),
  })
  .strict() satisfies z.ZodType<EnduranceRepeat>

export const enduranceNodeSchema = z.union([enduranceStepSchema, outerRepeatSchema]) satisfies z.ZodType<EnduranceNode>

// ─── Validaciones cruzadas ────────────────────────────────────────────────────

type Totals = { nodes: number; steps: number; meters: number; seconds: number }

/** Recorre el árbol acumulando totales (ya multiplicados por las repeticiones) y ids. */
function walk(nodes: EnduranceNode[], mult: number, ids: string[], t: Totals, content: EnduranceContent, ctx: z.RefinementCtx, path: (string | number)[]) {
  nodes.forEach((node, i) => {
    const p = [...path, i]
    t.nodes++
    ids.push(node.id)
    if (node.type === "repeat") {
      t.seconds += (node.restAfterSeconds ?? 0) * (node.times - 1) * mult
      walk(node.steps, mult * node.times, ids, t, content, ctx, [...p, "steps"])
      return
    }
    t.steps += mult
    if (node.measure.kind === "distance") t.meters += node.measure.meters * mult
    if (node.measure.kind === "time") t.seconds += node.measure.seconds * mult
    if (node.rest?.kind === "rest") t.seconds += node.rest.seconds * mult
    // Salida (c/): incluye el trabajo. En pasos por tiempo suma solo el descanso real, max(0, c/ - trabajo);
    // en pasos por distancia el trabajo no se cuenta en segundos aquí, así que suma la salida completa.
    if (node.rest?.kind === "sendoff") {
      const work = node.measure.kind === "time" ? node.measure.seconds : 0
      t.seconds += Math.max(0, node.rest.seconds - work) * mult
    }
    checkStepForDiscipline(node, content.discipline, ctx, p)
  })
}

function checkStepForDiscipline(step: EnduranceStep, discipline: EnduranceContent["discipline"], ctx: z.RefinementCtx, path: (string | number)[]) {
  const bad = (sub: string, message: string) => ctx.addIssue({ code: "custom", path: [...path, sub], message })
  if (step.rest?.kind === "sendoff" && step.measure.kind === "open") bad("rest", "La salida (sendoff) no aplica a pasos abiertos; usa un descanso fijo (rest)")
  if (step.swim && discipline !== "swim") bad("swim", "El bloque swim solo aplica a natación")
  if (step.target?.paceSecondsPer100m !== undefined && discipline !== "swim") bad("target", "paceSecondsPer100m solo aplica a natación")
  if (step.target?.paceSecondsPerKm !== undefined && discipline !== "run") bad("target", "paceSecondsPerKm solo aplica a carrera")
  if (step.target?.powerPctFtp !== undefined && discipline !== "bike") bad("target", "powerPctFtp solo aplica a ciclismo")
}

const POOL_ENVIRONMENTS = ["pool_25", "pool_50", "open_water"]
export const ENDURANCE_ENVIRONMENTS: Record<EnduranceContent["discipline"], readonly string[]> = {
  swim: POOL_ENVIRONMENTS,
  bike: ["indoor", "outdoor"],
  run: ["indoor", "outdoor", "track", "trail"],
}

export const enduranceContentSchema = z
  .object({
    v: z.literal(2),
    format: z.literal("endurance"),
    discipline: z.enum(["swim", "bike", "run"]),
    environment: z.enum(["pool_25", "pool_50", "open_water", "indoor", "outdoor", "track", "trail"]).optional(),
    notes: z.string().max(2000).optional(),
    steps: z.array(enduranceNodeSchema).max(MAX_ENDURANCE_NODES),
  })
  .strict()
  .superRefine((content, ctx) => {
    if (content.environment && !ENDURANCE_ENVIRONMENTS[content.discipline].includes(content.environment)) {
      ctx.addIssue({ code: "custom", path: ["environment"], message: `El ambiente ${content.environment} no aplica a ${content.discipline}` })
    }
    const ids: string[] = []
    const totals: Totals = { nodes: 0, steps: 0, meters: 0, seconds: 0 }
    walk(content.steps, 1, ids, totals, content as EnduranceContent, ctx, ["steps"])
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", path: ["steps"], message: "Los ids de pasos y bloques deben ser únicos" })
    }
    if (totals.nodes > MAX_ENDURANCE_NODES) {
      ctx.addIssue({ code: "custom", path: ["steps"], message: `Máximo ${MAX_ENDURANCE_NODES} pasos y bloques por sesión` })
    }
    if (totals.steps > MAX_ENDURANCE_EXPANDED_STEPS) {
      ctx.addIssue({ code: "custom", path: ["steps"], message: `Máximo ${MAX_ENDURANCE_EXPANDED_STEPS} pasos por sesión contando las repeticiones` })
    }
    if (totals.meters > MAX_SESSION_METERS[content.discipline]) {
      ctx.addIssue({ code: "custom", path: ["steps"], message: `Máximo ${MAX_SESSION_METERS[content.discipline]} m por sesión de ${content.discipline}` })
    }
    if (totals.seconds > MAX_SESSION_SECONDS) {
      ctx.addIssue({ code: "custom", path: ["steps"], message: `Máximo ${MAX_SESSION_SECONDS / 3600} h de pasos por tiempo y descansos por sesión` })
    }
  }) satisfies z.ZodType<EnduranceContent>

// ─── Unión v1 | v2 ────────────────────────────────────────────────────────────

/**
 * Cualquier contenido de rutina guardado: v1 (fuerza) o v2 (resistencia). Se discrimina por `v` y se
 * valida con el schema de esa versión (los de v1 y v2 son ZodObject/ZodEffects, no admiten
 * `z.discriminatedUnion`), de modo que los errores son los del schema correcto.
 */
export const routineAnyContentSchema: z.ZodType<RoutineContent | EnduranceContent, z.ZodTypeDef, unknown> = z
  .unknown()
  .transform((input, ctx): RoutineContent | EnduranceContent => {
    const v = typeof input === "object" && input !== null ? (input as { v?: unknown }).v : undefined
    const schema = v === 1 ? routineContentSchema : v === 2 ? enduranceContentSchema : null
    if (!schema) {
      ctx.addIssue({ code: "custom", path: ["v"], message: "v debe ser 1 (fuerza) o 2 (resistencia)" })
      return z.NEVER
    }
    const res = schema.safeParse(input)
    if (!res.success) {
      for (const issue of res.error.issues) ctx.addIssue(issue)
      return z.NEVER
    }
    return res.data
  })

/**
 * Una rutina `strength` solo acepta contenido v1; una de resistencia solo v2 de su misma disciplina.
 * Lanza BAD_REQUEST si no coinciden.
 */
export function assertDisciplineMatchesContent(discipline: Discipline, content: { v: number; discipline?: string }): void {
  if (discipline === "strength") {
    if (content.v !== 1) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Una rutina de fuerza solo acepta contenido v1 (items)" })
    }
    return
  }
  if (content.v !== 2) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Una rutina de ${discipline} solo acepta contenido v2 (resistencia)` })
  }
  if (content.discipline !== discipline) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `El contenido es de ${content.discipline} y la rutina de ${discipline}` })
  }
}
