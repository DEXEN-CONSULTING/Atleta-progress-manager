// Planes de entrenamiento multi-semana (flag `training_plans`): lógica con base de datos
// que usan el router plans.* y, a través de él, las herramientas MCP de planes.
//
// Modelo (ver docs/mcp.md, "Planes de entrenamiento"): training_plan → training_plan_week
// (una fila por semana) → training_plan_workout (huecos semana + día ISO + posición, cada
// uno con una rutina). Programar un plan crea un training_plan_assignment y, por cada
// hueco con fecha válida, un training_session normal con createAssignedSessions (mismo
// snapshot de contenido que sessions.create). Editar el plan o sus rutinas después NO
// cambia lo ya programado.
//
// Cada función recibe al usuario que actúa y aplica assertCoach/assertMember; el flag lo
// exige el router (featureProcedure("training_plans")).

import { db } from "@atleta/db/client"
import {
  athleteSession,
  routine,
  trainingPlan,
  trainingPlanAssignment,
  trainingPlanWeek,
  trainingPlanWorkout,
  trainingSession,
  user,
  isEnduranceContent,
  type AnyRoutineContent,
  type EnduranceContent,
  type Discipline,
  type RoutineContent,
} from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm"
import { ZodError } from "zod"
import { assertFeature, hasFeature } from "../lib/features"
import { ErrorDetails } from "../mcp/errors"
import { assertCanReadAthlete, assertCoach, assertMember } from "../routers/teams"
import { getZonesForDates } from "./athlete-zones"
import { genericEnduranceFields } from "./endurance-view"
import type { EnduranceEstimate } from "@atleta/endurance"
import { estimatePlanLoad, type PlanEstimate, type PlanEstimateWorkout } from "./plan-estimate"
import { addDays, mondayOf, workoutDate } from "./plan-calendar"
import { assertExercisesVisible } from "./exercise-visibility"
import { computePlanCalendar, type PlanCalendarSkip } from "./plan-calendar"
import { normalizeEnduranceContent } from "./endurance-content-input"
import { normalizeRoutineContent } from "./routine-content-input"
import { cloneRoutineContent, flattenContent } from "./routine-content"
import { notifyWorkoutAssigned } from "./push"
import { assertTemplateAttributesAccess, attributeConditions, attributesToColumns, hasAttributeChanges, hasAttributeFilters, toAttributes, type TemplateAttributeFilters } from "./template-attributes"
import { assertAssignableAthletes, createAssignedSessions, type Tx } from "./session-assign"
import {
  MAX_PLAN_WORKOUTS,
  MAX_SCHEDULE_SESSIONS,
  type PlanCancelAssignmentInput,
  type PlanCreateInput,
  type PlanDuplicateInput,
  type PlanEstimateInput,
  type PlanInlineRoutineInput,
  type PlanScheduleInput,
  type PlanUpdateInput,
  type PlanWeekMetaInput,
  type PlanWorkoutInput,
} from "./training-plan-input"

export * from "./training-plan-input"

export type PlanActor = { id: string; email: string }

type PlanRow = typeof trainingPlan.$inferSelect
type WorkoutRow = typeof trainingPlanWorkout.$inferSelect
type RoutineRow = typeof routine.$inferSelect

const badRequest = (message: string) => new TRPCError({ code: "BAD_REQUEST", message })

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function loadPlan(planId: string): Promise<PlanRow> {
  const [p] = await db.select().from(trainingPlan).where(eq(trainingPlan.id, planId)).limit(1)
  if (!p) throw new TRPCError({ code: "NOT_FOUND", message: "No existe ese plan. Búscalo con list_plans." })
  return p
}

/** updatedAt nuevo, siempre posterior al anterior (la concurrencia optimista lo compara). */
function nextUpdatedAt(previous?: Date): Date {
  const now = new Date()
  return previous && now.getTime() <= previous.getTime() ? new Date(previous.getTime() + 1) : now
}

type PreparedRoutine = { key: string; name: string; discipline: Discipline; content: AnyRoutineContent }

/**
 * Normaliza el contenido de las rutinas inline y exige que sus ejercicios sean visibles
 * para quien edita (mismo criterio que routines.updateContent). Fuera de la transacción.
 * Las de resistencia (`discipline` swim, bike o run con `endurance`) exigen el flag `endurance` (D47) y no
 * tienen ejercicios que comprobar.
 */
async function prepareInlineRoutines(actor: PlanActor, teamId: string, routines: PlanInlineRoutineInput[] | undefined) {
  const list = routines ?? []
  if (list.some((r) => (r.discipline ?? "strength") !== "strength")) assertFeature(actor, "endurance")
  const prepared: PreparedRoutine[] = list.map((r, i) => {
    const discipline = r.discipline ?? "strength"
    if (discipline === "strength") return { key: r.key, name: r.name, discipline, content: normalizeRoutineContent(r.content!) }
    try {
      return { key: r.key, name: r.name, discipline, content: normalizeEnduranceContent(r.endurance, discipline) }
    } catch (err) {
      if (!(err instanceof ZodError)) throw err
      const where = err.issues.slice(0, 3).map((x) => `routines.${i}.endurance.${x.path.join(".")}: ${x.message}`).join("; ")
      throw badRequest(where)
    }
  })
  const exerciseIds = prepared.flatMap((r) => (isEnduranceContent(r.content) ? [] : flattenContent(r.content).map((e) => e.exerciseId)))
  await assertExercisesVisible(exerciseIds, { userId: actor.id, teamId })
  return prepared
}

/** Una rutina usable en un plan: del mismo equipo, de entrenamiento y no archivada. */
function routineProblem(r: Pick<RoutineRow, "teamId" | "category" | "archivedAt"> | undefined, teamId: string): string | null {
  if (!r || r.teamId !== teamId) return "no existe en este equipo"
  if (r.category !== "training") return "es de evaluación (los planes solo admiten rutinas de entrenamiento)"
  if (r.archivedAt) return "está archivada (restáurala o usa otra)"
  return null
}

