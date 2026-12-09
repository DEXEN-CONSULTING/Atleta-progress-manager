// Entrada de los planes de entrenamiento (router plans.* y herramientas MCP de planes).
// Módulo puro (solo zod): los schemas se comparten entre el router, que valida con las
// reglas cruzadas (superRefine), y las herramientas MCP, que publican el mismo shape.
// La lógica con base de datos vive en training-plans.ts. Ver docs/mcp.md.

import { z } from "zod"
import { enduranceContentInputSchema, ROUTINE_DISCIPLINES } from "./endurance-content-input"
import { routineContentInputSchema } from "./routine-content-input"
import { templateAttributesInputSchema } from "./template-attributes"

// ─── Límites v1 ────────────────────────────────────────────────────────────────

export const MAX_PLAN_WEEKS = 16
/** Huecos (entrenamientos) por plan: 16 semanas × 7 días. */
export const MAX_PLAN_WORKOUTS = 112
/** Rutinas nuevas que se pueden crear inline en una sola llamada. */
export const MAX_PLAN_INLINE_ROUTINES = 30
export const MAX_SCHEDULE_ATHLETES = 50
/** Sesiones de atleta (huecos programados × atletas) por aplicación del plan. */
export const MAX_SCHEDULE_SESSIONS = 200

/** Fechas de startDate/endDate de las herramientas de estimación e historial: fuera de esto el cálculo de semanas se rompe. */
export const PLAN_DATE_RANGE = ["2000-01-01", "2100-12-31"] as const
export const boundedDateSchema = z
  .string()
  .date()
  .refine((d) => d >= PLAN_DATE_RANGE[0] && d <= PLAN_DATE_RANGE[1], `Fecha fuera de ${PLAN_DATE_RANGE[0]} a ${PLAN_DATE_RANGE[1]}`)

export const MAX_PLAN_NAME_CHARS = 120
export const MAX_PLAN_DESCRIPTION_CHARS = 2000
export const MAX_PLAN_GOAL_CHARS = 300
export const MAX_WEEK_NAME_CHARS = 60
export const MAX_WEEK_FOCUS_CHARS = 120
export const MAX_WEEK_NOTES_CHARS = 500
export const MAX_WORKOUT_NOTES_CHARS = 300
export const MAX_ROUTINE_KEY_CHARS = 40

// ─── Piezas ───────────────────────────────────────────────────────────────────

const week = z.number().int().min(1).max(MAX_PLAN_WEEKS)
const weekday = z.number().int().min(1).max(7).describe("Día ISO: 1 = lunes … 7 = domingo")
const routineKey = z.string().trim().min(1).max(MAX_ROUTINE_KEY_CHARS)

export const planStatusSchema = z.enum(["draft", "active", "archived"])
/** Tipo de plantilla: mesociclo (1..16 semanas) o plantilla de semana (siempre 1 semana). Mismos valores que `training_plan_kind`. */
export const planKindSchema = z.enum(["meso", "week"])
/** Fase de periodización. Mismos valores que `season_phase_kind`. */
export const planPhaseSchema = z.enum(["transition", "base", "build", "specific", "competition"])
export const MAX_PLAN_LEVEL_CHARS = 60
const planLevel = z.string().trim().min(1).max(MAX_PLAN_LEVEL_CHARS)
const WEEK_KIND_MESSAGE = "Una plantilla de semana (kind \"week\") tiene una sola semana: usa kind \"meso\" para más"

export const planWeekMetaInputSchema = z
  .object({
    week,
    name: z.string().trim().max(MAX_WEEK_NAME_CHARS).nullable().optional(),
    focus: z.string().trim().max(MAX_WEEK_FOCUS_CHARS).nullable().optional(),
    notes: z.string().trim().max(MAX_WEEK_NOTES_CHARS).nullable().optional(),
  })
  .strict()

const routineName = z.string().trim().min(1).max(MAX_PLAN_NAME_CHARS)
const KEY_DESCRIPTION = "Clave local para referenciarla desde workouts[].routineKey"

/** Rutina de fuerza nueva creada junto con el plan (lo que publican las herramientas MCP sin deportes de resistencia habilitados). */
export const planInlineStrengthRoutineSchema = z
  .object({ key: routineKey.describe(KEY_DESCRIPTION), name: routineName, content: routineContentInputSchema })
  .strict()

