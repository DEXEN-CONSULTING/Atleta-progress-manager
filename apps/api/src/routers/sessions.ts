import { db } from "@atleta/db/client"
import {
  type Discipline,
  athleteExerciseRm,
  athleteSession,
  athleteSessionExerciseCancelled,
  exercise,
  isEnduranceContent,
  routine,
  sessionExercise,
  sessionSetTarget,
  setRecord,
  team,
  teamMember,
  trainingSession,
  user,
} from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, asc, desc, eq, gt, gte, inArray, lte, or, SQL, sql } from "drizzle-orm"
import { z } from "zod"
import { zoneProfileFromContent } from "@atleta/db/body-zones"
import { exerciseZones, withZoneProfiles } from "../services/body-zones"
import { notifyWorkoutAssigned } from "../services/push"
import { compareCalendarItems, calendarDate, MAX_CALENDAR_DAYS, type MyCalendarItem } from "../services/session-calendar"
import { routineKindSchema, scheduledTimeSchema, toHHMM } from "../services/routine-kind"
import { computeSessionLocks, lockForSession, startRefusalError, type LockCandidate, type SessionLockReason } from "../services/session-rules"
import { triggerExerciseReport } from "../services/report-trigger"
import { flattenContent, targetsForExercise } from "../services/routine-content"
import { assertDisciplineMatchesContent, routineAnyContentSchema } from "../services/endurance-content-schema"
import { assertExercisesVisible } from "../services/exercise-visibility"
import { loadDayPlan } from "../services/day-plan"
import { buildAthleteRange, buildTimelineWeeks, daysBetween, MAX_ATHLETE_RANGE_DAYS, MAX_TIMELINE_DAYS, type AthleteRangeRow } from "../services/athlete-range"
import { listSeasonsOverlapping } from "../services/seasons"
import { addDays, mondayOf } from "../services/plan-calendar"
import { buildTeamRange, MAX_TEAM_RANGE_DAYS, rangeDays } from "../services/team-calendar"
import { toSessionOutput } from "../services/routine-output"
import { enduranceViewsFor } from "../services/session-endurance"
import { assertAssignableAthletes, createAssignedSessions, resolveAthleteToday, todayUtc } from "../services/session-assign"
import { assertFeature, hasFeature } from "../lib/features"
import { protectedProcedure, router } from "../trpc"
import { assertAthleteInTeam, assertCoach, assertMember } from "./teams"



/**
 * Filas de un atleta en el rango (misma ventana de fechas que `teamRange`) para `athleteRange` y `athleteTimeline`.
 * Sin `endurance` solo salen las de fuerza; sin `evaluation`, solo entrenamientos. La duración sale del estimate con las
 * zonas vigentes (una consulta para todo el lote) solo en resistencia.
 */
async function loadAthleteRangeRows(u: Parameters<typeof hasFeature>[0], teamId: string, athleteId: string, from: string, to: string): Promise<AthleteRangeRow[]> {
  const createdDay = sql`(${trainingSession.startedAt} at time zone 'UTC')::date`
  const endurance = hasFeature(u, "endurance")
  const conditions: SQL[] = [
    eq(athleteSession.athleteId, athleteId),
    eq(trainingSession.teamId, teamId),
    sql`(
      (${trainingSession.scheduledDate} between ${from}::date and ${to}::date)
      or (${trainingSession.scheduledDate} is null and (
        (${athleteSession.status} in ('scheduled', 'active') and ${trainingSession.status} <> 'cancelled')
        or ${createdDay} between ${from}::date and ${to}::date
      ))
    )`,
  ]
  if (!endurance) conditions.push(eq(trainingSession.discipline, "strength"))
  if (!hasFeature(u, "evaluation")) conditions.push(sql`${routine.category} is distinct from 'evaluation'`)
  const rows = await db
    .select({
      sessionId: trainingSession.id,
      athleteId: athleteSession.athleteId,
      teamId: trainingSession.teamId,
      routineId: trainingSession.routineId,
      routineName: routine.name,
      category: routine.category,
      kind: trainingSession.kind,
      discipline: trainingSession.discipline,
      content: endurance ? trainingSession.content : sql<null>`null`,
      scheduledDate: trainingSession.scheduledDate,
      scheduledTime: trainingSession.scheduledTime,
      startedAt: trainingSession.startedAt,
      position: trainingSession.position,
      sessionStatus: trainingSession.status,
      athleteStatus: athleteSession.status,
      athleteStartedAt: athleteSession.startedAt,
      rpe: athleteSession.rpe,
      hasComment: sql<boolean>`(${athleteSession.comment} is not null and ${athleteSession.comment} <> '')`,
    })
    .from(athleteSession)
    .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
    .leftJoin(routine, eq(trainingSession.routineId, routine.id))
    .where(and(...conditions))
  const views = await enduranceViewsFor(rows, () => athleteId)
  return rows.map(({ content: _c, teamId: _t, ...r }, i) => ({ ...r, scheduledTime: toHHMM(r.scheduledTime), durationSeconds: views[i]?.estimate.durationSeconds ?? null }))
}

async function getRoutineCategory(routineId: string | null): Promise<"evaluation" | "training" | null> {
  if (!routineId) return null
  const [r] = await db.select({ category: routine.category }).from(routine).where(eq(routine.id, routineId)).limit(1)
  return r?.category ?? null
}

type FeatureUser = { id: string; email: string }

// Límites de sessions.createMany (y de la herramienta MCP assign_routine)
export const MAX_ASSIGN_ATHLETES = 50
export const MAX_ASSIGN_DATES = 60

// Límites de sessions.createSequence
export const MAX_SEQUENCE_STEPS = 10
export const MAX_SEQUENCE_SESSIONS = 120

// "Hoy" del atleta: el cliente puede mandar su fecha local (ver resolveAthleteToday)
const localDateInput = z.string().date().optional()
// Cierre de sesión (P3c): RPE 1–10 entero; comentario con trim, ≤ 500 y vacío = null
const rpeInput = z.number().int().min(1).max(10)
export const COMMENT_MAX = 500
// Sin NUL ni otros caracteres de control (Postgres rechaza el NUL); se conservan \n, \r y \t
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/
const commentInput = z.string().trim().max(COMMENT_MAX)
  .refine((c) => !CONTROL_CHARS.test(c), "El comentario tiene caracteres no permitidos")
  .transform((c) => (c === "" ? null : c))
const positionInput = z.number().int().min(0).max(99)
// Lugar en la lista del día (sessions.dayPlan): 0 = al inicio, n = al final
const insertIndexInput = z.number().int().min(0).max(99)

type PendingCheck = {
  sessionId: string
  scheduledDate: string | null
  position: number
  category: "evaluation" | "training" | null
  sessionStatus: "scheduled" | "active" | "completed" | "cancelled"
  athleteStatus: "scheduled" | "active" | "completed" | "cancelled"
}

// Entrenamiento: pendiente = el atleta aún no la inicia. Evaluación: pendiente = el coach aún no la activa.
function lockCandidate(r: PendingCheck): LockCandidate {
  const isTraining = r.category !== "evaluation"
  const pending = r.sessionStatus !== "cancelled" && r.athleteStatus !== "cancelled" && r.athleteStatus !== "completed" &&
    (isTraining ? r.athleteStatus === "scheduled" : r.sessionStatus === "scheduled")
  return { sessionId: r.sessionId, scheduledDate: r.scheduledDate, position: r.position, isTraining, pending }
}

// locked / lockReason de cada fila del atleta (no pendientes: locked false)
async function lockFields(athleteId: string, rows: PendingCheck[], today: string, canSeeEndurance: boolean) {
  const locks = await computeSessionLocks(athleteId, rows.map(lockCandidate), today, db, canSeeEndurance)
  return (sessionId: string): { locked: boolean; lockReason: SessionLockReason | null } => {
    const lockReason = locks.get(sessionId) ?? null
    return { locked: lockReason !== null, lockReason }
  }
}

// Rutina a asignar: debe existir, ser del equipo y no estar archivada
async function loadAssignableRoutine(routineId: string, teamId: string, user: FeatureUser) {
  const [r] = await db.select().from(routine).where(eq(routine.id, routineId)).limit(1)
  // Una rutina de otro equipo se trata como inexistente (no revela que existe)
  if (!r || r.teamId !== teamId) throw new TRPCError({ code: "NOT_FOUND" })
  if (r.archivedAt) throw new TRPCError({ code: "BAD_REQUEST", message: "La rutina está archivada; restáurala para poder asignarla" })
  // Las rutinas de resistencia solo se asignan con el flag `endurance`
  if (r.discipline !== "strength") assertFeature(user, "endurance")
  return r
}

// Las sesiones de evaluación solo son accesibles con el flag `evaluation`; las de resistencia
// (discipline ≠ strength) con el flag `endurance` (D27: sin flag, el atleta no las ve)
async function assertSessionFeature(user: FeatureUser, session: { routineId: string | null; discipline: Discipline }) {
  const category = await getRoutineCategory(session.routineId)
  if (category === "evaluation") assertFeature(user, "evaluation")
  if (session.discipline !== "strength") assertFeature(user, "endurance")
  return category
}

async function loadSetForCoach(setId: string, user: FeatureUser) {
  const [row] = await db
    .select({
      set: setRecord,
      teamId: trainingSession.teamId,
      routineId: trainingSession.routineId,
      discipline: trainingSession.discipline,
      sessionStatus: trainingSession.status,
    })
    .from(setRecord)
    .innerJoin(athleteSession, eq(setRecord.athleteSessionId, athleteSession.id))
    .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
    .where(eq(setRecord.id, setId))
    .limit(1)
  if (!row) throw new TRPCError({ code: "NOT_FOUND" })
  await assertCoach(user.id, row.teamId)
  await assertSessionFeature(user, row)
  if (await getRoutineCategory(row.routineId) === "training") throw new TRPCError({ code: "BAD_REQUEST", message: "No permitido en sesiones de entrenamiento" })
  return row
}

// Atletas asignados a cada sesión y su avance, para el seguimiento del entrenador.
// Los atletas no ven a los demás: sin rol de coach se devuelve la lista vacía.
async function withAssignedAthletes<T extends { id: string }>(isCoach: boolean, rows: T[]) {
  const byId = new Map<string, { userId: string; name: string | null; status: "scheduled" | "active" | "completed"; rpe: number | null; comment: string | null; completedAt: Date | null }[]>()
  if (isCoach && rows.length > 0) {
    const assigned = await db
      .select({ sessionId: athleteSession.sessionId, userId: athleteSession.athleteId, name: user.name, status: athleteSession.status, rpe: athleteSession.rpe, comment: athleteSession.comment, completedAt: athleteSession.completedAt })
      .from(athleteSession)
      .innerJoin(user, eq(athleteSession.athleteId, user.id))
      .where(and(inArray(athleteSession.sessionId, rows.map((r) => r.id)), sql`${athleteSession.status} <> 'cancelled'`))
      .orderBy(asc(user.name))
    for (const a of assigned) {
      if (a.status === "cancelled") continue
      const list = byId.get(a.sessionId) ?? []
      list.push({ userId: a.userId, name: a.name, status: a.status, rpe: a.rpe, comment: a.comment, completedAt: a.completedAt })
      byId.set(a.sessionId, list)
    }
  }
  return rows.map((r) => ({ ...r, athletes: byId.get(r.id) ?? [] }))
}