async function loadUsableRoutines(reader: Pick<Tx, "select">, actor: PlanActor, teamId: string, routineIds: readonly string[]) {
  const unique = [...new Set(routineIds)]
  const rows = unique.length > 0 ? await reader.select().from(routine).where(inArray(routine.id, unique)) : []
  const byId = new Map(rows.map((r) => [r.id, r]))
  const problems = unique.flatMap((id) => {
    const problem = routineProblem(byId.get(id), teamId)
    return problem ? [`${id} ${problem}`] : []
  })
  if (problems.length > 0) throw badRequest(`Rutina no válida para el plan: ${problems.slice(0, 5).join("; ")}`)
  // Las rutinas de resistencia en un plan exigen el flag `endurance`
  if (rows.some((r) => r.discipline !== "strength")) assertFeature(actor, "endurance")
  return byId
}

async function insertInlineRoutines(tx: Tx, actor: PlanActor, teamId: string, prepared: PreparedRoutine[]) {
  const keyToId = new Map<string, string>()
  if (prepared.length === 0) return { keyToId, created: [] as { key: string; routineId: string }[] }
  const now = new Date()
  const rows = await tx
    .insert(routine)
    .values(prepared.map((r) => ({
      name: r.name, teamId, createdBy: actor.id, category: "training" as const, kind: "main" as const, discipline: r.discipline,
      // La columna se tipa v1 (D18): el contenido v2 se guarda tal cual y se proyecta al salir
      content: r.content as RoutineContent, createdAt: now, updatedAt: now,
    })))
    .returning({ id: routine.id })
  const created = prepared.map((r, i) => ({ key: r.key, routineId: rows[i]!.id }))
  for (const c of created) keyToId.set(c.key, c.routineId)
  return { keyToId, created }
}

const slotKey = (week: number, weekday: number) => `${week}:${weekday}`

/** Filas de huecos nuevos: posición = siguiente libre del mismo día, en orden de llegada. */
function workoutRows(
  planId: string,
  workouts: PlanWorkoutInput[],
  keyToId: Map<string, string>,
  nextPosition: Map<string, number> = new Map(),
) {
  const now = new Date()
  return workouts.map((w) => {
    const key = slotKey(w.week, w.weekday)
    const position = nextPosition.get(key) ?? 0
    nextPosition.set(key, position + 1)
    const routineId = w.routineId ?? keyToId.get(w.routineKey!)
    if (!routineId) throw badRequest(`No hay ninguna rutina con key "${w.routineKey}" en routines`)
    return { planId, weekNumber: w.week, weekday: w.weekday, position, routineId, notes: w.notes || null, createdAt: now }
  })
}

const metaValues = (m: PlanWeekMetaInput) => ({
  ...(m.name !== undefined && { name: m.name || null }),
  ...(m.focus !== undefined && { focus: m.focus || null }),
  ...(m.notes !== undefined && { notes: m.notes || null }),
})

// ─── Lectura ──────────────────────────────────────────────────────────────────

// Filtros opcionales y aditivos (biblioteca de plantillas): sin ellos la lista es la de siempre.
export type ListPlansFilters = {
  kind?: "meso" | "week"
  visibility?: "personal" | "team"
  level?: string
  phase?: "transition" | "base" | "build" | "specific" | "competition"
  /** true = solo publicadas al equipo; false = solo no publicadas */
  published?: boolean
} & TemplateAttributeFilters

export async function listPlans(
  actor: PlanActor,
  input: { teamId: string; includeArchived?: boolean } & ListPlansFilters,
  opts: { templateMeta?: boolean } = {},
) {
  await assertMember(actor.id, input.teamId)
  if (hasAttributeFilters(input)) assertTemplateAttributesAccess(actor)
  const canSeeAttributes = hasFeature(actor, "endurance")
  const conditions = [eq(trainingPlan.teamId, input.teamId), ...attributeConditions(trainingPlan, input)]
  if (!input.includeArchived) conditions.push(ne(trainingPlan.status, "archived"))
  if (input.kind) conditions.push(eq(trainingPlan.kind, input.kind))
  if (input.visibility) conditions.push(eq(trainingPlan.visibility, input.visibility))
  if (input.level) conditions.push(eq(trainingPlan.level, input.level))
  if (input.phase) conditions.push(eq(trainingPlan.phase, input.phase))
  if (input.published !== undefined) {
    conditions.push(input.published ? isNotNull(trainingPlan.publishedAt) : isNull(trainingPlan.publishedAt))
  }

  const workoutCount = db
    .select({ planId: trainingPlanWorkout.planId, workouts: sql<number>`count(*)::int`.as("workouts") })
    .from(trainingPlanWorkout)
    .groupBy(trainingPlanWorkout.planId)
    .as("wc")
  const activeAssignments = db
    .select({ planId: trainingPlanAssignment.planId, active: sql<number>`count(*)::int`.as("active") })
    .from(trainingPlanAssignment)
    .where(eq(trainingPlanAssignment.status, "active"))
    .groupBy(trainingPlanAssignment.planId)
    .as("aa")

  const rows = await db
    .select({
      plan: trainingPlan,
      workoutCount: sql<number>`coalesce(${workoutCount.workouts}, 0)`,
      activeAssignments: sql<number>`coalesce(${activeAssignments.active}, 0)`,
    })
    .from(trainingPlan)
    .leftJoin(workoutCount, eq(workoutCount.planId, trainingPlan.id))
    .leftJoin(activeAssignments, eq(activeAssignments.planId, trainingPlan.id))
    .where(and(...conditions))
    .orderBy(desc(trainingPlan.updatedAt))

  // Solo la biblioteca (plans.library): disciplinas derivadas de las rutinas del plan. list/MCP no lo piden.
  const disciplinesByPlan = new Map<string, Discipline[]>()
  if (opts.templateMeta && rows.length > 0) {
    const ds = await db
      .selectDistinct({ planId: trainingPlanWorkout.planId, discipline: routine.discipline })
      .from(trainingPlanWorkout)
      .innerJoin(routine, eq(trainingPlanWorkout.routineId, routine.id))
      .where(inArray(trainingPlanWorkout.planId, rows.map((r) => r.plan.id)))
    for (const d of ds) disciplinesByPlan.set(d.planId, [...(disciplinesByPlan.get(d.planId) ?? []), d.discipline])
  }

  return {
    teamId: input.teamId,
    plans: rows.map(({ plan, workoutCount, activeAssignments }) => ({
      planId: plan.id,
      name: plan.name,
      goal: plan.goal,
      weeks: plan.weeksCount,
      status: plan.status,
      workoutCount: Number(workoutCount),
      activeAssignments: Number(activeAssignments),
      updatedAt: plan.updatedAt.toISOString(),
      ...(opts.templateMeta && {
        kind: plan.kind,
        visibility: plan.visibility,
        level: plan.level,
        phase: plan.phase,
        publishedAt: plan.publishedAt?.toISOString() ?? null,
        disciplines: (disciplinesByPlan.get(plan.id) ?? []).sort(),
      }),
      // Atributos de plantilla (D59): solo con el flag `endurance`; sin él la salida no cambia
      ...(canSeeAttributes && { attributes: toAttributes(plan) }),
    })),
  }
}