/**
 * Rutina nueva creada junto con el plan; los huecos la referencian por `key`. Fuerza: `content` (sin `discipline`
 * o con `strength`). Resistencia: `discipline` (swim, bike, run) y `endurance` (D47); exige los deportes de resistencia habilitados.
 */
export const planInlineRoutineInputSchema = z
  .object({
    key: routineKey.describe(KEY_DESCRIPTION),
    name: routineName,
    discipline: z.enum(ROUTINE_DISCIPLINES).optional(),
    content: routineContentInputSchema.optional(),
    endurance: enduranceContentInputSchema.optional(),
  })
  .strict()
  .superRefine((r, ctx) => {
    const d = r.discipline ?? "strength"
    if (d === "strength") {
      if (r.endurance) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endurance"], message: "`endurance` solo aplica a rutinas de natación, ciclismo o carrera: indica discipline (swim, bike o run) o usa `content` para fuerza" })
      else if (!r.content) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["content"], message: "Falta `content` (rutina de fuerza)" })
    } else {
      if (r.content) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["content"], message: `Una rutina de ${d} usa \`endurance\`, no \`content\` (que es para fuerza)` })
      if (!r.endurance) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endurance"], message: `Una rutina de ${d} requiere \`endurance\` con sus pasos` })
    }
  })

/** Hueco del plan: semana + día + rutina (por id existente o por key de `routines`). */
export const planWorkoutInputSchema = z
  .object({
    week,
    weekday,
    routineId: z.string().uuid().optional(),
    routineKey: routineKey.optional(),
    notes: z.string().trim().max(MAX_WORKOUT_NOTES_CHARS).optional(),
  })
  .strict()
  .superRefine((w, ctx) => {
    if ((w.routineId === undefined) === (w.routineKey === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Indica exactamente uno de routineId o routineKey" })
    }
  })

export type PlanWeekMetaInput = z.infer<typeof planWeekMetaInputSchema>
export type PlanInlineRoutineInput = z.infer<typeof planInlineRoutineInputSchema>
export type PlanWorkoutInput = z.infer<typeof planWorkoutInputSchema>

const routineListOf = <T extends z.ZodTypeAny>(item: T) => z.array(item).max(MAX_PLAN_INLINE_ROUTINES)
const weekMetaList = z.array(planWeekMetaInputSchema).max(MAX_PLAN_WEEKS)
const workoutList = z.array(planWorkoutInputSchema).max(MAX_PLAN_WORKOUTS)

// Reglas cruzadas comunes a create y update
function checkKeysAndWeekMeta(
  v: { routines?: PlanInlineRoutineInput[]; weekMeta?: PlanWeekMetaInput[]; workoutLists: [string, PlanWorkoutInput[] | undefined][] },
  ctx: z.RefinementCtx,
) {
  const keys = new Set<string>()
  for (const [i, r] of (v.routines ?? []).entries()) {
    if (keys.has(r.key)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["routines", i, "key"], message: `La key "${r.key}" está repetida` })
    keys.add(r.key)
  }
  for (const [field, list] of v.workoutLists) {
    for (const [i, w] of (list ?? []).entries()) {
      if (w.routineKey !== undefined && !keys.has(w.routineKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field, i, "routineKey"],
          message: `No hay ninguna rutina con key "${w.routineKey}" en routines`,
        })
      }
    }
  }
  const weeks = new Set<number>()
  for (const [i, m] of (v.weekMeta ?? []).entries()) {
    if (weeks.has(m.week)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["weekMeta", i, "week"], message: `La semana ${m.week} está repetida` })
    weeks.add(m.week)
  }
}

// ─── Operaciones ──────────────────────────────────────────────────────────────

/** Shape de create (sin teamId: el router lo exige y la herramienta MCP lo resuelve). */
export const planCreateShapeWith = <T extends z.ZodTypeAny>(inlineRoutine: T) => ({
  name: z.string().trim().min(1).max(MAX_PLAN_NAME_CHARS),
  description: z.string().trim().max(MAX_PLAN_DESCRIPTION_CHARS).optional(),
  goal: z.string().trim().max(MAX_PLAN_GOAL_CHARS).optional(),
  weeks: week.describe(`Número de semanas (1..${MAX_PLAN_WEEKS})`),
  weekMeta: weekMetaList.optional(),
  routines: routineListOf(inlineRoutine).optional(),
  workouts: workoutList,
})
/** Shape completo (router tRPC): rutinas inline de fuerza o resistencia. */
export const planCreateShape = planCreateShapeWith(planInlineRoutineInputSchema)