// Único atleta (no cancelado) de una sesión; con varios o ninguno, null (P3b: sin zonas, estimación `estimated`)
function soleAthleteId(athletes: { userId: string; status: string }[]): string | null {
  const active = athletes.filter((a) => a.status !== "cancelled")
  return active.length === 1 ? active[0]!.userId : null
}

const sessionFilters = {
  teamId:    z.string().uuid(),
  category:  z.enum(["evaluation", "training"]).optional(),
  athleteId: z.string().optional(),
  from:      z.string().date().optional(),
  to:        z.string().date().optional(),
  status:    z.array(z.enum(["scheduled", "active", "completed", "cancelled"])).min(1).optional(),
  discipline: z.enum(["strength", "swim", "bike", "run"]).optional(),
  planAssignmentId: z.string().uuid().optional(),
}
const listInput = z.object({ ...sessionFilters, limit: z.number().int().min(1).max(500).optional() })
// `order: "desc"`: de la más reciente a la más antigua (Historial del coach); por defecto, ascendente
const pageInput = z.object({ ...sessionFilters, cursor: z.string().max(100).optional(), limit: z.number().int().min(1).max(100).default(50), order: z.enum(["asc", "desc"]).default("asc") })

export const encodeSessionCursor = (date: string, id: string): string => Buffer.from(`${date}|${id}`).toString("base64url")
export function decodeSessionCursor(cursor: string): { date: string; id: string } {
  const [date, id] = Buffer.from(cursor, "base64url").toString().split("|")
  if (!date || !id || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[0-9a-f-]{36}$/i.test(id)) throw new TRPCError({ code: "BAD_REQUEST", message: "Cursor inválido" })
  return { date, id }
}
const sessionDay = (r: { scheduledDate: string | null; startedAt: Date }): string => r.scheduledDate ?? r.startedAt.toISOString().slice(0, 10)

type ListCtx = { session: { user: Parameters<typeof hasFeature>[0] & { id: string } } }

async function listSessions(ctx: ListCtx, input: z.infer<typeof listInput> & { discipline?: "strength" | "swim" | "bike" | "run" }, paging?: { cursor?: string; limit: number; order?: "asc" | "desc" }) {
  const member = await assertMember(ctx.session.user.id, input.teamId)
  const conditions: SQL[] = [eq(trainingSession.teamId, input.teamId)]
  // Sin el flag las sesiones de evaluación quedan ocultas (no se borran)
  if (!hasFeature(ctx.session.user, "evaluation")) {
    if (input.category === "evaluation") return { items: [], nextCursor: null }
    conditions.push(eq(routine.category, "training"))
  }
  // Sin el flag `endurance` las sesiones de resistencia quedan ocultas (D27)
  if (!hasFeature(ctx.session.user, "endurance")) conditions.push(eq(trainingSession.discipline, "strength"))
  if (input.category) conditions.push(eq(routine.category, input.category))
  if (input.discipline) conditions.push(eq(trainingSession.discipline, input.discipline))
  const sessionDate = sql`coalesce(${trainingSession.scheduledDate}, (${trainingSession.startedAt} at time zone 'UTC')::date)`
  if (input.from) conditions.push(sql`${sessionDate} >= ${input.from}::date`)
  if (input.to) conditions.push(sql`${sessionDate} <= ${input.to}::date`)
  if (input.status) conditions.push(inArray(trainingSession.status, input.status))
  if (input.planAssignmentId) conditions.push(eq(trainingSession.planAssignmentId, input.planAssignmentId))
  // Paginación por cursor (fecha de la sesión, id): orden estable y sin saltos aunque haya sesiones del mismo día
  const cursor = paging?.cursor ? decodeSessionCursor(paging.cursor) : null
  const newestFirst = paging?.order === "desc"
  if (cursor) conditions.push(newestFirst
    ? sql`(${sessionDate}, ${trainingSession.id}) < (${cursor.date}::date, ${cursor.id}::uuid)`
    : sql`(${sessionDate}, ${trainingSession.id}) > (${cursor.date}::date, ${cursor.id}::uuid)`)

  const columns = {
    id: trainingSession.id,
    status: trainingSession.status,
    startedAt: trainingSession.startedAt,
    scheduledDate: trainingSession.scheduledDate,
    kind: trainingSession.kind,
    position: trainingSession.position,
    scheduledTime: trainingSession.scheduledTime,
    routineId: trainingSession.routineId,
    routineName: routine.name,
    planAssignmentId: trainingSession.planAssignmentId,
    discipline: trainingSession.discipline,
    content: trainingSession.content,
  }

  // Filtrar por atleta: la sesión solo aparece si ese atleta está asignado a ella
  const base = db.select(columns).from(trainingSession).innerJoin(routine, eq(trainingSession.routineId, routine.id))
  if (input.athleteId) conditions.push(eq(athleteSession.athleteId, input.athleteId))
  const filtered = (input.athleteId ? base.innerJoin(athleteSession, eq(athleteSession.sessionId, trainingSession.id)) : base)
    .where(and(...conditions))
  // Las de un mismo createMany comparten startedAt: desempata la fecha programada
  const ordered = paging
    ? (newestFirst ? filtered.orderBy(desc(sessionDate), desc(trainingSession.id)) : filtered.orderBy(asc(sessionDate), asc(trainingSession.id)))
    : filtered.orderBy(desc(trainingSession.startedAt), sql`${trainingSession.scheduledDate} desc nulls first`)
  const rows = await (paging ? ordered.limit(paging.limit + 1) : input.limit ? ordered.limit(input.limit) : ordered)
  const hasMore = paging ? rows.length > paging.limit : false
  if (hasMore) rows.pop()
  const isCoach = member.role === "coach"
  // Quien no es coach solo puede pedir sus propias zonas (igual que `get`)
  if (!isCoach && input.athleteId !== undefined && input.athleteId !== ctx.session.user.id) throw new TRPCError({ code: "FORBIDDEN" })
  const withAthletes = await withAssignedAthletes(isCoach, rows)
  // Resistencia (P3b): estimate/lines con las zonas de un atleta. Con el filtro `athleteId`, las de ese atleta;
  // sin él, el coach usa las del único atleta asignado (con varios, sin zonas: estimación marcada `estimated`);
  // quien no es coach, las suyas. Una consulta de zonas por todo el lote. Fuerza: null.
  const views = await enduranceViewsFor(
    withAthletes.map((r) => ({ ...r, teamId: input.teamId })),
    (r) => input.athleteId ?? (isCoach ? soleAthleteId(r.athletes) : ctx.session.user.id),
  )
  // Quien no es coach recibe su propio cierre (RPE, comentario, hora) en `mine`: una consulta por los ids listados
  // y solo sus filas; el coach lo ve por atleta en `athletes`
  const mineById = new Map<string, { rpe: number | null; comment: string | null; completedAt: Date | null }>()
  if (!isCoach && rows.length > 0) {
    const own = await db
      .select({ sessionId: athleteSession.sessionId, rpe: athleteSession.rpe, comment: athleteSession.comment, completedAt: athleteSession.completedAt })
      .from(athleteSession)
      .where(and(eq(athleteSession.athleteId, ctx.session.user.id), inArray(athleteSession.sessionId, rows.map((r) => r.id))))
    for (const o of own) mineById.set(o.sessionId, { rpe: o.rpe, comment: o.comment, completedAt: o.completedAt })
  }
  const items = (await withZoneProfiles(withAthletes)).map((r, i) => ({
    ...r,
    scheduledTime: toHHMM(r.scheduledTime),
    estimate: views[i]?.estimate ?? null,
    lines: views[i]?.lines ?? null,
    mine: isCoach ? null : mineById.get(r.id) ?? null,
  }))
  const last = rows[rows.length - 1]
  return { items, nextCursor: hasMore && last ? encodeSessionCursor(sessionDay(last), last.id) : null }
}