/** Publica (visibility team) o despublica (personal) un plan/plantilla. Solo coach; no toca updatedAt. */
export async function setPlanPublished(actor: PlanActor, input: { planId: string }, published: boolean) {
  const plan = await loadPlan(input.planId)
  await assertCoach(actor.id, plan.teamId)
  const [row] = await db
    .update(trainingPlan)
    .set(published
      ? { visibility: "team", publishedAt: new Date(), publishedBy: actor.id }
      : { visibility: "personal", publishedAt: null, publishedBy: null })
    .where(eq(trainingPlan.id, plan.id))
    .returning()
  return { planId: row!.id, visibility: row!.visibility, publishedAt: row!.publishedAt?.toISOString() ?? null }
}

/**
 * Archiva un plan (sale de la biblioteca y no se puede programar) o lo restaura al estado indicado (por defecto "active").
 * No toca lo ya programado: las sesiones y asignaciones existentes siguen. Devuelve el estado previo para poder deshacer.
 */
export async function setPlanArchived(actor: PlanActor, input: { planId: string; restoreStatus?: "draft" | "active" }, archived: boolean) {
  const plan = await loadPlan(input.planId)
  await assertCoach(actor.id, plan.teamId)
  const status = archived ? "archived" : (input.restoreStatus ?? "active")
  const [row] = await db
    .update(trainingPlan)
    .set({ status, updatedAt: nextUpdatedAt(plan.updatedAt) })
    .where(eq(trainingPlan.id, plan.id))
    .returning()
  return { planId: row!.id, status: row!.status, previousStatus: plan.status }
}

export async function getPlan(actor: PlanActor, input: { planId: string }) {
  const plan = await loadPlan(input.planId)
  const member = await assertMember(actor.id, plan.teamId)
  const canSeeEndurance = hasFeature(actor, "endurance")

  const [weeks, workouts] = await Promise.all([
    db.select().from(trainingPlanWeek).where(eq(trainingPlanWeek.planId, plan.id)).orderBy(asc(trainingPlanWeek.weekNumber)),
    db
      .select({ workout: trainingPlanWorkout, routineName: routine.name, discipline: routine.discipline, routineContent: routine.content })
      .from(trainingPlanWorkout)
      .leftJoin(routine, eq(trainingPlanWorkout.routineId, routine.id))
      .where(eq(trainingPlanWorkout.planId, plan.id))
      .orderBy(asc(trainingPlanWorkout.weekNumber), asc(trainingPlanWorkout.weekday), asc(trainingPlanWorkout.position)),
  ])

  // La misma rutina suele repetirse varias veces en el plan: una estimación por routineId
  const estimateByRoutine = new Map<string, EnduranceEstimate | null>()
  const estimateOf = (routineId: string | null, content: unknown): EnduranceEstimate | null => {
    if (!isEnduranceContent(content)) return null
    if (!routineId) return genericEnduranceFields(content).estimate
    if (!estimateByRoutine.has(routineId)) estimateByRoutine.set(routineId, genericEnduranceFields(content).estimate)
    return estimateByRoutine.get(routineId)!
  }

  const schedule = weeks.map((w) => {
    const days = new Map<number, { workoutId: string; position: number; routineId: string | null; routineName: string | null; notes: string | null; discipline: Discipline | null; estimate: EnduranceEstimate | null }[]>()
    for (const { workout, routineName, discipline, routineContent } of workouts) {
      if (workout.weekNumber !== w.weekNumber) continue
      const list = days.get(workout.weekday) ?? []
      // Sin el flag `endurance` no se exponen las rutinas de resistencia (marcador neutro, D28)
      const hidden = discipline != null && discipline !== "strength" && !canSeeEndurance
      list.push({
        workoutId: workout.id, position: workout.position,
        routineId: hidden ? null : workout.routineId,
        routineName: hidden ? "Rutina de resistencia (sin acceso)" : routineName ?? null,
        notes: workout.notes,
        // Aditivos (D53): disciplina y, en resistencia, estimación con rangos genéricos (sin zonas de atleta)
        discipline: hidden ? null : discipline ?? null,
        estimate: hidden ? null : estimateOf(workout.routineId, routineContent),
      })
      days.set(workout.weekday, list)
    }
    return {
      week: w.weekNumber,
      name: w.name,
      focus: w.focus,
      notes: w.notes,
      days: [...days.entries()].map(([weekday, list]) => ({ weekday, workouts: list })),
    }
  })

  return {
    planId: plan.id,
    teamId: plan.teamId,
    name: plan.name,
    description: plan.description,
    goal: plan.goal,
    weeks: plan.weeksCount,
    status: plan.status,
    // Aditivos (constructor): tipo, fase, nivel y publicación de la plantilla
    kind: plan.kind,
    phase: plan.phase,
    level: plan.level,
    visibility: plan.visibility,
    publishedAt: plan.publishedAt?.toISOString() ?? null,
    ...(canSeeEndurance && { attributes: toAttributes(plan) }),
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
    schedule,
    // Las asignaciones (y sus atletas) solo las ve el coach
    assignments: member.role === "coach" ? await assignmentsOf(plan.id) : [],
  }
}