/**
 * Campos de plantilla que solo usa la web (constructor y biblioteca): tipo, fase y nivel. No entran en las
 * herramientas MCP (el peso de tools/list tiene presupuesto); las herramientas los ignoran.
 */
export const planTemplateCreateFields = {
  kind: planKindSchema.optional(),
  phase: planPhaseSchema.optional(),
  level: planLevel.optional(),
  /** Deporte, distancia, nivel por disciplina y contenido (D59). Exige los deportes de resistencia habilitados. */
  attributes: templateAttributesInputSchema.optional(),
}
export const planTemplateUpdateFields = {
  kind: planKindSchema.optional(),
  phase: planPhaseSchema.nullable().optional(),
  level: planLevel.nullable().optional(),
  attributes: templateAttributesInputSchema.optional(),
}

type PlanCreateFields = z.infer<z.ZodObject<typeof planCreateShape>> & { kind?: "meso" | "week" }

export function checkPlanCreate(v: PlanCreateFields, ctx: z.RefinementCtx) {
  checkKeysAndWeekMeta({ routines: v.routines, weekMeta: v.weekMeta, workoutLists: [["workouts", v.workouts]] }, ctx)
  if (v.kind === "week" && v.weeks > 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["weeks"], message: WEEK_KIND_MESSAGE })
  for (const [i, w] of v.workouts.entries()) {
    if (w.week > v.weeks) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["workouts", i, "week"], message: `La semana ${w.week} excede las ${v.weeks} del plan` })
  }
  for (const [i, m] of (v.weekMeta ?? []).entries()) {
    if (m.week > v.weeks) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["weekMeta", i, "week"], message: `La semana ${m.week} excede las ${v.weeks} del plan` })
  }
}

export const planCreateInputSchema = z
  .object({ teamId: z.string().uuid(), ...planCreateShape, ...planTemplateCreateFields })
  .strict()
  .superRefine(checkPlanCreate)

// ─── Estimación (P4c, D49) ────────────────────────────────────────────────────

/** Plan sin guardar para estimar: `weeks`, `routines[]` y `workouts[]` con la misma forma que `create_plan`. */
export const planEstimateDraftSchema = z
  .object({
    weeks: week.describe(`Número de semanas (1..${MAX_PLAN_WEEKS})`),
    routines: routineListOf(planInlineRoutineInputSchema).optional(),
    workouts: workoutList,
  })
  .strict()
  .superRefine((v, ctx) => {
    checkKeysAndWeekMeta({ routines: v.routines, workoutLists: [["workouts", v.workouts]] }, ctx)
    for (const [i, w] of v.workouts.entries()) {
      if (w.week > v.weeks) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["workouts", i, "week"], message: `La semana ${w.week} excede las ${v.weeks} del plan` })
    }
  })

/** Entrada de `plans.estimate`: un plan guardado (`planId`) o un borrador (`draft` + `teamId`). */
export const planEstimateInputSchema = z
  .object({
    planId: z.string().uuid().optional(),
    teamId: z.string().uuid().optional(),
    draft: planEstimateDraftSchema.optional(),
    athleteId: z.string().min(1).optional(),
    startDate: boundedDateSchema.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if ((v.planId === undefined) === (v.draft === undefined)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Indica exactamente uno de planId o draft" })
    else if (v.draft && !v.teamId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["teamId"], message: "Con draft indica teamId" })
    else if (v.planId && v.teamId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["teamId"], message: "Con planId no se indica teamId (es el del plan)" })
  })