export const sessionsRouter = router({
  myList: protectedProcedure
    .input(z.object({ teamId: z.string().uuid(), localDate: localDateInput }))
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId)
      const athleteId = ctx.session.user.id
      const rows = await db
        .select({
          id: trainingSession.id,
          status: trainingSession.status,
          startedAt: trainingSession.startedAt,
          scheduledDate: trainingSession.scheduledDate,
          kind: trainingSession.kind,
          position: trainingSession.position,
          scheduledTime: trainingSession.scheduledTime,
          routineName: routine.name,
          routineId: trainingSession.routineId,
          routineCategory: routine.category,
          discipline: trainingSession.discipline,
          athleteSessionStatus: athleteSession.status,
          // Lo que el atleta registró al cerrar (P3c)
          rpe: athleteSession.rpe,
          comment: athleteSession.comment,
          completedAt: athleteSession.completedAt,
          content: trainingSession.content,
        })
        .from(athleteSession)
        .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
        .leftJoin(routine, eq(trainingSession.routineId, routine.id))
        .where(and(eq(trainingSession.teamId, input.teamId), eq(athleteSession.athleteId, athleteId)))
        .orderBy(desc(trainingSession.startedAt))

      // Sin el flag las sesiones de evaluación quedan ocultas (no se borran)
      // y, sin el flag `endurance`, las de resistencia (D27)
      const canSeeEvaluation = hasFeature(ctx.session.user, "evaluation")
      const canSeeEndurance = hasFeature(ctx.session.user, "endurance")
      const visible = rows.filter((r) => (canSeeEvaluation || r.routineCategory !== "evaluation") && (canSeeEndurance || r.discipline === "strength"))
      const lockOf = await lockFields(athleteId, visible.map((r) => ({
        sessionId: r.id, scheduledDate: r.scheduledDate, position: r.position, category: r.routineCategory,
        sessionStatus: r.status, athleteStatus: r.athleteSessionStatus,
      })), resolveAthleteToday(input.localDate), canSeeEndurance)
      // Resistencia: estimate/lines con las zonas del propio atleta (una consulta); fuerza: null (P3b)
      const views = await enduranceViewsFor(visible.map((r) => ({ ...r, teamId: input.teamId })), () => athleteId)
      return (await withZoneProfiles(visible)).map((row, i) => ({
        ...row,
        estimate: views[i]?.estimate ?? null,
        lines: views[i]?.lines ?? null,
        scheduledTime: toHHMM(row.scheduledTime),
        ...lockOf(row.id),
        // Si la sesión entera fue cancelada por el coach, tiene precedencia sobre el estado individual
        status: row.status === "cancelled" ? "cancelled" as const : row.athleteSessionStatus,
      }))
    }),

  // Pendientes del atleta en todos sus equipos (app móvil): las activas y las
  // de entrenamiento programadas, con el mismo criterio que "Mis rutinas" en web.
  myPending: protectedProcedure.input(z.object({ localDate: localDateInput }).optional()).query(async ({ ctx, input }) => {
    const athleteId = ctx.session.user.id
    const canSeeEvaluation = hasFeature(ctx.session.user, "evaluation")
    const canSeeEndurance = hasFeature(ctx.session.user, "endurance")
    const rows = await db
      .select({
        id: trainingSession.id,
        teamId: trainingSession.teamId,
        teamName: team.name,
        discipline: trainingSession.discipline,
        sessionStatus: trainingSession.status,
        status: athleteSession.status,
        startedAt: trainingSession.startedAt,
        scheduledDate: trainingSession.scheduledDate,
        kind: trainingSession.kind,
        position: trainingSession.position,
        scheduledTime: trainingSession.scheduledTime,
        routineName: routine.name,
        routineCategory: routine.category,
        content: trainingSession.content,
      })
      .from(athleteSession)
      .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
      .innerJoin(team, eq(trainingSession.teamId, team.id))
      .innerJoin(teamMember, and(eq(teamMember.teamId, trainingSession.teamId), eq(teamMember.userId, athleteId)))
      .leftJoin(routine, eq(trainingSession.routineId, routine.id))
      .where(and(
        eq(athleteSession.athleteId, athleteId),
        inArray(athleteSession.status, ["active", "scheduled"]),
      ))
      // Sin fecha primero, como en web
      .orderBy(sql`${trainingSession.scheduledDate} asc nulls first`, desc(trainingSession.startedAt))

    const visible = rows
      .filter((r) => r.sessionStatus !== "cancelled")
      .filter((r) => r.status === "active" || r.routineCategory === "training")
      .filter((r) => canSeeEvaluation || r.routineCategory !== "evaluation")
      .filter((r) => canSeeEndurance || r.discipline === "strength")
    const lockOf = await lockFields(athleteId, visible.map((r) => ({
      sessionId: r.id, scheduledDate: r.scheduledDate, position: r.position, category: r.routineCategory,
      sessionStatus: r.sessionStatus, athleteStatus: r.status,
    })), resolveAthleteToday(input?.localDate), canSeeEndurance)
    // Resistencia: estimate/lines con las zonas del propio atleta (una consulta); fuerza: null. Sin devolver el content (P3b)
    const views = await enduranceViewsFor(visible, () => athleteId)
    return visible.map(({ sessionStatus: _sessionStatus, content: _content, ...r }, i) => ({
      ...r,
      estimate: views[i]?.estimate ?? null,
      lines: views[i]?.lines ?? null,
      scheduledTime: toHHMM(r.scheduledTime),
      ...lockOf(r.id),
    }))
  }),

  // Fechas de las sesiones que el atleta completó en el último año, para el
  // tracker de momentum de la app móvil. Semanas y racha se calculan en el
  // cliente para respetar la zona horaria del dispositivo.
  myMomentum: protectedProcedure.query(async ({ ctx }) => {
    const since = new Date(Date.now() - 365 * 86_400_000)
    const rows = await db
      .select({ completedAt: athleteSession.completedAt })
      .from(athleteSession)
      .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
      .where(and(
        eq(athleteSession.athleteId, ctx.session.user.id),
        eq(athleteSession.status, "completed"),
        // Sin el flag `endurance` no cuentan las sesiones de resistencia (D28)
        hasFeature(ctx.session.user, "endurance") ? undefined : eq(trainingSession.discipline, "strength"),
        gte(athleteSession.completedAt, since),
      ))
      .orderBy(desc(athleteSession.completedAt))
    return rows.flatMap((r) => (r.completedAt ? [r.completedAt.toISOString()] : []))
  }),

  // Calendario del atleta en todos sus equipos (como myPending) para un rango de fechas (máx. 62 días):
  // entrenamientos y evaluaciones, incluidos los completados y los saltados. Orden: fecha, position, hora sugerida.
  // Día de una sesión sin scheduledDate ("Ahora"): hoy mientras siga pendiente; ya terminada o cancelada,
  // el día en que se creó (ver `calendarDate`). Las que el coach canceló no salen (las que el atleta saltó sí); las evaluaciones, solo con el flag.
  myCalendar: protectedProcedure
    .input(z.object({ from: z.string().date(), to: z.string().date(), localDate: localDateInput }))
    .query(async ({ ctx, input }): Promise<MyCalendarItem[]> => {
      const span = (Date.parse(`${input.to}T00:00:00Z`) - Date.parse(`${input.from}T00:00:00Z`)) / 86_400_000
      if (span < 0) throw new TRPCError({ code: "BAD_REQUEST", message: "La fecha inicial debe ser anterior o igual a la final" })
      if (span > MAX_CALENDAR_DAYS) throw new TRPCError({ code: "BAD_REQUEST", message: `El rango máximo es de ${MAX_CALENDAR_DAYS} días` })

      const athleteId = ctx.session.user.id
      const today = resolveAthleteToday(input.localDate)
      const canSeeEvaluation = hasFeature(ctx.session.user, "evaluation")
      const canSeeEndurance = hasFeature(ctx.session.user, "endurance")
      const createdDay = sql`(${trainingSession.startedAt} at time zone 'UTC')::date`
      const rows = await db
        .select({
          sessionId: trainingSession.id,
          teamId: trainingSession.teamId,
          teamName: team.name,
          sessionStatus: trainingSession.status,
          athleteStatus: athleteSession.status,
          completedAt: athleteSession.completedAt,
          rpe: athleteSession.rpe,
          startedAt: trainingSession.startedAt,
          scheduledDate: trainingSession.scheduledDate,
          kind: trainingSession.kind,
          position: trainingSession.position,
          scheduledTime: trainingSession.scheduledTime,
          routineName: routine.name,
          category: routine.category,
          discipline: trainingSession.discipline,
          content: trainingSession.content,
        })
        .from(athleteSession)
        .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
        .innerJoin(team, eq(trainingSession.teamId, team.id))
        .innerJoin(teamMember, and(eq(teamMember.teamId, trainingSession.teamId), eq(teamMember.userId, athleteId)))
        .leftJoin(routine, eq(trainingSession.routineId, routine.id))
        .where(and(
          eq(athleteSession.athleteId, athleteId),
          // Las que canceló el coach no salen; las que el propio atleta saltó sí (estado "cancelled")
          sql`(${trainingSession.status} <> 'cancelled' or ${athleteSession.status} = 'cancelled')`,
          sql`(
            (${trainingSession.scheduledDate} between ${input.from}::date and ${input.to}::date)
            or (${trainingSession.scheduledDate} is null and (
              ${athleteSession.status} in ('scheduled', 'active')
              or ${createdDay} between ${input.from}::date and ${input.to}::date
            ))
          )`,
        ))

      const visible = rows
        .filter((r) => canSeeEvaluation || r.category !== "evaluation")
        .filter((r) => canSeeEndurance || r.discipline === "strength")
        .map((r) => ({ ...r, day: calendarDate({ scheduledDate: r.scheduledDate, startedAt: r.startedAt, athleteStatus: r.athleteStatus, today }) }))
        .filter((r) => r.day >= input.from && r.day <= input.to)

      const lockOf = await lockFields(athleteId, visible.map((r) => ({
        sessionId: r.sessionId, scheduledDate: r.scheduledDate, position: r.position, category: r.category,
        sessionStatus: r.sessionStatus, athleteStatus: r.athleteStatus,
      })), today, canSeeEndurance)

      // Resistencia: estimate con las zonas del propio atleta (una consulta por todo el rango); fuerza: null (P3b)
      const views = await enduranceViewsFor(visible, () => athleteId)
      const viewOf = new Map(visible.map((r, i) => [r.sessionId, views[i] ?? null]))

      return visible
        .map((r): MyCalendarItem => ({
          sessionId: r.sessionId,
          teamId: r.teamId,
          teamName: r.teamName,
          routineName: r.routineName,
          category: r.category,
          kind: r.kind,
          position: r.position,
          scheduledDate: r.day,
          scheduledTime: toHHMM(r.scheduledTime),
          // Una evaluación futura ya nace "active" para el atleta; mientras el coach no la active, está programada
          status: r.category === "evaluation" && r.sessionStatus === "scheduled" && r.athleteStatus === "active" ? "scheduled" : r.athleteStatus,
          completedAt: r.completedAt ? r.completedAt.toISOString() : null,
          rpe: r.rpe,
          exerciseCount: flattenContent(r.content).length,
          discipline: r.discipline,
          estimate: viewOf.get(r.sessionId)?.estimate ?? null,
          ...lockOf(r.sessionId),
        }))
        .sort(compareCalendarItems)
    }),

  myProgress: protectedProcedure
    .input(z.object({ sessionId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const athleteId = ctx.session.user.id
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertMember(athleteId, session.teamId)
      await assertSessionFeature(ctx.session.user, session)

      const [as] = await db
        .select()
        .from(athleteSession)
        .where(and(eq(athleteSession.sessionId, input.sessionId), eq(athleteSession.athleteId, athleteId)))
        .limit(1)
      if (!as) throw new TRPCError({ code: "FORBIDDEN" })

      const [r] = session.routineId
        ? await db.select({ name: routine.name }).from(routine).where(eq(routine.id, session.routineId)).limit(1)
        : [null]

      // Resistencia (v2): no hay ejercicios ni series que ejecutar; mismo shape que una sesión sin ejercicios (D5/D33)
      // Incluye discipline/lines/estimate (zonas vigentes del atleta en la fecha de la sesión); fuerza: null
      // Estado efectivo: si el coach canceló la sesión entera, tiene precedencia sobre el del atleta
      const effectiveStatus = session.status === "cancelled" ? "cancelled" as const : as.status
      // Discriminante estricto de la unión: fuerza = "strength" literal; resistencia = swim|bike|run
      const content: unknown = session.content
      const enduranceDiscipline = isEnduranceContent(content)
        ? content.discipline
        : session.discipline !== "strength" ? session.discipline : null
      if (enduranceDiscipline) {
        const [view] = await enduranceViewsFor([session], () => athleteId)
        return {
          id: session.id, status: effectiveStatus, startedAt: session.startedAt,
          routineName: r?.name ?? null, discipline: enduranceDiscipline, lines: view?.lines ?? null, estimate: view?.estimate ?? null,
          exercises: [] as never[],
        }
      }

      const exercises = await db
        .select({
          id: sessionExercise.id,
          exerciseId: sessionExercise.exerciseId,
          exerciseName: exercise.name,
          description: exercise.description,
          youtubeVideoId: exercise.youtubeVideoId,
          youtubeTitle: exercise.youtubeTitle,
          videoOrientation: exercise.videoOrientation,
          order: sessionExercise.order,
        })
        .from(sessionExercise)
        .innerJoin(exercise, eq(sessionExercise.exerciseId, exercise.id))
        .where(eq(sessionExercise.sessionId, input.sessionId))
        .orderBy(asc(sessionExercise.order))

      if (exercises.length === 0) {
        return { id: session.id, status: effectiveStatus, startedAt: session.startedAt, routineName: r?.name ?? null, discipline: "strength" as const, lines: null, estimate: null, exercises: [] as never[] }
      }

      // Metadata desde el snapshot JSON (tempo, descanso, notas, circuito) por posición
      const flat = flattenContent(session.content)
      const metaFor = (order: number, exerciseId: string) => {
        const m = flat[order]
        return m && m.exerciseId === exerciseId ? m : null
      }

      const exerciseIds = exercises.map((e) => e.id)
      const [targets, mySets] = await Promise.all([
        db.select().from(sessionSetTarget)
          .where(inArray(sessionSetTarget.sessionExerciseId, exerciseIds))
          .orderBy(asc(sessionSetTarget.setNumber)),
        db.select().from(setRecord)
          .where(eq(setRecord.athleteSessionId, as.id))
          .orderBy(asc(setRecord.setNumber)),
      ])

      return {
        id: session.id,
        status: effectiveStatus,
        startedAt: session.startedAt,
        routineName: r?.name ?? null,
        discipline: "strength" as const,
        lines: null,
        estimate: null,
        exercises: exercises.map((ex) => {
          const meta = metaFor(ex.order, ex.exerciseId)
          return {
            ...ex,
            tempo: meta?.tempo ?? null,
            restSeconds: meta?.restSeconds ?? null,
            notes: meta?.notes ?? null,
            perSide: meta?.perSide === true,
            blockId: meta?.blockId ?? null,
            blockName: meta?.blockName ?? null,
            rounds: meta?.rounds ?? 1,
            roundNumber: meta?.roundNumber ?? null,
            targets: targets.filter((t) => t.sessionExerciseId === ex.id),
            sets: mySets.filter((s) => s.sessionExerciseId === ex.id),
          }
        }),
      }
    }),

  // Filtros opcionales (los usa la herramienta MCP list_assignments; la web solo manda category/athleteId):
  // `from`/`to` sobre la fecha de la sesión (programada o, sin fecha, el día en que se creó, en UTC),
  // `status` de la sesión, `planAssignmentId` y `limit` (sin límite por defecto).
  list: protectedProcedure
    .input(listInput)
    .query(async ({ ctx, input }) => (await listSessions(ctx, input)).items),

  // Misma lista con filtros en el servidor (estado, atleta, disciplina, fechas) y paginación por cursor: `limit`
  // (50 por defecto, 100 máx.) y `cursor` opaco del `nextCursor` anterior. Orden: fecha de la sesión e id, ascendente (o descendente con `order: "desc"`).
  page: protectedProcedure
    .input(pageInput)
    .query(({ ctx, input }) => listSessions(ctx, input, { cursor: input.cursor, limit: input.limit, order: input.order })),

  // Lista ordenada (position asc) de entrenamientos no cancelados de ese día que involucran a alguno de esos
  // atletas. Con ella el coach elige en qué parte del día va una rutina nueva (insertIndex en create/createMany).
  dayPlan: protectedProcedure
    .input(z.object({
      teamId: z.string().uuid(),
      athleteIds: z.array(z.string()).max(MAX_ASSIGN_ATHLETES),
      date: z.string().date(),
    }))
    .query(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const plan = await loadDayPlan(db, { teamId: input.teamId, athleteIds: [...new Set(input.athleteIds)], date: input.date, today: todayUtc(), includeEndurance: hasFeature(ctx.session.user, "endurance") })
      return plan.map(({ scheduledDate: _d, discipline: _disc, ...e }) => e)
    }),

  create: protectedProcedure
    .input(z.object({
      routineId: z.string().uuid(),
      teamId: z.string().uuid(),
      athleteIds: z.array(z.string()).min(1),
      scheduledDate: z.string().date().optional(),
      // Fecha local del coach: es el día en que queda planeada una asignación "Ahora" (ver resolveAthleteToday)
      localDate: localDateInput,
      // Solo entrenamientos: por defecto el tipo de la rutina y, sin insertIndex ni position, al final del día
      kind: routineKindSchema.optional(),
      position: positionInput.optional(),
      insertIndex: insertIndexInput.optional(),
      scheduledTime: scheduledTimeSchema.optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      await assertAssignableAthletes(db, input.teamId, input.athleteIds)

      const r = await loadAssignableRoutine(input.routineId, input.teamId, ctx.session.user)
      if (r.category === "evaluation") assertFeature(ctx.session.user, "evaluation")
      if (input.scheduledDate != null) assertFeature(ctx.session.user, "scheduled_sessions")

      const today = resolveAthleteToday(input.localDate)
      const created = await db.transaction((tx) =>
        createAssignedSessions(tx, {
          routine: r,
          teamId: input.teamId,
          athleteIds: [...new Set(input.athleteIds)],
          dates: [input.scheduledDate ?? null],
          startedBy: ctx.session.user.id,
          today,
          kind: input.kind,
          position: input.position,
          insertIndex: input.insertIndex,
          hideEndurance: !hasFeature(ctx.session.user, "endurance"),
          scheduledTime: input.scheduledTime,
        }),
      )
      void notifyWorkoutAssigned({
        coachId: ctx.session.user.id, athleteIds: input.athleteIds, routineId: r.id,
        sessionIds: created.map((s) => s.id), dates: [input.scheduledDate ?? null], today,
      })
      // Una sesión por atleta: se devuelve la primera (compatibilidad); las demás salen en `sessions.list`
      return toSessionOutput(created[0]!)
    }),

  // Varias fechas a la vez (una sesión por fecha, todas con los mismos atletas), en una
  // sola transacción. A diferencia de `create`, solo las fechas futuras exigen el flag
  // `scheduled_sessions` (hoy o antes queda activa, igual que "Ahora").
  createMany: protectedProcedure
    .input(z.object({
      routineId: z.string().uuid(),
      teamId: z.string().uuid(),
      athleteIds: z.array(z.string()).min(1).max(MAX_ASSIGN_ATHLETES),
      dates: z.array(z.string().date()).min(1).max(MAX_ASSIGN_DATES)
        .refine((d) => new Set(d).size === d.length, "Las fechas no se pueden repetir"),
      localDate: localDateInput,
      kind: routineKindSchema.optional(),
      position: positionInput.optional(),
      insertIndex: insertIndexInput.optional(),
      scheduledTime: scheduledTimeSchema.optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const athleteIds = [...new Set(input.athleteIds)]
      await assertAssignableAthletes(db, input.teamId, athleteIds)

      const r = await loadAssignableRoutine(input.routineId, input.teamId, ctx.session.user)
      if (r.category === "evaluation") assertFeature(ctx.session.user, "evaluation")
      const today = resolveAthleteToday(input.localDate)
      if (input.dates.some((d) => d > today)) assertFeature(ctx.session.user, "scheduled_sessions")

      const dates = [...input.dates].sort()
      const sessions = await db.transaction((tx) =>
        createAssignedSessions(tx, {
          routine: r, teamId: input.teamId, athleteIds, dates, startedBy: ctx.session.user.id, today,
          kind: input.kind, position: input.position, insertIndex: input.insertIndex, scheduledTime: input.scheduledTime,
          hideEndurance: !hasFeature(ctx.session.user, "endurance"),
        }),
      )
      void notifyWorkoutAssigned({
        coachId: ctx.session.user.id, athleteIds, routineId: r.id, sessionIds: sessions.map((s) => s.id), dates, today,
      })
      return sessions.map(toSessionOutput)
    }),

  // Secuencia de entrenamientos por día (p. ej. calentamiento → principal → recuperación): por cada fecha crea
  // una sesión por paso, con position = índice del paso, todo en una transacción. Solo rutinas de entrenamiento.
  // Mismas reglas de permisos y de flag que createMany. Un solo aviso push por asignación (no uno por paso).
  createSequence: protectedProcedure
    .input(z.object({
      teamId: z.string().uuid(),
      athleteIds: z.array(z.string()).min(1).max(MAX_ASSIGN_ATHLETES),
      dates: z.array(z.string().date()).min(1).max(MAX_ASSIGN_DATES)
        .refine((d) => new Set(d).size === d.length, "Las fechas no se pueden repetir"),
      steps: z.array(z.object({
        routineId: z.string().uuid(),
        kind: routineKindSchema.optional(),
        scheduledTime: scheduledTimeSchema.optional(),
      })).min(1).max(MAX_SEQUENCE_STEPS),
    }).refine((i) => i.dates.length * i.steps.length <= MAX_SEQUENCE_SESSIONS, `Máximo ${MAX_SEQUENCE_SESSIONS} sesiones por secuencia (fechas × pasos)`))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const athleteIds = [...new Set(input.athleteIds)]
      await assertAssignableAthletes(db, input.teamId, athleteIds)

      const routines = new Map<string, Awaited<ReturnType<typeof loadAssignableRoutine>>>()
      for (const id of new Set(input.steps.map((st) => st.routineId))) {
        const r = await loadAssignableRoutine(id, input.teamId, ctx.session.user)
        if (r.category !== "training") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Solo los entrenamientos pueden formar una secuencia; las evaluaciones no" })
        }
        routines.set(id, r)
      }
      const today = todayUtc()
      if (input.dates.some((d) => d > today)) assertFeature(ctx.session.user, "scheduled_sessions")

      const dates = [...input.dates].sort()
      const sessions = await db.transaction(async (tx) => {
        const created: Awaited<ReturnType<typeof createAssignedSessions>> = []
        for (const date of dates) {
          for (const [index, step] of input.steps.entries()) {
            const perAthlete = await createAssignedSessions(tx, {
              routine: routines.get(step.routineId)!, teamId: input.teamId, athleteIds, dates: [date],
              startedBy: ctx.session.user.id, today, kind: step.kind, position: index, scheduledTime: step.scheduledTime,
            })
            created.push(...perAthlete)
          }
        }
        return created
      })
      void notifyWorkoutAssigned({
        coachId: ctx.session.user.id, athleteIds, routineId: input.steps[0]!.routineId,
        sessionIds: sessions.map((s) => s.id), dates, today, sequenceSteps: input.steps.length,
      })
      return sessions.map(toSessionOutput)
    }),

  // Token de versión de las sesiones del equipo en un rango (para que el calendario detecte cambios hechos desde otro
  // lado, p. ej. MCP, con un sondeo barato). No hay `updatedAt`: se hashea el estado visible de cada sesión y asignación
  // (fecha, hora, orden, estados); altas, bajas (incluso borrados duros) y cancelaciones cambian el token.
  teamVersion: protectedProcedure
    .input(z.object({ teamId: z.string().uuid(), from: z.string().date().optional(), to: z.string().date().optional() }))
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId)
      const conds: SQL[] = [eq(trainingSession.teamId, input.teamId)]
      if (input.from && input.to) conds.push(sql`(${trainingSession.scheduledDate} is null or ${trainingSession.scheduledDate} between ${input.from}::date and ${input.to}::date)`)
      const [row] = await db
        .select({
          count: sql<number>`count(distinct ${trainingSession.id})::int`,
          hash: sql<string | null>`md5(coalesce(string_agg(concat_ws('|', ${trainingSession.id}, ${trainingSession.scheduledDate}, ${trainingSession.scheduledTime}, ${trainingSession.position}, ${trainingSession.status}, ${athleteSession.id}, ${athleteSession.athleteId}, ${athleteSession.status}), ',' order by ${trainingSession.id}, ${athleteSession.id}), ''))`,
        })
        .from(trainingSession)
        .leftJoin(athleteSession, eq(athleteSession.sessionId, trainingSession.id))
        .where(and(...conds))
      return { version: `${row?.count ?? 0}:${row?.hash ?? ""}`, count: row?.count ?? 0 }
    }),

  // Calendario del equipo (coach, funciona con o sin `endurance`): atletas y sus sesiones en un rango de hasta
  // 6 semanas, en dos consultas fijas (atletas + sesiones con su conteo de asignados), sin consultas por atleta.
  // Sin el flag `endurance` solo salen las de fuerza; sin `evaluation`, solo entrenamientos. `athleteIds` acota los atletas.
  teamRange: protectedProcedure
    .input(z.object({
      teamId: z.string().uuid(),
      from: z.string().date(),
      to: z.string().date(),
      athleteIds: z.array(z.string()).max(200).optional(),
      localDate: localDateInput,
    }))
    .query(async ({ ctx, input }) => {
      const days = rangeDays(input.from, input.to)
      if (days < 1) throw new TRPCError({ code: "BAD_REQUEST", message: "La fecha inicial debe ser anterior o igual a la final" })
      if (days > MAX_TEAM_RANGE_DAYS) throw new TRPCError({ code: "BAD_REQUEST", message: `El rango máximo es de ${MAX_TEAM_RANGE_DAYS} días` })
      await assertCoach(ctx.session.user.id, input.teamId)

      const athleteFilter = input.athleteIds?.length ? inArray(user.id, input.athleteIds) : undefined
      const athletes = await db
        .select({ athleteId: user.id, name: user.name, email: user.email })
        .from(teamMember)
        .innerJoin(user, eq(teamMember.userId, user.id))
        .where(and(eq(teamMember.teamId, input.teamId), or(eq(teamMember.role, "athlete"), eq(teamMember.selfAthlete, true)), athleteFilter))
      const athleteList = athletes
        .map((a) => ({ athleteId: a.athleteId, name: a.name || a.email }))
        .sort((x, y) => x.name.localeCompare(y.name, "es"))
      if (athleteList.length === 0) return { athletes: athleteList, sessions: [] }

      const today = resolveAthleteToday(input.localDate)
      const createdDay = sql`(${trainingSession.startedAt} at time zone 'UTC')::date`
      const conditions: SQL[] = [
        inArray(athleteSession.athleteId, athleteList.map((a) => a.athleteId)),
        eq(trainingSession.teamId, input.teamId),
        // Misma ventana de fechas que insights.teamWeek (una sin fecha y pendiente cae en hoy)
        sql`(
          (${trainingSession.scheduledDate} between ${input.from}::date and ${input.to}::date)
          or (${trainingSession.scheduledDate} is null and (
            (${athleteSession.status} in ('scheduled', 'active') and ${trainingSession.status} <> 'cancelled')
            or ${createdDay} between ${input.from}::date and ${input.to}::date
          ))
        )`,
      ]
      if (!hasFeature(ctx.session.user, "endurance")) conditions.push(eq(trainingSession.discipline, "strength"))
      if (!hasFeature(ctx.session.user, "evaluation")) conditions.push(sql`${routine.category} is distinct from 'evaluation'`)
      const rows = await db
        .select({
          sessionId: trainingSession.id,
          athleteId: athleteSession.athleteId,
          routineId: trainingSession.routineId,
          routineName: routine.name,
          category: routine.category,
          kind: trainingSession.kind,
          discipline: trainingSession.discipline,
          scheduledDate: trainingSession.scheduledDate,
          scheduledTime: trainingSession.scheduledTime,
          startedAt: trainingSession.startedAt,
          position: trainingSession.position,
          sessionStatus: trainingSession.status,
          athleteStatus: athleteSession.status,
          rpe: athleteSession.rpe,
        })
        .from(athleteSession)
        .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
        .leftJoin(routine, eq(trainingSession.routineId, routine.id))
        .where(and(...conditions))
      const sessions = buildTeamRange(
        rows.map((r) => ({ ...r, scheduledTime: toHHMM(r.scheduledTime) })),
        { from: input.from, to: input.to, today },
      )
      return { athletes: athleteList, sessions }
    }),

  // Calendario "zoom" del coach, un atleta (funciona con o sin `endurance`): sesiones del rango (hasta 62 días) con
  // estado, `partial` (empezada sin terminar), RPE, `hasComment` y minutos estimados (solo resistencia con `endurance`).
  athleteRange: protectedProcedure
    .input(z.object({ teamId: z.string().uuid(), athleteId: z.string().min(1), from: z.string().date(), to: z.string().date(), localDate: localDateInput }))
    .query(async ({ ctx, input }) => {
      const days = daysBetween(input.from, input.to)
      if (days < 1) throw new TRPCError({ code: "BAD_REQUEST", message: "La fecha inicial debe ser anterior o igual a la final" })
      if (days > MAX_ATHLETE_RANGE_DAYS) throw new TRPCError({ code: "BAD_REQUEST", message: `El rango máximo es de ${MAX_ATHLETE_RANGE_DAYS} días` })
      await assertCoach(ctx.session.user.id, input.teamId)
      await assertAthleteInTeam(input.athleteId, input.teamId)
      const today = resolveAthleteToday(input.localDate)
      const rows = await loadAthleteRangeRows(ctx.session.user, input.teamId, input.athleteId, input.from, input.to)
      return { from: input.from, to: input.to, today, sessions: buildAthleteRange(rows, { from: input.from, to: input.to, today }) }
    }),

  // Línea de tiempo continua del atleta (coach): una fila por semana (lunes) entre `from` y `to` alineados a semanas
  // completas, hasta 54 semanas, aunque no haya sesiones; no depende de ninguna temporada. `seasons` trae las
  // temporadas que se traslapan (fases, competencias A/B/C y mesociclos) solo con el flag `seasons`; si no, `[]`.
  athleteTimeline: protectedProcedure
    .input(z.object({ teamId: z.string().uuid(), athleteId: z.string().min(1), from: z.string().date(), to: z.string().date(), localDate: localDateInput }))
    .query(async ({ ctx, input }) => {
      const from = mondayOf(input.from)
      const to = addDays(mondayOf(input.to), 6)
      const days = daysBetween(from, to)
      if (days < 7) throw new TRPCError({ code: "BAD_REQUEST", message: "La fecha inicial debe ser anterior o igual a la final" })
      if (days > MAX_TIMELINE_DAYS) throw new TRPCError({ code: "BAD_REQUEST", message: `El rango máximo es de ${MAX_TIMELINE_DAYS / 7} semanas` })
      await assertCoach(ctx.session.user.id, input.teamId)
      await assertAthleteInTeam(input.athleteId, input.teamId)
      const today = resolveAthleteToday(input.localDate)
      const [rows, seasons] = await Promise.all([
        loadAthleteRangeRows(ctx.session.user, input.teamId, input.athleteId, from, to),
        hasFeature(ctx.session.user, "seasons") ? listSeasonsOverlapping(input.teamId, input.athleteId, from, to) : Promise.resolve([]),
      ])
      return { from, to, today, weeks: buildTimelineWeeks(rows, { from, to, today }), seasons }
    }),

  // Mover una sesión a otra fecha (y, opcional, otra hora). Solo coach. Rechaza las completadas, canceladas, ya
  // iniciadas (entrenamiento en curso) o con algún atleta que ya la terminó. Afecta a todos los atletas de la sesión.
  // Queda al final de la lista del día destino; fechas futuras exigen `scheduled_sessions`. `scheduledTime: null` borra la hora.
  // Duplica una sesión asignada para un atleta en otra fecha: copia SU contenido (con las ediciones que tenga),
  // no el de la plantilla original. La copia es una sesión nueva de un solo atleta.
  duplicate: protectedProcedure
    .input(z.object({
      id: z.string().uuid(),
      athleteId: z.string(),
      date: z.string().date(),
      scheduledTime: scheduledTimeSchema.optional(),
      localDate: localDateInput,
    }))
    .mutation(async ({ ctx, input }) => {
      const [source] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.id)).limit(1)
      if (!source) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, source.teamId)
      await assertSessionFeature(ctx.session.user, source)
      if (!source.routineId) throw new TRPCError({ code: "BAD_REQUEST", message: "La rutina original ya no existe" })
      const [member] = await db.select({ id: athleteSession.id }).from(athleteSession)
        .where(and(eq(athleteSession.sessionId, source.id), eq(athleteSession.athleteId, input.athleteId))).limit(1)
      if (!member) throw new TRPCError({ code: "BAD_REQUEST", message: "Ese atleta no está en la sesión" })
      await assertAssignableAthletes(db, source.teamId, [input.athleteId])
      const [r] = await db.select().from(routine).where(eq(routine.id, source.routineId)).limit(1)
      if (!r || r.teamId !== source.teamId) throw new TRPCError({ code: "NOT_FOUND" })
      if (r.category === "evaluation") assertFeature(ctx.session.user, "evaluation")

      const today = resolveAthleteToday(input.localDate)
      if (input.date > today) assertFeature(ctx.session.user, "scheduled_sessions")
      const [created] = await db.transaction((tx) =>
        createAssignedSessions(tx, {
          routine: { ...r, content: source.content ?? r.content },
          teamId: source.teamId,
          athleteIds: [input.athleteId],
          dates: [input.date],
          startedBy: ctx.session.user.id,
          today,
          kind: source.kind ?? undefined,
          scheduledTime: input.scheduledTime,
          hideEndurance: !hasFeature(ctx.session.user, "endurance"),
        }),
      )
      void notifyWorkoutAssigned({
        coachId: ctx.session.user.id, athleteIds: [input.athleteId], routineId: r.id,
        sessionIds: [created!.id], dates: [input.date], today,
      })
      return toSessionOutput(created!)
    }),

  // Edita la copia de una sesión asignada (su snapshot), sin tocar la plantilla (la plantilla tampoco toca la copia).
  // Fuerza (v1) o resistencia (v2, la disciplina del contenido debe ser la de la sesión). Solo entrenamientos
  // planeados (el atleta no los ha iniciado) de un único atleta; en curso, hechos o cancelados no se tocan.
  updateContent: protectedProcedure
    .input(z.object({ id: z.string().uuid(), content: routineAnyContentSchema }))
    .mutation(async ({ ctx, input }) => {
      return db.transaction(async (tx) => {
        const [session] = await tx.select().from(trainingSession).where(eq(trainingSession.id, input.id)).limit(1).for("update")
        if (!session) throw new TRPCError({ code: "NOT_FOUND" })
        await assertCoach(ctx.session.user.id, session.teamId)
        const category = await assertSessionFeature(ctx.session.user, session)
        if (category !== "training") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Las evaluaciones asignadas no se editan" })
        }
        // La disciplina del contenido debe coincidir con la de la sesión (no se puede cambiar de fuerza a resistencia)
        assertDisciplineMatchesContent(session.discipline, input.content)
        // "Planeada" = nadie la ha empezado: la sesión sigue abierta y el atleta aún no la inicia
        if (session.status !== "scheduled" && session.status !== "active") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Solo se pueden editar sesiones planeadas que aún no empiezan" })
        }
        // Cada sesión es de un solo atleta (índice único athlete_session_session_unique)
        const [athlete] = await tx.select({ id: athleteSession.id, status: athleteSession.status }).from(athleteSession).where(eq(athleteSession.sessionId, session.id)).limit(1)
        if (!athlete || athlete.status !== "scheduled") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Solo se pueden editar sesiones programadas que aún no empiezan" })
        }

        // Resistencia (v2): no hay filas de ejercicios ni objetivos; el snapshot es todo
        if (isEnduranceContent(input.content)) {
          const [updated] = await tx.update(trainingSession).set({ content: input.content as never }).where(eq(trainingSession.id, session.id)).returning()
          return toSessionOutput({ ...updated!, scheduledTime: toHHMM(updated!.scheduledTime) })
        }
        if (isEnduranceContent(session.content)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Esta sesión es de resistencia: el contenido debe ser de resistencia" })
        }

        // Los ejercicios nuevos deben ser visibles para quien edita (los que ya estaban se respetan)
        const before = new Set(flattenContent(session.content).map((e) => e.exerciseId))
        const rows = flattenContent(input.content)
        await assertExercisesVisible([...new Set(rows.map((e) => e.exerciseId))].filter((id) => !before.has(id)), { userId: ctx.session.user.id, teamId: session.teamId })

        // El contenido y las filas de ejercicios y objetivos se mantienen sincronizados (se leen por posición)
        await tx.delete(sessionExercise).where(eq(sessionExercise.sessionId, session.id))
        if (rows.length > 0) {
          const exRows = rows.map((ex, order) => ({ id: crypto.randomUUID(), sessionId: session.id, exerciseId: ex.exerciseId, order }))
          await tx.insert(sessionExercise).values(exRows)
          const targets = rows.flatMap((ex, order) => targetsForExercise(ex.sets).map((s) => ({ ...s, sessionExerciseId: exRows[order]!.id })))
          if (targets.length > 0) await tx.insert(sessionSetTarget).values(targets)
        }
        const [updated] = await tx.update(trainingSession).set({ content: input.content }).where(eq(trainingSession.id, session.id)).returning()
        return toSessionOutput({ ...updated!, scheduledTime: toHHMM(updated!.scheduledTime) })
      })
    }),

  reschedule: protectedProcedure
    .input(z.object({
      sessionId: z.string().uuid(),
      date: z.string().date(),
      scheduledTime: scheduledTimeSchema.nullable().optional(),
      localDate: localDateInput,
    }))
    .mutation(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, session.teamId)
      const category = await assertSessionFeature(ctx.session.user, session)
      if (session.status === "completed" || session.status === "cancelled") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Solo se pueden mover sesiones pendientes" })
      }
      const today = resolveAthleteToday(input.localDate)
      if (input.date > today) assertFeature(ctx.session.user, "scheduled_sessions")

      const updated = await db.transaction(async (tx) => {
        const athletes = await tx.select({ athleteId: athleteSession.athleteId, status: athleteSession.status }).from(athleteSession).where(eq(athleteSession.sessionId, session.id))
        if (athletes.some((a) => a.status === "completed")) throw new TRPCError({ code: "BAD_REQUEST", message: "Un atleta ya terminó esta sesión; no se puede mover" })
        if (category === "training" && athletes.some((a) => a.status === "active")) throw new TRPCError({ code: "BAD_REQUEST", message: "La sesión ya está en curso; no se puede mover" })

        const changes: Partial<typeof trainingSession.$inferInsert> = { scheduledDate: input.date }
        if (input.scheduledTime !== undefined) changes.scheduledTime = input.scheduledTime
        if (session.status === "scheduled" || session.status === "active") changes.status = input.date > today ? "scheduled" : "active"
        // Al final del día destino (solo entrenamientos llevan orden)
        if (category === "training" && session.scheduledDate !== input.date) {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${session.teamId}:${input.date}`}))`)
          const plan = await loadDayPlan(tx, { teamId: session.teamId, athleteIds: athletes.map((a) => a.athleteId), date: input.date, today })
          const others = plan.filter((p) => p.sessionId !== session.id)
          changes.position = others.length === 0 ? 0 : Math.max(...others.map((p) => p.position)) + 1
        }
        const [row] = await tx.update(trainingSession).set(changes).where(eq(trainingSession.id, session.id)).returning()
        return row!
      })
      return toSessionOutput({ ...updated, scheduledTime: toHHMM(updated.scheduledTime) })
    }),

  get: protectedProcedure
    // `athleteId` (opcional, para el coach): de qué atleta son las zonas con que se estima la resistencia
    .input(z.object({ id: z.string().uuid(), localDate: localDateInput, athleteId: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.id)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      const member = await assertMember(ctx.session.user.id, session.teamId)
      await assertSessionFeature(ctx.session.user, session)

      const [r] = session.routineId
        ? await db.select({ name: routine.name, category: routine.category })
            .from(routine).where(eq(routine.id, session.routineId)).limit(1)
        : [null]

      const exercises = await db
        .select({
          id: sessionExercise.id,
          exerciseId: sessionExercise.exerciseId,
          exerciseName: exercise.name,
          youtubeVideoId: exercise.youtubeVideoId,
          videoOrientation: exercise.videoOrientation,
          order: sessionExercise.order,
        })
        .from(sessionExercise)
        .innerJoin(exercise, eq(sessionExercise.exerciseId, exercise.id))
        .where(eq(sessionExercise.sessionId, input.id))
        .orderBy(asc(sessionExercise.order))

      // Metadata desde el snapshot JSON (descanso, circuito, ronda) por posición
      const flat = flattenContent(session.content)
      const metaFor = (order: number, exerciseId: string) => {
        const m = flat[order]
        return m && m.exerciseId === exerciseId ? m : null
      }

      const exercisesWithTargets = await Promise.all(
        exercises.map(async (ex) => {
          const targets = await db
            .select()
            .from(sessionSetTarget)
            .where(eq(sessionSetTarget.sessionExerciseId, ex.id))
            .orderBy(asc(sessionSetTarget.setNumber))
          const meta = metaFor(ex.order, ex.exerciseId)
          return {
            ...ex,
            blockName: meta?.blockName ?? null,
            rounds: meta?.rounds ?? 1,
            roundNumber: meta?.roundNumber ?? null,
            perSide: meta?.perSide === true,
            targets,
          }
        }),
      )

      const athletes = await db
        .select({
          id: athleteSession.id,
          athleteId: athleteSession.athleteId,
          status: athleteSession.status,
          athleteName: user.name,
          athleteEmail: user.email,
          rpe: athleteSession.rpe,
          comment: athleteSession.comment,
          completedAt: athleteSession.completedAt,
        })
        .from(athleteSession)
        .innerJoin(user, eq(athleteSession.athleteId, user.id))
        .where(eq(athleteSession.sessionId, input.id))

      // Ejercicios de la sesión + los del snapshot (pueden diferir si se agregaron sobre la marcha)
      const zones = await exerciseZones([
        ...exercises.map((e) => e.exerciseId),
        ...flat.map((e) => e.exerciseId),
      ])
      const zoneProfile = zoneProfileFromContent(session.content, (id) => zones.get(id))

      // ¿Puede quien consulta iniciarla ahora? (para mostrar u ocultar el botón de la vista previa)
      const mine = athletes.find((a) => a.athleteId === ctx.session.user.id)
      const category = r?.category ?? null
      const { locked, lockReason } = category === "evaluation" || mine
        ? (await lockFields(ctx.session.user.id, [{
            sessionId: session.id, scheduledDate: session.scheduledDate, position: session.position, category,
            sessionStatus: session.status, athleteStatus: mine?.status ?? "active",
          }], resolveAthleteToday(input.localDate), hasFeature(ctx.session.user, "endurance")))(session.id)
        : { locked: false, lockReason: null }

      // Resistencia (P3b): zonas del atleta indicado; sin `athleteId`, quien no es coach usa las suyas y el coach las
      // del único atleta de la sesión (con varios, sin zonas: estimación marcada `estimated`)
      const isCoach = member.role === "coach"
      if (input.athleteId !== undefined) {
        if (!isCoach && input.athleteId !== ctx.session.user.id) throw new TRPCError({ code: "FORBIDDEN" })
        if (!athletes.some((a) => a.athleteId === input.athleteId)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Ese atleta no está asignado a la sesión" })
        }
      }
      const zonesAthleteId = input.athleteId ?? (isCoach ? soleAthleteId(athletes.map((a) => ({ userId: a.athleteId, status: a.status }))) : mine ? ctx.session.user.id : null)
      const [view] = await enduranceViewsFor([session], () => zonesAthleteId)

      return {
        ...toSessionOutput(session),
        estimate: view?.estimate ?? null,
        lines: view?.lines ?? null,
        scheduledTime: toHHMM(session.scheduledTime),
        locked,
        lockReason,
        routineName: r?.name ?? null,
        routineCategory: category,
        zoneProfile,
        exercises: exercisesWithTargets.map((ex) => ({ ...ex, zone: zones.get(ex.exerciseId) ?? null })),
        // rpe/comment/completedAt: el coach los ve de todos; el atleta solo los suyos (P3c)
        athletes: athletes.map((a) => (isCoach || a.athleteId === ctx.session.user.id ? a : { ...a, rpe: null, comment: null, completedAt: null })),
      }
    }),

  // Iniciar. Rechaza (BAD_REQUEST con `error.data.reason`): FUTURE_SESSION (fecha posterior a "hoy" del
  // atleta, ver resolveAthleteToday), PREVIOUS_STEP_PENDING y ANOTHER_ACTIVE (ver services/session-rules.ts).
  activate: protectedProcedure
    .input(z.object({ id: z.string().uuid(), localDate: localDateInput }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.id)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })

      const member = await assertMember(userId, session.teamId)
      const category = await assertSessionFeature(ctx.session.user, session)

      if (category === "training") {
        // En entrenamiento cada atleta activa su propia sesión
        const [as] = await db
          .select()
          .from(athleteSession)
          .where(and(eq(athleteSession.sessionId, input.id), eq(athleteSession.athleteId, userId)))
          .limit(1)
        if (!as) throw new TRPCError({ code: "FORBIDDEN" })
        if (as.status !== "scheduled") throw new TRPCError({ code: "BAD_REQUEST", message: "La sesión ya fue iniciada" })
        if (session.status === "cancelled") throw new TRPCError({ code: "BAD_REQUEST", message: "La sesión fue cancelada" })

        const lock = await lockForSession(
          userId,
          { sessionId: session.id, scheduledDate: session.scheduledDate, position: session.position, isTraining: true, pending: true },
          resolveAthleteToday(input.localDate),
          hasFeature(ctx.session.user, "endurance"),
        )
        if (lock) throw startRefusalError(lock)

        const now = new Date()
        await db.update(athleteSession).set({ status: "active", startedAt: now }).where(eq(athleteSession.id, as.id))

        // Activar el trainingSession padre si aún estaba programado
        if (session.status === "scheduled") {
          await db.update(trainingSession).set({ status: "active" }).where(eq(trainingSession.id, input.id))
        }

        return { ...toSessionOutput(session), status: "active" as const }
      }

      // Evaluación: el coach activa toda la sesión
      if (member.role !== "coach") throw new TRPCError({ code: "FORBIDDEN" })
      if (session.status !== "scheduled") throw new TRPCError({ code: "BAD_REQUEST", message: "La sesión no está programada" })
      // Las evaluaciones no forman secuencias, pero tampoco se inician antes de su fecha
      if (session.scheduledDate != null && session.scheduledDate > resolveAthleteToday(input.localDate)) throw startRefusalError("FUTURE")

      const [updated] = await db
        .update(trainingSession)
        .set({ status: "active" })
        .where(eq(trainingSession.id, input.id))
        .returning()
      return toSessionOutput(updated!)
    }),

  // El atleta salta un entrenamiento pendiente o abandona uno en curso (su athlete_session pasa a "cancelled"; no se borran sus series) para
  // desbloquear el siguiente del día. Solo hoy o antes (FUTURE_SESSION si es futuro); no aplica a evaluaciones.
  skipMyStep: protectedProcedure
    .input(z.object({ sessionId: z.string().uuid(), localDate: localDateInput }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertMember(userId, session.teamId)
      const category = await assertSessionFeature(ctx.session.user, session)
      if (category === "evaluation") throw new TRPCError({ code: "BAD_REQUEST", message: "Las evaluaciones no se pueden saltar" })

      const [as] = await db
        .select()
        .from(athleteSession)
        .where(and(eq(athleteSession.sessionId, input.sessionId), eq(athleteSession.athleteId, userId)))
        .limit(1)
      if (!as) throw new TRPCError({ code: "FORBIDDEN" })
      if (session.status === "cancelled") throw new TRPCError({ code: "BAD_REQUEST", message: "La sesión fue cancelada" })
      // Se puede saltar uno pendiente o abandonar uno en curso (sus series ya registradas se conservan)
      if (as.status !== "scheduled" && as.status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "Solo puedes saltar o abandonar un entrenamiento pendiente o en curso" })
      if (session.scheduledDate != null && session.scheduledDate > resolveAthleteToday(input.localDate)) throw startRefusalError("FUTURE")

      const [updated] = await db.update(athleteSession).set({ status: "cancelled" }).where(eq(athleteSession.id, as.id)).returning()

      // Si ya nadie tiene pendiente la sesión, se cierra (completada si alguien la hizo; si no, cancelada)
      if (session.status === "active" || session.status === "scheduled") {
        const all = await db.select({ status: athleteSession.status }).from(athleteSession).where(eq(athleteSession.sessionId, input.sessionId))
        if (!all.some((a) => a.status === "active" || a.status === "scheduled")) {
          await db.update(trainingSession)
            .set({ status: all.some((a) => a.status === "completed") ? "completed" : "cancelled" })
            .where(eq(trainingSession.id, input.sessionId))
        }
      }
      return updated!
    }),

  athleteSets: protectedProcedure
    .input(z.object({ sessionId: z.string().uuid(), athleteId: z.string() }))
    .query(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertMember(ctx.session.user.id, session.teamId)
      await assertSessionFeature(ctx.session.user, session)

      const [as] = await db
        .select()
        .from(athleteSession)
        .where(and(eq(athleteSession.sessionId, input.sessionId), eq(athleteSession.athleteId, input.athleteId)))
        .limit(1)
      if (!as) throw new TRPCError({ code: "NOT_FOUND" })

      return db.select().from(setRecord).where(eq(setRecord.athleteSessionId, as.id))
    }),

  recordSet: protectedProcedure
    .input(z.object({
      sessionId: z.string().uuid(),
      athleteId: z.string(),
      sessionExerciseId: z.string().uuid(),
      sessionSetTargetId: z.string().uuid().nullable(),
      setNumber: z.number().int().min(1),
      reps: z.number().int().min(0),
      weightLbs: z.string().default("0"),
      status: z.enum(["valid", "invalid"]).default("valid"),
    }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      if (session.status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "La sesión no está activa" })

      // Coach puede registrar para cualquier atleta; atleta solo para sí mismo.
      // Si el coach registra para sí mismo (auto-entrenamiento), cuenta como atleta.
      const member = await assertMember(userId, session.teamId)
      await assertSessionFeature(ctx.session.user, session)
      const recordingForSelf = input.athleteId === userId
      if (member.role !== "coach" && !recordingForSelf) throw new TRPCError({ code: "FORBIDDEN" })
      if (member.role === "coach" && !recordingForSelf) {
        const category = await getRoutineCategory(session.routineId)
        if (category === "training") throw new TRPCError({ code: "FORBIDDEN", message: "El entrenador no puede registrar series en sesiones de entrenamiento" })
      }

      const [as] = await db
        .select()
        .from(athleteSession)
        .where(and(eq(athleteSession.sessionId, input.sessionId), eq(athleteSession.athleteId, input.athleteId)))
        .limit(1)
      if (!as) throw new TRPCError({ code: "NOT_FOUND" })
      if (as.status === "cancelled") throw new TRPCError({ code: "BAD_REQUEST", message: "El atleta está cancelado en esta sesión" })
      if (as.status === "scheduled") throw new TRPCError({ code: "BAD_REQUEST", message: "El atleta no ha iniciado la sesión" })

      const [set] = await db
        .insert(setRecord)
        .values({
          athleteSessionId: as.id,
          sessionExerciseId: input.sessionExerciseId,
          sessionSetTargetId: input.sessionSetTargetId,
          setNumber: input.setNumber,
          reps: input.reps,
          weightLbs: input.weightLbs,
          status: input.status,
          recordedBy: ctx.session.user.id,
        })
        .returning()
      return set
    }),

  updateSet: protectedProcedure
    .input(z.object({ setId: z.string().uuid(), reps: z.number().int().min(0), weightLbs: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { sessionStatus } = await loadSetForCoach(input.setId, ctx.session.user)
      if (sessionStatus !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "La sesión no está activa" })
      const [updated] = await db
        .update(setRecord)
        .set({ reps: input.reps, weightLbs: input.weightLbs })
        .where(eq(setRecord.id, input.setId))
        .returning()
      return updated
    }),

  updateSetStatus: protectedProcedure
    .input(z.object({ setId: z.string().uuid(), status: z.enum(["valid", "invalid"]) }))
    .mutation(async ({ ctx, input }) => {
      await loadSetForCoach(input.setId, ctx.session.user)
      const [updated] = await db.update(setRecord).set({ status: input.status }).where(eq(setRecord.id, input.setId)).returning()
      return updated
    }),

  deleteSet: protectedProcedure
    .input(z.object({ setId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await loadSetForCoach(input.setId, ctx.session.user)
      await db.delete(setRecord).where(eq(setRecord.id, input.setId))
    }),

  cancelAthlete: protectedProcedure
    .input(z.object({ sessionId: z.string().uuid(), athleteId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, session.teamId)
      await assertSessionFeature(ctx.session.user, session)
      if (await getRoutineCategory(session.routineId) === "training") throw new TRPCError({ code: "BAD_REQUEST", message: "No permitido en sesiones de entrenamiento" })
      await db
        .update(athleteSession)
        .set({ status: "cancelled" })
        .where(and(eq(athleteSession.sessionId, input.sessionId), eq(athleteSession.athleteId, input.athleteId)))
    }),

  reactivateAthlete: protectedProcedure
    .input(z.object({ sessionId: z.string().uuid(), athleteId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, session.teamId)
      await assertSessionFeature(ctx.session.user, session)
      if (await getRoutineCategory(session.routineId) === "training") throw new TRPCError({ code: "BAD_REQUEST", message: "No permitido en sesiones de entrenamiento" })
      await db
        .update(athleteSession)
        .set({ status: "active" })
        .where(and(eq(athleteSession.sessionId, input.sessionId), eq(athleteSession.athleteId, input.athleteId)))
    }),

  addSessionExercise: protectedProcedure
    .input(z.object({
      sessionId: z.string().uuid(),
      exerciseId: z.string().uuid(),
      order: z.number().int().min(0),
      sets: z.array(z.object({
        setNumber: z.number().int().min(1),
        targetReps: z.number().int().min(1).nullable(),
        targetPercent: z.string().nullable(),
      })).min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      if (session.status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "La sesión no está activa" })
      await assertCoach(ctx.session.user.id, session.teamId)
      await assertSessionFeature(ctx.session.user, session)
      if (await getRoutineCategory(session.routineId) === "training") throw new TRPCError({ code: "BAD_REQUEST", message: "No permitido en sesiones de entrenamiento" })

      return db.transaction(async (tx) => {
        const [se] = await tx
          .insert(sessionExercise)
          .values({ sessionId: input.sessionId, exerciseId: input.exerciseId, order: input.order })
          .returning()
        await tx.insert(sessionSetTarget).values(
          input.sets.map((s) => ({
            sessionExerciseId: se.id,
            setNumber: s.setNumber,
            targetReps: s.targetReps,
            targetPercent: s.targetPercent,
          })),
        )
        return se
      })
    }),

  cancelAthleteExercise: protectedProcedure
    .input(z.object({ sessionId: z.string().uuid(), athleteId: z.string(), sessionExerciseId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      if (session.status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "La sesión no está activa" })
      await assertCoach(ctx.session.user.id, session.teamId)
      await assertSessionFeature(ctx.session.user, session)
      if (await getRoutineCategory(session.routineId) === "training") throw new TRPCError({ code: "BAD_REQUEST", message: "No permitido en sesiones de entrenamiento" })
      const [as] = await db
        .select()
        .from(athleteSession)
        .where(and(eq(athleteSession.sessionId, input.sessionId), eq(athleteSession.athleteId, input.athleteId)))
        .limit(1)
      if (!as) throw new TRPCError({ code: "NOT_FOUND" })
      await db
        .insert(athleteSessionExerciseCancelled)
        .values({ athleteSessionId: as.id, sessionExerciseId: input.sessionExerciseId })
        .onConflictDoNothing()
    }),

  reactivateAthleteExercise: protectedProcedure
    .input(z.object({ sessionId: z.string().uuid(), athleteId: z.string(), sessionExerciseId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, session.teamId)
      await assertSessionFeature(ctx.session.user, session)
      if (await getRoutineCategory(session.routineId) === "training") throw new TRPCError({ code: "BAD_REQUEST", message: "No permitido en sesiones de entrenamiento" })
      const [as] = await db
        .select()
        .from(athleteSession)
        .where(and(eq(athleteSession.sessionId, input.sessionId), eq(athleteSession.athleteId, input.athleteId)))
        .limit(1)
      if (!as) throw new TRPCError({ code: "NOT_FOUND" })
      await db
        .delete(athleteSessionExerciseCancelled)
        .where(
          and(
            eq(athleteSessionExerciseCancelled.athleteSessionId, as.id),
            eq(athleteSessionExerciseCancelled.sessionExerciseId, input.sessionExerciseId),
          ),
        )
    }),

  athleteCancelledExercises: protectedProcedure
    .input(z.object({ sessionId: z.string().uuid(), athleteId: z.string() }))
    .query(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertMember(ctx.session.user.id, session.teamId)
      await assertSessionFeature(ctx.session.user, session)
      const [as] = await db
        .select()
        .from(athleteSession)
        .where(and(eq(athleteSession.sessionId, input.sessionId), eq(athleteSession.athleteId, input.athleteId)))
        .limit(1)
      if (!as) throw new TRPCError({ code: "NOT_FOUND" })
      const rows = await db
        .select({ sessionExerciseId: athleteSessionExerciseCancelled.sessionExerciseId })
        .from(athleteSessionExerciseCancelled)
        .where(eq(athleteSessionExerciseCancelled.athleteSessionId, as.id))
      return rows.map((r) => r.sessionExerciseId)
    }),

  complete: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.id)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, session.teamId)

      const category = await assertSessionFeature(ctx.session.user, session)

      // Entrenamiento: cerrar y guardar progreso, sin calcular PR
      if (category === "training") {
        return db.transaction(async (tx) => {
          await tx
            .update(athleteSession)
            .set({ status: "completed", completedAt: new Date() })
            .where(and(eq(athleteSession.sessionId, input.id), eq(athleteSession.status, "active")))
          const [updated] = await tx
            .update(trainingSession)
            .set({ status: "completed" })
            .where(eq(trainingSession.id, input.id))
            .returning()
          return updated
        })
      }

      // Evaluación: calcular PRs (Epley: 1RM = weight × (1 + reps/30))
      const newRms: { athleteId: string; exerciseId: string; teamId: string; rmId: string }[] = []

      const result = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(trainingSession)
          .set({ status: "completed" })
          .where(eq(trainingSession.id, input.id))
          .returning()

        const validSets = await tx
          .select({
            athleteId: athleteSession.athleteId,
            exerciseId: sessionExercise.exerciseId,
            reps: setRecord.reps,
            weightLbs: setRecord.weightLbs,
          })
          .from(setRecord)
          .innerJoin(athleteSession, eq(setRecord.athleteSessionId, athleteSession.id))
          .innerJoin(sessionExercise, eq(setRecord.sessionExerciseId, sessionExercise.id))
          .where(
            and(
              eq(athleteSession.sessionId, input.id),
              eq(setRecord.status, "valid"),
              gt(setRecord.weightLbs, "0"),
              gte(setRecord.reps, 1),
              lte(setRecord.reps, 10),
            ),
          )

        const rmMap = new Map<string, { athleteId: string; exerciseId: string; rmLbs: number }>()
        for (const s of validSets) {
          const key = `${s.athleteId}:${s.exerciseId}`
          const estimated = Number(s.weightLbs) * (1 + s.reps / 30)
          const existing = rmMap.get(key)
          if (!existing || estimated > existing.rmLbs) {
            rmMap.set(key, { athleteId: s.athleteId, exerciseId: s.exerciseId, rmLbs: estimated })
          }
        }

        for (const { athleteId, exerciseId, rmLbs } of rmMap.values()) {
          const [current] = await tx
            .select({ rmLbs: athleteExerciseRm.rmLbs })
            .from(athleteExerciseRm)
            .where(and(eq(athleteExerciseRm.athleteId, athleteId), eq(athleteExerciseRm.exerciseId, exerciseId)))
            .orderBy(desc(athleteExerciseRm.recordedAt))
            .limit(1)

          if (!current || rmLbs > Number(current.rmLbs)) {
            const [inserted] = await tx.insert(athleteExerciseRm).values({
              athleteId,
              exerciseId,
              rmLbs: rmLbs.toFixed(2),
              source: "auto",
              sessionId: input.id,
            }).returning()
            newRms.push({ athleteId, exerciseId, teamId: session.teamId, rmId: inserted.id })
          }
        }

        return updated
      })

      for (const params of newRms) {
        void triggerExerciseReport({
          athleteId: params.athleteId,
          exerciseId: params.exerciseId,
          teamId: params.teamId,
          triggerRmId: params.rmId,
        }).catch((err) => ctx.log.error({ err, ...params, sessionId: input.id, source: "auto" }, "report generation failed"))
      }

      return result
    }),

  // Cierre del atleta con RPE y comentario opcionales (P3c, D35). Fuerza: igual que antes (más rpe/comment si llegan).
  // Resistencia: se completa desde "scheduled" sin activar; rechaza sesión cancelada, futura (FUTURE_SESSION) y fuera de
  // orden del día (PREVIOUS_STEP_PENDING / ANOTHER_ACTIVE). Si ya estaba completada, solo actualiza rpe/comment.
  completeMySession: protectedProcedure
    .input(z.object({ sessionId: z.string().uuid(), localDate: localDateInput, rpe: rpeInput.optional(), comment: commentInput.optional() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      const [as] = await db
        .select()
        .from(athleteSession)
        .where(and(eq(athleteSession.sessionId, input.sessionId), eq(athleteSession.athleteId, userId)))
        .limit(1)
      if (!as) throw new TRPCError({ code: "NOT_FOUND" })
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (session) await assertSessionFeature(ctx.session.user, session)
      const closing: { rpe?: number; comment?: string | null } = {}
      if (input.rpe !== undefined) closing.rpe = input.rpe
      if (input.comment !== undefined) closing.comment = input.comment

      if (as.status === "completed") {
        // Re-completar: sin cambiar completedAt ni reabrir nada; solo actualiza lo que llegue
        if (Object.keys(closing).length === 0) return as
        const [again] = await db.update(athleteSession).set(closing)
          .where(and(eq(athleteSession.id, as.id), eq(athleteSession.status, "completed"))).returning()
        if (!again) throw new TRPCError({ code: "CONFLICT", message: "El estado de la sesión cambió; vuelve a intentarlo" })
        return again
      }

      const now = new Date()
      const isEndurance = session != null && session.discipline !== "strength"
      const category = session ? await getRoutineCategory(session.routineId) : null
      if (isEndurance) {
        if (session.status === "cancelled" || as.status === "cancelled") throw new TRPCError({ code: "BAD_REQUEST", message: "La sesión fue cancelada" })
        const today = resolveAthleteToday(input.localDate)
        if (session.scheduledDate != null && session.scheduledDate > today) throw startRefusalError("FUTURE")
        const lock = await lockForSession(
          userId,
          { sessionId: session.id, scheduledDate: session.scheduledDate, position: session.position, isTraining: category !== "evaluation", pending: as.status === "scheduled" },
          today,
          true,
        )
        if (lock) throw startRefusalError(lock)
      }

      const [updated] = await db
        .update(athleteSession)
        .set({ status: "completed", completedAt: now, ...(isEndurance ? { startedAt: as.startedAt ?? now } : {}), ...closing })
        .where(and(eq(athleteSession.id, as.id), inArray(athleteSession.status, ["scheduled", "active"])))
        .returning()
      // Ya completada o saltada entretanto (o saltada antes, en fuerza): no se reabre ni se completa
      if (!updated) throw new TRPCError({ code: "CONFLICT", message: "El estado de la sesión cambió; vuelve a intentarlo" })

      // Auto-completar sesión de entrenamiento si todos los atletas terminaron. Fuerza: solo si estaba "active" (sin cambios).
      // Resistencia se completa sin activar, así que el padre también puede estar "scheduled" (D35)
      const parentOpen = isEndurance ? session.status === "active" || session.status === "scheduled" : session?.status === "active"
      if (session && parentOpen && (isEndurance ? category !== "evaluation" : category === "training")) {
        const stillActive = await db
          .select({ id: athleteSession.id })
          .from(athleteSession)
          .where(and(eq(athleteSession.sessionId, input.sessionId), inArray(athleteSession.status, ["active", "scheduled"])))
        if (stillActive.length === 0) {
          await db.update(trainingSession).set({ status: "completed" })
            .where(and(eq(trainingSession.id, input.sessionId), inArray(trainingSession.status, ["active", "scheduled"])))
        }
      }

      return updated
    }),

  athleteRms: protectedProcedure
    .input(z.object({ sessionId: z.string().uuid(), athleteId: z.string() }))
    .query(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.sessionId)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertMember(ctx.session.user.id, session.teamId)
      await assertAthleteInTeam(input.athleteId, session.teamId)

      const exercises = await db
        .select({ exerciseId: sessionExercise.exerciseId })
        .from(sessionExercise)
        .where(eq(sessionExercise.sessionId, input.sessionId))

      const exerciseIds = exercises.map((e) => e.exerciseId)
      if (exerciseIds.length === 0) return {} as Record<string, string>

      const rms = await db
        .select({ exerciseId: athleteExerciseRm.exerciseId, rmLbs: athleteExerciseRm.rmLbs })
        .from(athleteExerciseRm)
        .where(and(eq(athleteExerciseRm.athleteId, input.athleteId), inArray(athleteExerciseRm.exerciseId, exerciseIds)))
        .orderBy(desc(athleteExerciseRm.recordedAt))

      const rmMap: Record<string, string> = {}
      for (const rm of rms) {
        if (!rmMap[rm.exerciseId]) rmMap[rm.exerciseId] = rm.rmLbs
      }
      return rmMap
    }),

  cancel: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const [session] = await db.select().from(trainingSession).where(eq(trainingSession.id, input.id)).limit(1)
      if (!session) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, session.teamId)
      await assertSessionFeature(ctx.session.user, session)
      const [updated] = await db.update(trainingSession).set({ status: "cancelled" }).where(eq(trainingSession.id, input.id)).returning()
      return updated ? toSessionOutput(updated) : updated
    }),
})