async function assignmentsOf(planId: string) {
  const assignments = await db
    .select()
    .from(trainingPlanAssignment)
    .where(eq(trainingPlanAssignment.planId, planId))
    .orderBy(desc(trainingPlanAssignment.createdAt))
  if (assignments.length === 0) return []

  const ids = assignments.map((a) => a.id)
  const [sessions, athletes] = await Promise.all([
    db
      .select({ id: trainingSession.id, assignmentId: trainingSession.planAssignmentId, status: trainingSession.status })
      .from(trainingSession)
      .where(inArray(trainingSession.planAssignmentId, ids)),
    db
      .select({ sessionId: athleteSession.sessionId, assignmentId: trainingSession.planAssignmentId, athleteId: athleteSession.athleteId, name: user.name, status: athleteSession.status })
      .from(athleteSession)
      .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
      .innerJoin(user, eq(athleteSession.athleteId, user.id))
      .where(inArray(trainingSession.planAssignmentId, ids))
      .orderBy(asc(user.name)),
  ])

  // Una sesión cuenta como completada si la cerró el coach o si todos sus atletas activos la terminaron
  const athletesBySession = new Map<string, string[]>()
  for (const a of athletes) {
    if (a.status === "cancelled") continue
    athletesBySession.set(a.sessionId, [...(athletesBySession.get(a.sessionId) ?? []), a.status])
  }

  return assignments.map((a) => {
    const own = sessions.filter((s) => s.assignmentId === a.id)
    const cancelled = own.filter((s) => s.status === "cancelled").length
    const completed = own.filter((s) => {
      if (s.status === "completed") return true
      if (s.status === "cancelled") return false
      const statuses = athletesBySession.get(s.id) ?? []
      return statuses.length > 0 && statuses.every((st) => st === "completed")
    }).length
    const seen = new Map<string, { athleteId: string; name: string }>()
    for (const at of athletes) if (at.assignmentId === a.id && !seen.has(at.athleteId)) seen.set(at.athleteId, { athleteId: at.athleteId, name: at.name })
    return {
      assignmentId: a.id,
      startDate: a.startDate,
      status: a.status,
      createdAt: a.createdAt.toISOString(),
      cancelledAt: a.cancelledAt?.toISOString() ?? null,
      athletes: [...seen.values()],
      sessions: { total: own.length, completed, cancelled },
    }
  })
}

// ─── Escritura ────────────────────────────────────────────────────────────────

/** El tipo de plantilla sale de la duración: 1 semana = "week"; más = "meso". */
export function planKindForWeeks(weeks: number): "meso" | "week" {
  return weeks === 1 ? "week" : "meso"
}

export async function createPlan(actor: PlanActor, input: PlanCreateInput) {
  await assertCoach(actor.id, input.teamId)
  if (hasAttributeChanges(input.attributes)) assertTemplateAttributesAccess(actor)
  const prepared = await prepareInlineRoutines(actor, input.teamId, input.routines)
  await loadUsableRoutines(db, actor, input.teamId, input.workouts.flatMap((w) => (w.routineId ? [w.routineId] : [])))

  return db.transaction(async (tx) => {
    const now = new Date()
    const [plan] = await tx
      .insert(trainingPlan)
      .values({
        teamId: input.teamId,
        createdBy: actor.id,
        name: input.name,
        description: input.description || null,
        goal: input.goal || null,
        weeksCount: input.weeks,
        kind: planKindForWeeks(input.weeks),
        ...(input.phase !== undefined && { phase: input.phase }),
        ...(input.level !== undefined && { level: input.level }),
        ...(input.attributes && attributesToColumns(input.attributes)),
        createdAt: now,
        updatedAt: now,
      })
      .returning()

    const meta = new Map((input.weekMeta ?? []).map((m) => [m.week, m]))
    await tx.insert(trainingPlanWeek).values(
      Array.from({ length: input.weeks }, (_, i) => {
        const m = meta.get(i + 1)
        return { planId: plan!.id, weekNumber: i + 1, name: m?.name || null, focus: m?.focus || null, notes: m?.notes || null }
      }),
    )

    const { keyToId, created } = await insertInlineRoutines(tx, actor, input.teamId, prepared)
    const rows = workoutRows(plan!.id, input.workouts, keyToId)
    if (rows.length > 0) await tx.insert(trainingPlanWorkout).values(rows)

    return { planId: plan!.id, updatedAt: plan!.updatedAt.toISOString(), createdRoutines: created, workoutCount: rows.length }
  })
}