export const planUpdateShapeWith = <T extends z.ZodTypeAny>(inlineRoutine: T) => ({
  planId: z.string().uuid(),
  expectedUpdatedAt: z.string().datetime({ offset: true }).describe("updatedAt que devolvió la última lectura o escritura del plan"),
  name: z.string().trim().min(1).max(MAX_PLAN_NAME_CHARS).optional(),
  description: z.string().trim().max(MAX_PLAN_DESCRIPTION_CHARS).nullable().optional(),
  goal: z.string().trim().max(MAX_PLAN_GOAL_CHARS).nullable().optional(),
  weeks: week.optional(),
  status: planStatusSchema.optional(),
  weekMeta: weekMetaList.optional().describe("Cambia nombre/enfoque/notas de esas semanas (null borra el campo)"),
  routines: routineListOf(inlineRoutine).optional(),
  addWorkouts: workoutList.optional(),
  removeWorkoutIds: z.array(z.string().uuid()).max(MAX_PLAN_WORKOUTS).optional(),
  replaceWorkouts: workoutList.optional().describe("Reemplaza TODOS los huecos del plan (no combina con addWorkouts/removeWorkoutIds)"),
})
export const planUpdateShape = planUpdateShapeWith(planInlineRoutineInputSchema)

type PlanUpdateFields = z.infer<z.ZodObject<typeof planUpdateShape>> & { kind?: "meso" | "week"; phase?: string | null; level?: string | null; attributes?: unknown }

export function checkPlanUpdate(v: PlanUpdateFields, ctx: z.RefinementCtx) {
  if (v.replaceWorkouts && (v.addWorkouts || v.removeWorkoutIds)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["replaceWorkouts"], message: "replaceWorkouts no se combina con addWorkouts ni removeWorkoutIds" })
  }
  if (v.kind === "week" && v.weeks !== undefined && v.weeks > 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["weeks"], message: WEEK_KIND_MESSAGE })
  const changes = (["name", "description", "goal", "weeks", "status", "kind", "phase", "level", "attributes", "weekMeta", "addWorkouts", "removeWorkoutIds", "replaceWorkouts"] as const)
    .filter((k) => v[k] !== undefined)
  if (changes.length === 0) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "No hay cambios: indica al menos un campo a modificar" })
  checkKeysAndWeekMeta(
    { routines: v.routines, weekMeta: v.weekMeta, workoutLists: [["addWorkouts", v.addWorkouts], ["replaceWorkouts", v.replaceWorkouts]] },
    ctx,
  )
}

export const planUpdateInputSchema = z.object({ ...planUpdateShape, ...planTemplateUpdateFields }).strict().superRefine(checkPlanUpdate)

export const planDuplicateShape = {
  planId: z.string().uuid(),
  name: z.string().trim().min(1).max(MAX_PLAN_NAME_CHARS).optional(),
  copyRoutines: z.boolean().default(false).describe("Si es true, también duplica las rutinas del plan y la copia apunta a ellas"),
}
export const planDuplicateInputSchema = z.object(planDuplicateShape).strict()

export const planScheduleShape = {
  planId: z.string().uuid(),
  athleteIds: z.array(z.string().min(1)).min(1).max(MAX_SCHEDULE_ATHLETES),
  startDate: z.string().date().describe("YYYY-MM-DD; la semana 1 es la semana (lunes a domingo) que la contiene"),
  dryRun: z.boolean().default(false).describe("true = solo calcula las fechas, no guarda nada; devuelve `overlaps` (mesociclos del atleta que se empalman)"),
  replaceOverlap: z.boolean().default(true).describe("true (por defecto) = si el atleta ya tiene otro mesociclo en esas fechas, el nuevo sobrescribe sus sesiones aún no empezadas (se cancelan). Avisa antes al usuario con dryRun"),
}
export const planScheduleInputSchema = z.object(planScheduleShape).strict()

export const planCancelAssignmentShape = {
  assignmentId: z.string().uuid(),
  fromDate: z.string().date().optional().describe("Solo cancela las sesiones con fecha igual o posterior (YYYY-MM-DD)"),
}
export const planCancelAssignmentInputSchema = z.object(planCancelAssignmentShape).strict()

export type PlanEstimateInput = z.infer<typeof planEstimateInputSchema>
export type PlanCreateInput = z.infer<typeof planCreateInputSchema>
export type PlanUpdateInput = z.infer<typeof planUpdateInputSchema>
export type PlanDuplicateInput = z.infer<typeof planDuplicateInputSchema>
export type PlanScheduleInput = z.infer<typeof planScheduleInputSchema>
export type PlanCancelAssignmentInput = z.infer<typeof planCancelAssignmentInputSchema>