export async function updatePlan(actor: PlanActor, input: PlanUpdateInput) {
  const current = await loadPlan(input.planId)
  await assertCoach(actor.id, current.teamId)
  if (hasAttributeChanges(input.attributes)) assertTemplateAttributesAccess(actor)
  const teamId = current.teamId
  const prepared = await prepareInlineRoutines(actor, teamId, input.routines)
  const incoming = [...(input.addWorkouts ?? []), ...(input.replaceWorkouts ?? [])]
  await loadUsableRoutines(db, actor, teamId, incoming.flatMap((w) => (w.routineId ? [w.routineId] : [])))

  return db.transaction(async (tx) => {
    const [plan] = await tx.select().from(trainingPlan).where(eq(trainingPlan.id, input.planId)).for("update")
    if (!plan) throw new TRPCError({ code: "NOT_FOUND", message: "No existe ese plan. Búscalo con list_plans." })
    if (plan.updatedAt.getTime() !== Date.parse(input.expectedUpdatedAt)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "El plan cambió desde que lo leíste.",
        cause: new ErrorDetails({ updatedAt: plan.updatedAt.toISOString() }, { hint: "Vuelve a leerlo con get_plan y reintenta con su updatedAt." }),
      })
    }

    const existing = await tx.select().from(trainingPlanWorkout).where(eq(trainingPlanWorkout.planId, plan.id))
    const existingIds = new Set(existing.map((w) => w.id))
    const removeIds = new Set(input.removeWorkoutIds ?? [])
    const unknown = [...removeIds].filter((id) => !existingIds.has(id))
    if (unknown.length > 0) throw badRequest(`Estos huecos no son del plan: ${unknown.slice(0, 5).join(", ")}. Consulta los ids con get_plan.`)

    const kept: WorkoutRow[] = input.replaceWorkouts ? [] : existing.filter((w) => !removeIds.has(w.id))
    const added = input.replaceWorkouts ?? input.addWorkouts ?? []
    const weeks = input.weeks ?? plan.weeksCount
    // El tipo (semana / mesociclo) sale de la duración: 1 semana = "week"; más = "meso"

    if (kept.length + added.length > MAX_PLAN_WORKOUTS) throw badRequest(`Un plan admite como máximo ${MAX_PLAN_WORKOUTS} entrenamientos`)
    const outside = [...kept.map((w) => w.weekNumber), ...added.map((w) => w.week), ...(input.weekMeta ?? []).map((m) => m.week)]
      .filter((w) => w > weeks)
    if (outside.length > 0) {
      throw badRequest(
        `El plan quedaría con ${weeks} semanas pero hay datos en la semana ${Math.max(...outside)}; ` +
          "quita esos huecos (removeWorkoutIds o replaceWorkouts) o aumenta weeks",
      )
    }

    // Semanas nuevas antes de insertar huecos (FK plan_id + week_number)
    if (weeks > plan.weeksCount) {
      await tx.insert(trainingPlanWeek).values(
        Array.from({ length: weeks - plan.weeksCount }, (_, i) => ({ planId: plan.id, weekNumber: plan.weeksCount + i + 1 })),
      )
    }

    if (input.replaceWorkouts) await tx.delete(trainingPlanWorkout).where(eq(trainingPlanWorkout.planId, plan.id))
    else if (removeIds.size > 0) await tx.delete(trainingPlanWorkout).where(inArray(trainingPlanWorkout.id, [...removeIds]))

    const { keyToId, created } = await insertInlineRoutines(tx, actor, teamId, prepared)
    const nextPosition = new Map<string, number>()
    for (const w of kept) {
      const key = slotKey(w.weekNumber, w.weekday)
      nextPosition.set(key, Math.max(nextPosition.get(key) ?? 0, w.position + 1))
    }
    const rows = workoutRows(plan.id, added, keyToId, nextPosition)
    if (rows.length > 0) await tx.insert(trainingPlanWorkout).values(rows)

    // Reducir semanas solo cuando ya no quedan huecos fuera (verificado arriba)
    if (weeks < plan.weeksCount) {
      await tx.delete(trainingPlanWeek).where(and(eq(trainingPlanWeek.planId, plan.id), sql`${trainingPlanWeek.weekNumber} > ${weeks}`))
    }

    for (const m of input.weekMeta ?? []) {
      const values = metaValues(m)
      if (Object.keys(values).length === 0) continue
      await tx.update(trainingPlanWeek).set(values).where(and(eq(trainingPlanWeek.planId, plan.id), eq(trainingPlanWeek.weekNumber, m.week)))
    }

    const updatedAt = nextUpdatedAt(plan.updatedAt)
    await tx
      .update(trainingPlan)
      .set({
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description || null }),
        ...(input.goal !== undefined && { goal: input.goal || null }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.phase !== undefined && { phase: input.phase }),
        ...(input.level !== undefined && { level: input.level }),
        ...(input.attributes && attributesToColumns(input.attributes)),
        weeksCount: weeks,
        kind: planKindForWeeks(weeks),
        updatedAt,
      })
      .where(eq(trainingPlan.id, plan.id))

    return { planId: plan.id, updatedAt: updatedAt.toISOString(), createdRoutines: created, workoutCount: kept.length + rows.length }
  })
}

export async function duplicatePlan(actor: PlanActor, input: PlanDuplicateInput) {
  const source = await loadPlan(input.planId)
  await assertCoach(actor.id, source.teamId)

  return db.transaction(async (tx) => {
    const [weeks, workouts] = await Promise.all([
      tx.select().from(trainingPlanWeek).where(eq(trainingPlanWeek.planId, source.id)),
      tx.select().from(trainingPlanWorkout).where(eq(trainingPlanWorkout.planId, source.id)),
    ])

    // copyRoutines: una copia de cada rutina distinta del plan; la copia del plan apunta a ellas
    const routineMap = new Map<string, string>()
    const createdRoutines: { sourceRoutineId: string; routineId: string; name: string }[] = []
    if (input.copyRoutines) {
      const ids = [...new Set(workouts.flatMap((w) => (w.routineId ? [w.routineId] : [])))]
      const originals = ids.length > 0 ? await tx.select().from(routine).where(inArray(routine.id, ids)) : []
      const now = new Date()
      if (originals.some((r) => r.discipline !== "strength")) assertFeature(actor, "endurance")
      for (const r of originals) {
        const name = `${r.name} (copia)`
        const [copy] = await tx
          .insert(routine)
          .values({ name, teamId: r.teamId, createdBy: actor.id, category: r.category, kind: r.kind, discipline: r.discipline, content: cloneRoutineContent(r.content), sport: r.sport, distance: r.distance, levelSwim: r.levelSwim, levelBike: r.levelBike, levelRun: r.levelRun, contentTags: r.contentTags, createdAt: now, updatedAt: now })
          .returning({ id: routine.id })
        routineMap.set(r.id, copy!.id)
        createdRoutines.push({ sourceRoutineId: r.id, routineId: copy!.id, name })
      }
    }

    const now = new Date()
    const [plan] = await tx
      .insert(trainingPlan)
      .values({
        teamId: source.teamId,
        createdBy: actor.id,
        name: input.name ?? `${source.name} (copia)`,
        description: source.description,
        goal: source.goal,
        weeksCount: source.weeksCount,
        // La copia conserva la fase y el nivel; el tipo sale de la duración; nace personal
        kind: planKindForWeeks(source.weeksCount),
        phase: source.phase,
        level: source.level,
        // Los atributos de plantilla también se copian
        sport: source.sport, distance: source.distance, levelSwim: source.levelSwim, levelBike: source.levelBike, levelRun: source.levelRun, contentTags: source.contentTags,
        status: "draft",
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    if (weeks.length > 0) {
      await tx.insert(trainingPlanWeek).values(weeks.map((w) => ({ planId: plan!.id, weekNumber: w.weekNumber, name: w.name, focus: w.focus, notes: w.notes })))
    }
    if (workouts.length > 0) {
      await tx.insert(trainingPlanWorkout).values(
        workouts.map((w) => ({
          planId: plan!.id,
          weekNumber: w.weekNumber,
          weekday: w.weekday,
          position: w.position,
          routineId: w.routineId ? (routineMap.get(w.routineId) ?? w.routineId) : null,
          notes: w.notes,
          createdAt: now,
        })),
      )
    }
    return { planId: plan!.id, name: plan!.name, updatedAt: plan!.updatedAt.toISOString(), workoutCount: workouts.length, createdRoutines }
  })
}

export type ScheduledPlanSession = {
  date: string
  week: number
  weekday: number
  position: number
  workoutId: string
  routineId: string
  routineName: string
  sessionId?: string
  status?: "scheduled" | "active"
}

/** Pista de un schedule_plan repetido (CONFLICT con el assignmentId existente). */
export const DUPLICATE_SCHEDULE_HINT =
  "Si es un reintento, el plan ya quedó programado: revísalo con get_plan. Para reprogramarlo, cancela antes esa asignación con cancel_plan_assignment."

/**
 * Asignación activa del plan con la misma fecha de inicio y exactamente los mismos atletas
 * (un reintento de schedule_plan), o null. Los atletas de una asignación son los de sus sesiones.
 */
async function findDuplicateAssignment(tx: Tx | typeof db, planId: string, startDate: string, athleteIds: string[]): Promise<string | null> {
  const candidates = await tx
    .select({ id: trainingPlanAssignment.id })
    .from(trainingPlanAssignment)
    .where(and(eq(trainingPlanAssignment.planId, planId), eq(trainingPlanAssignment.startDate, startDate), eq(trainingPlanAssignment.status, "active")))
  if (candidates.length === 0) return null
  const rows = await tx
    .selectDistinct({ assignmentId: trainingSession.planAssignmentId, athleteId: athleteSession.athleteId })
    .from(athleteSession)
    .innerJoin(trainingSession, eq(trainingSession.id, athleteSession.sessionId))
    .where(inArray(trainingSession.planAssignmentId, candidates.map((c) => c.id)))
  const wanted = [...new Set(athleteIds)].sort().join(",")
  for (const c of candidates) {
    const athletes = rows.filter((r) => r.assignmentId === c.id).map((r) => r.athleteId).sort().join(",")
    if (athletes === wanted) return c.id
  }
  return null
}

function duplicateConflict(assignmentId: string) {
  return new TRPCError({
    code: "CONFLICT",
    message: `Este plan ya está programado para esos mismos atletas desde esa fecha (asignación ${assignmentId}); no se creó otra.`,
    cause: new ErrorDetails({ assignmentId }, { hint: DUPLICATE_SCHEDULE_HINT }),
  })
}

/** `assignmentId`/`planName` null = rutinas sueltas (asignadas a mano, fuera de un plan). */
export type ScheduleOverlap = { athleteId: string; assignmentId: string | null; planName: string | null; sessions: number; from: string; to: string }

/**
 * Todas las sesiones aún no empezadas de esos atletas (de otro mesociclo o sueltas) que caen en la ventana del plan nuevo
 * (desde su inicio, sin tocar el pasado, hasta su última semana). Son las que se sobrescriben al programar.
 */
async function findOverlaps(tx: Tx | typeof db, teamId: string, athleteIds: string[], from: string, to: string) {
  const rows = await tx
    .select({
      sessionId: trainingSession.id,
      athleteId: athleteSession.athleteId,
      assignmentId: trainingSession.planAssignmentId,
      planName: trainingPlan.name,
      date: trainingSession.scheduledDate,
    })
    .from(trainingSession)
    .innerJoin(athleteSession, eq(athleteSession.sessionId, trainingSession.id))
    .leftJoin(trainingPlanAssignment, eq(trainingPlanAssignment.id, trainingSession.planAssignmentId))
    .leftJoin(trainingPlan, eq(trainingPlan.id, trainingPlanAssignment.planId))
    .where(and(
      eq(trainingSession.teamId, teamId),
      inArray(athleteSession.athleteId, athleteIds),
      ne(trainingSession.status, "cancelled"),
      eq(athleteSession.status, "scheduled"),
      sql`${trainingSession.scheduledDate} between ${from} and ${to}`,
    ))
  const by = new Map<string, ScheduleOverlap & { ids: string[] }>()
  for (const r of rows) {
    if (!r.date) continue
    const k = `${r.athleteId}|${r.assignmentId ?? ""}`
    const cur = by.get(k)
    if (cur) {
      cur.sessions++
      cur.ids.push(r.sessionId)
      if (r.date < cur.from) cur.from = r.date
      if (r.date > cur.to) cur.to = r.date
    } else by.set(k, { athleteId: r.athleteId, assignmentId: r.assignmentId, planName: r.planName, sessions: 1, from: r.date, to: r.date, ids: [r.sessionId] })
  }
  return [...by.values()]
}

/**
 * Aplica el plan a atletas desde `startDate`. Con `dryRun` solo calcula (no escribe) e indica en
 * `duplicateOf` si ya existe esa misma programación; si no, crea en una transacción la asignación
 * y una sesión por hueco programable. Una asignación activa del mismo plan, con la misma fecha de
 * inicio y los mismos atletas → CONFLICT con su assignmentId (idempotencia ante reintentos).
 */
export async function schedulePlan(
  actor: PlanActor,
  input: PlanScheduleInput,
  opts: {
    today: string
    /** Uso interno (plantilla de temporada): corre dentro de la transacción del llamador (savepoint) y etiqueta la asignación. */
    tx?: Tx
    seasonLink?: { seasonId: string; phase: (typeof trainingPlanAssignment.$inferInsert)["phase"] }
    /** Si se da, el aviso al atleta no se envía aquí: se entrega para enviarlo tras confirmar la transacción externa. */
    deferNotify?: (send: () => void) => void
  },
) {
  const plan = await loadPlan(input.planId)
  await assertCoach(actor.id, plan.teamId)
  if (plan.status === "archived") throw badRequest("El plan está archivado; cambia su estado con update_plan para poder programarlo")

  const athleteIds = [...new Set(input.athleteIds)]
  await assertAssignableAthletes(db, plan.teamId, athleteIds)

  const workouts = await db.select().from(trainingPlanWorkout).where(eq(trainingPlanWorkout.planId, plan.id))
  const { entries, skipped } = computePlanCalendar({ startDate: input.startDate, today: opts.today, workouts })
  const routines = await loadUsableRoutines(db, actor, plan.teamId, entries.map((e) => e.routineId))

  const total = entries.length * athleteIds.length
  if (total > MAX_SCHEDULE_SESSIONS) {
    throw badRequest(
      `Se crearían ${total} sesiones de atleta (${entries.length} entrenamientos × ${athleteIds.length} atletas); ` +
        `el máximo por aplicación es ${MAX_SCHEDULE_SESSIONS}. Programa a menos atletas a la vez.`,
    )
  }

  const sessions: ScheduledPlanSession[] = entries.map((e) => ({
    date: e.date,
    week: e.week,
    weekday: e.weekday,
    position: e.position,
    workoutId: e.workoutId,
    routineId: e.routineId,
    routineName: routines.get(e.routineId)!.name,
  }))
  // Ventana que ocupa el plan nuevo (sin tocar el pasado): lo que otros mesociclos tengan ahí se sobrescribe
  const windowFrom = [mondayOf(input.startDate), opts.today].sort().pop()!
  const windowTo = addDays(mondayOf(input.startDate), plan.weeksCount * 7 - 1)
  const publicOverlaps = (list: Awaited<ReturnType<typeof findOverlaps>>): ScheduleOverlap[] => list.map(({ ids: _ids, ...o }) => o)
  const result = (assignmentId: string | null, list: ScheduledPlanSession[], skippedList: PlanCalendarSkip[], overlaps: ScheduleOverlap[]) => ({
    assignmentId,
    dryRun: input.dryRun,
    startDate: input.startDate,
    athleteIds,
    sessions: list,
    skipped: skippedList,
    /** Mesociclos activos de esos atletas que se empalman; al programar con `replaceOverlap` se sobrescriben sus sesiones aún no empezadas. */
    overlaps,
  })

  if (input.dryRun) {
    const overlaps = publicOverlaps(await findOverlaps(db, plan.teamId, athleteIds, windowFrom, windowTo))
    // Con replaceOverlap, repetir la misma programación ya no bloquea: el nuevo sobrescribe al anterior
    const duplicateOf = input.replaceOverlap ? null : await findDuplicateAssignment(db, plan.id, input.startDate, athleteIds)
    return { ...result(null, sessions, skipped, overlaps), duplicateOf }
  }

  if (entries.length === 0) {
    throw badRequest("Ningún entrenamiento del plan cae en una fecha programable (desde la fecha de inicio y desde hoy). Revisa startDate con dryRun.")
  }
  // Ya lo exige training_plans (REQUIRES), pero las fechas futuras son justo lo que protege el flag
  if (entries.some((e) => e.date > opts.today)) assertFeature(actor, "scheduled_sessions")

  const scheduled = await (opts.tx ?? db).transaction(async (tx) => {
    // Bloquea el plan: dos schedule_plan idénticos simultáneos se serializan y el segundo ve el duplicado
    await tx.select({ id: trainingPlan.id }).from(trainingPlan).where(eq(trainingPlan.id, plan.id)).for("update")
    const duplicate = input.replaceOverlap ? null : await findDuplicateAssignment(tx, plan.id, input.startDate, athleteIds)
    if (duplicate) throw duplicateConflict(duplicate)

    // Empalme con otros mesociclos: el nuevo manda y cancela lo aún no empezado del anterior en esa ventana
    const found = await findOverlaps(tx, plan.teamId, athleteIds, windowFrom, windowTo)
    if (found.length > 0 && input.replaceOverlap) {
      await tx.update(trainingSession).set({ status: "cancelled" }).where(inArray(trainingSession.id, found.flatMap((o) => o.ids)))
    }

    const [assignment] = await tx
      .insert(trainingPlanAssignment)
      .values({
        planId: plan.id,
        teamId: plan.teamId,
        assignedBy: actor.id,
        startDate: input.startDate,
        ...(opts.seasonLink ? { seasonId: opts.seasonLink.seasonId, phase: opts.seasonLink.phase } : {}),
      })
      .returning()

    // Una llamada a createAssignedSessions por rutina (mismo snapshot que sessions.create)
    const byRoutine = new Map<string, number[]>()
    entries.forEach((e, i) => byRoutine.set(e.routineId, [...(byRoutine.get(e.routineId) ?? []), i]))
    const out = [...sessions]
    for (const [routineId, indexes] of byRoutine) {
      const created = await createAssignedSessions(tx, {
        routine: routines.get(routineId)!,
        teamId: plan.teamId,
        athleteIds,
        dates: indexes.map((i) => entries[i]!.date),
        startedBy: actor.id,
        planAssignmentId: assignment!.id,
        planWorkoutIds: indexes.map((i) => entries[i]!.workoutId),
        // Orden dentro del día = posición del hueco en el plan; el tipo sale de la rutina
        positions: routines.get(routineId)!.category === "training" ? indexes.map((i) => entries[i]!.position) : undefined,
        today: opts.today,
      })
      // Una sesión por atleta y fecha (fecha primero): el resultado del plan lleva la del primer atleta
      indexes.forEach((i, j) => {
        const s = created[j * athleteIds.length]!
        out[i] = { ...out[i]!, sessionId: s.id, status: s.status === "scheduled" ? "scheduled" : "active" }
      })
    }
    return result(assignment!.id, out, skipped, input.replaceOverlap ? publicOverlaps(found) : [])
  })
  // Un solo aviso del plan (no uno por sesión), una vez confirmada la transacción
  const send = () => void notifyWorkoutAssigned({
    coachId: actor.id, athleteIds, routineId: entries[0]!.routineId, planName: plan.name,
    sessionIds: entries.map((e) => e.workoutId), dates: entries.map((e) => e.date), today: opts.today,
  })
  if (opts.deferNotify) opts.deferNotify(send)
  else send()
  return scheduled
}

/**
 * Cancela las sesiones de una asignación que todavía no empezó ningún atleta (desde
 * `fromDate` si se indica). Las iniciadas o completadas se conservan. Sin `fromDate` la
 * asignación queda cancelada.
 */
export async function cancelPlanAssignment(actor: PlanActor, input: PlanCancelAssignmentInput) {
  const [assignment] = await db.select().from(trainingPlanAssignment).where(eq(trainingPlanAssignment.id, input.assignmentId)).limit(1)
  if (!assignment) throw new TRPCError({ code: "NOT_FOUND", message: "No existe esa asignación de plan. Consulta las asignaciones con get_plan." })
  await assertCoach(actor.id, assignment.teamId)

  return db.transaction(async (tx) => {
    const sessions = await tx
      .select({ id: trainingSession.id, scheduledDate: trainingSession.scheduledDate, status: trainingSession.status })
      .from(trainingSession)
      .where(eq(trainingSession.planAssignmentId, assignment.id))
      .for("update")
    const started = new Set(
      sessions.length === 0
        ? []
        : (
            await tx
              .select({ sessionId: athleteSession.sessionId })
              .from(athleteSession)
              .where(and(inArray(athleteSession.sessionId, sessions.map((s) => s.id)), inArray(athleteSession.status, ["active", "completed"])))
          ).map((r) => r.sessionId),
    )

    const open = sessions.filter((s) => s.status !== "cancelled")
    const toCancel = open.filter(
      (s) => s.status !== "completed" && !started.has(s.id) && (!input.fromDate || (s.scheduledDate !== null && s.scheduledDate >= input.fromDate)),
    )
    if (toCancel.length > 0) {
      await tx.update(trainingSession).set({ status: "cancelled" }).where(inArray(trainingSession.id, toCancel.map((s) => s.id)))
    }

    let status = assignment.status
    if (!input.fromDate && status !== "cancelled") {
      status = "cancelled"
      await tx.update(trainingPlanAssignment).set({ status, cancelledAt: new Date() }).where(eq(trainingPlanAssignment.id, assignment.id))
    }
    return { assignmentId: assignment.id, status, cancelledSessions: toCancel.length, keptSessions: open.length - toCancel.length }
  })
}

// ─── Estimar (P4c, D49) ───────────────────────────────────────────────────────

const asRoutineInfo = (discipline: Discipline, content: unknown) => ({
  discipline,
  endurance: discipline !== "strength" && isEnduranceContent(content as AnyRoutineContent) ? (content as EnduranceContent) : null,
})

/**
 * Carga estimada de un plan guardado o de un borrador (no guarda nada): sesiones, minutos, metros y volumen por zona por
 * semana y disciplina. Exige el flag `endurance` además del de planes. Con `athleteId` usa las zonas de ese atleta
 * vigentes en la fecha de cada sesión (coach del equipo o el propio atleta); sin él, ritmos por defecto (`estimated`).
 */
export async function estimatePlan(
  actor: PlanActor,
  input: PlanEstimateInput,
  opts: { today: string },
): Promise<PlanEstimate & { planId?: string; teamId: string; athleteId?: string }> {
  assertFeature(actor, "endurance")
  let teamId: string
  let weeks: number
  let workouts: PlanEstimateWorkout[]

  if (input.planId) {
    const plan = await loadPlan(input.planId)
    teamId = plan.teamId
    weeks = plan.weeksCount
    await assertMember(actor.id, teamId)
    const rows = await db
      .select({ weekNumber: trainingPlanWorkout.weekNumber, weekday: trainingPlanWorkout.weekday, discipline: routine.discipline, content: routine.content })
      .from(trainingPlanWorkout)
      .leftJoin(routine, eq(trainingPlanWorkout.routineId, routine.id))
      .where(eq(trainingPlanWorkout.planId, plan.id))
    workouts = rows.map((r) => ({ week: r.weekNumber, weekday: r.weekday, routine: r.discipline ? asRoutineInfo(r.discipline, r.content) : null }))
  } else {
    const draft = input.draft!
    teamId = input.teamId!
    weeks = draft.weeks
    await assertCoach(actor.id, teamId)
    const prepared = await prepareInlineRoutines(actor, teamId, draft.routines)
    const existing = await loadUsableRoutines(db, actor, teamId, draft.workouts.flatMap((w) => (w.routineId ? [w.routineId] : [])))
    const byKey = new Map(prepared.map((r) => [r.key, asRoutineInfo(r.discipline, r.content)]))
    workouts = draft.workouts.map((w) => {
      const row = w.routineKey === undefined ? existing.get(w.routineId!) : undefined
      const r = w.routineKey !== undefined ? byKey.get(w.routineKey) : row && asRoutineInfo(row.discipline, row.content)
      return { week: w.week, weekday: w.weekday, routine: r ?? null }
    })
  }

  if (input.athleteId) await assertCanReadAthlete(actor.id, teamId, input.athleteId)
  const startDate = input.startDate ?? opts.today
  const endurance = workouts.filter((w) => w.routine?.endurance)
  const resolve = input.athleteId && endurance.length > 0
    ? await getZonesForDates(
        input.athleteId,
        teamId,
        [...new Set(endurance.map((w) => w.routine!.discipline as "swim" | "bike" | "run"))],
        [...new Set(endurance.map((w) => workoutDate(startDate, w.week, w.weekday)))],
      )
    : null
  const estimate = estimatePlanLoad({ weeks, startDate, workouts, zonesFor: (d, date) => resolve?.(d, date)?.zones ?? null })
  return { ...(input.planId && { planId: input.planId }), teamId, ...(input.athleteId && { athleteId: input.athleteId }), ...estimate }
}
