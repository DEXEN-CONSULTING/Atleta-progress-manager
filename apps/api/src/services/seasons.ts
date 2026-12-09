// Acceso a season, season_phase, team_event, season_event y athlete_test (T4.2). Las reglas puras viven en season-rules.ts.
import { db } from "@atleta/db/client"
import { athleteSession, athleteTest, season, seasonEvent, seasonPhase, teamEvent, trainingPlan, trainingPlanAssignment, trainingSession } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, asc, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm"
import { mesoEndDate } from "./athlete-range"
import { conflictingA, cutOverwrittenMesocycles, sortPhases, validatePhases, type PhaseInput } from "./season-rules"

type Season = typeof season.$inferSelect

export const badRequest = (message: string) => new TRPCError({ code: "BAD_REQUEST", message })

export async function loadSeason(teamId: string, seasonId: string): Promise<Season> {
  const [row] = await db.select().from(season).where(and(eq(season.id, seasonId), eq(season.teamId, teamId))).limit(1)
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Temporada no encontrada" })
  return row
}

/** Coach del equipo o el atleta dueño de la temporada. */
export function canReadSeason(userId: string, isCoach: boolean, s: Pick<Season, "athleteId">) {
  return isCoach || s.athleteId === userId
}

export function assertPhases(phases: readonly PhaseInput[], range: { startDate: string; endDate: string }) {
  const errors = validatePhases(phases, range)
  if (errors.length) throw badRequest(errors.join(". "))
}

export async function listPhases(seasonId: string) {
  return db.select().from(seasonPhase).where(eq(seasonPhase.seasonId, seasonId)).orderBy(asc(seasonPhase.startDate))
}

export async function listSeasonEvents(seasonId: string) {
  return db
    .select({
      eventId: teamEvent.id,
      priority: seasonEvent.priority,
      name: teamEvent.name,
      eventDate: teamEvent.eventDate,
      modality: teamEvent.modality,
      distanceLabel: teamEvent.distanceLabel,
      location: teamEvent.location,
      notes: teamEvent.notes,
    })
    .from(seasonEvent)
    .innerJoin(teamEvent, eq(teamEvent.id, seasonEvent.eventId))
    .where(eq(seasonEvent.seasonId, seasonId))
    .orderBy(asc(teamEvent.eventDate))
}

export async function getSeasonDetail(s: Season) {
  const [phases, events, tests] = await Promise.all([
    listPhases(s.id),
    listSeasonEvents(s.id),
    db.select().from(athleteTest).where(eq(athleteTest.seasonId, s.id)).orderBy(asc(athleteTest.testDate)),
  ])
  return { ...s, phases, events, tests }
}

export async function createSeason(input: {
  teamId: string
  athleteId: string
  name: string
  startDate: string
  endDate: string
  status: "draft" | "active"
  phases: PhaseInput[]
  createdBy: string
}) {
  assertPhases(input.phases, input)
  const { phases, ...values } = input
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(season).values(values).returning()
    if (phases.length) await tx.insert(seasonPhase).values(sortPhases(phases).map((p) => ({ ...p, seasonId: row!.id })))
    return row!
  })
}

/** Cambia nombre/fechas/estado. Si cambian las fechas, las fases y eventos existentes deben seguir cabiendo. */
export async function updateSeason(
  current: Season,
  patch: { name?: string; startDate?: string; endDate?: string; status?: "draft" | "active" | "archived" },
) {
  const range = { startDate: patch.startDate ?? current.startDate, endDate: patch.endDate ?? current.endDate }
  if (range.startDate !== current.startDate || range.endDate !== current.endDate) {
    assertPhases(await listPhases(current.id), range)
  }
  const [row] = await db
    .update(season)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(season.id, current.id))
    .returning()
  return row!
}

/** Reemplaza todas las fases (ordenadas por fecha). */
export async function replacePhases(s: Season, phases: PhaseInput[]) {
  assertPhases(phases, s)
  return db.transaction(async (tx) => {
    await tx.delete(seasonPhase).where(eq(seasonPhase.seasonId, s.id))
    if (phases.length) await tx.insert(seasonPhase).values(sortPhases(phases).map((p) => ({ ...p, seasonId: s.id })))
    return listPhasesTx(tx, s.id)
  })
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
const listPhasesTx = (tx: Tx, seasonId: string) =>
  tx.select().from(seasonPhase).where(eq(seasonPhase.seasonId, seasonId)).orderBy(asc(seasonPhase.startDate))

/** Agrega (sin `phaseId`) o modifica una fase y valida el conjunto resultante. */
export async function upsertPhase(s: Season, phase: PhaseInput, phaseId?: string) {
  const all = await listPhases(s.id)
  if (phaseId && !all.some((p) => p.id === phaseId)) throw new TRPCError({ code: "NOT_FOUND", message: "Fase no encontrada" })
  const next: PhaseInput[] = all.filter((p) => p.id !== phaseId).map((p) => ({ kind: p.kind, startDate: p.startDate, endDate: p.endDate }))
  next.push(phase)
  assertPhases(next, s)
  if (phaseId) await db.update(seasonPhase).set(phase).where(eq(seasonPhase.id, phaseId))
  else await db.insert(seasonPhase).values({ ...phase, seasonId: s.id })
  return listPhases(s.id)
}

export async function removePhase(s: Season, phaseId: string) {
  const res = await db.delete(seasonPhase).where(and(eq(seasonPhase.id, phaseId), eq(seasonPhase.seasonId, s.id))).returning({ id: seasonPhase.id })
  if (!res.length) throw new TRPCError({ code: "NOT_FOUND", message: "Fase no encontrada" })
  return listPhases(s.id)
}

// ─── Eventos ──────────────────────────────────────────────────────────────────

export async function loadTeamEvent(teamId: string, eventId: string) {
  const [row] = await db.select().from(teamEvent).where(and(eq(teamEvent.id, eventId), eq(teamEvent.teamId, teamId))).limit(1)
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Competencia no encontrada" })
  return row
}

const A_MESSAGE = "La temporada ya tiene una competencia A. Cambia su prioridad antes de asignar otra"

/** Asigna (o cambia la prioridad de) un evento en la temporada. Una sola A por temporada. */
export async function assignEvent(seasonId: string, eventId: string, priority: "A" | "B" | "C") {
  const existing = await db.select({ eventId: seasonEvent.eventId, priority: seasonEvent.priority }).from(seasonEvent).where(eq(seasonEvent.seasonId, seasonId))
  if (conflictingA(existing, eventId, priority)) throw new TRPCError({ code: "CONFLICT", message: A_MESSAGE })
  try {
    await db
      .insert(seasonEvent)
      .values({ seasonId, eventId, priority })
      .onConflictDoUpdate({ target: [seasonEvent.seasonId, seasonEvent.eventId], set: { priority } })
  } catch (e) {
    // Carrera entre dos asignaciones: el índice único parcial manda
    if (isUniqueViolation(e)) throw new TRPCError({ code: "CONFLICT", message: A_MESSAGE })
    throw e
  }
  return listSeasonEvents(seasonId)
}

export async function unassignEvent(seasonId: string, eventId: string) {
  await db.delete(seasonEvent).where(and(eq(seasonEvent.seasonId, seasonId), eq(seasonEvent.eventId, eventId)))
  return listSeasonEvents(seasonId)
}

function isUniqueViolation(e: unknown): boolean {
  const code = (x: unknown) => (x && typeof x === "object" ? (x as { code?: string; cause?: unknown }) : undefined)
  return code(e)?.code === "23505" || code(code(e)?.cause)?.code === "23505"
}

/** Eventos del equipo con el nº de atletas que van; `onlyAthleteId` limita a los de ese atleta. */
export async function listTeamEvents(teamId: string, opts: { from?: string; to?: string; onlyAthleteId?: string }) {
  const conds = [eq(teamEvent.teamId, teamId)]
  if (opts.from) conds.push(gte(teamEvent.eventDate, opts.from))
  if (opts.to) conds.push(lte(teamEvent.eventDate, opts.to))
  if (opts.onlyAthleteId) conds.push(eq(season.athleteId, opts.onlyAthleteId))
  const rows = await db
    .select({
      event: teamEvent,
      seasonId: seasonEvent.seasonId,
      athleteId: season.athleteId,
      priority: seasonEvent.priority,
    })
    .from(teamEvent)
    .leftJoin(seasonEvent, eq(seasonEvent.eventId, teamEvent.id))
    .leftJoin(season, and(eq(season.id, seasonEvent.seasonId), sql`${season.status} <> 'archived'`))
    .where(and(...conds))
    .orderBy(asc(teamEvent.eventDate), asc(teamEvent.name))
  const byId = new Map<string, { event: typeof teamEvent.$inferSelect; athletes: { seasonId: string; athleteId: string; priority: "A" | "B" | "C" }[] }>()
  for (const r of rows) {
    const entry = byId.get(r.event.id) ?? { event: r.event, athletes: [] }
    if (r.seasonId && r.athleteId && r.priority) entry.athletes.push({ seasonId: r.seasonId, athleteId: r.athleteId, priority: r.priority })
    byId.set(r.event.id, entry)
  }
  return [...byId.values()].map((e) => ({ ...e.event, athleteCount: e.athletes.length, athletes: e.athletes }))
}

/**
 * Temporadas del atleta (sin archivadas) que se traslapan con [from, to], con sus fases, competencias (prioridad A/B/C)
 * y mesociclos (planes programados dentro de la temporada, con su fase). Tres consultas fijas, sin N+1.
 */
export async function listSeasonsOverlapping(teamId: string, athleteId: string, from: string, to: string) {
  const [real, loose] = await Promise.all([listRealSeasons(teamId, athleteId, from, to), listLooseMesocycles(teamId, athleteId, from, to)])
  return [...real, ...loose]
}

/**
 * Mesociclos asignados al atleta sin temporada (`season_id` nulo): se devuelven como pseudo-temporadas de un solo
 * mesociclo (`id` `loose:<asignación>`, nombre "Sin temporada", sin fases ni competencias) para que la línea de tiempo
 * los dibuje igual que los de una temporada. El atleta se deduce de las sesiones de la asignación.
 */
async function listLooseMesocycles(teamId: string, athleteId: string, from: string, to: string) {
  const rows = await db
    .selectDistinct({ assignmentId: trainingPlanAssignment.id, planId: trainingPlan.id, name: trainingPlan.name, startDate: trainingPlanAssignment.startDate, weeks: trainingPlan.weeksCount, phase: trainingPlanAssignment.phase })
    .from(trainingPlanAssignment)
    .innerJoin(trainingPlan, eq(trainingPlan.id, trainingPlanAssignment.planId))
    .innerJoin(trainingSession, eq(trainingSession.planAssignmentId, trainingPlanAssignment.id))
    .innerJoin(athleteSession, eq(athleteSession.sessionId, trainingSession.id))
    .where(and(eq(trainingPlanAssignment.teamId, teamId), isNull(trainingPlanAssignment.seasonId), eq(trainingPlanAssignment.status, "active"), eq(athleteSession.athleteId, athleteId)))
    .orderBy(asc(trainingPlanAssignment.startDate))
  return rows
    .map((a) => ({ ...a, endDate: mesoEndDate(a.startDate, a.weeks) }))
    .filter((a) => a.startDate <= to && a.endDate >= from)
    .map((a) => ({
      id: `loose:${a.assignmentId}`,
      name: "Sin temporada",
      startDate: a.startDate,
      endDate: a.endDate,
      status: "active" as const,
      phases: [] as { id: string; kind: "transition" | "base" | "build" | "specific" | "competition"; startDate: string; endDate: string }[],
      events: [] as { eventId: string; name: string; eventDate: string; modality: string; priority: "A" | "B" | "C" }[],
      mesocycles: [{ assignmentId: a.assignmentId, planId: a.planId, name: a.name, startDate: a.startDate, endDate: a.endDate, phase: a.phase }],
    }))
}

async function listRealSeasons(teamId: string, athleteId: string, from: string, to: string) {
  const seasons = await db
    .select({ id: season.id, name: season.name, startDate: season.startDate, endDate: season.endDate, status: season.status })
    .from(season)
    .where(and(eq(season.teamId, teamId), eq(season.athleteId, athleteId), ne(season.status, "archived"), lte(season.startDate, to), gte(season.endDate, from)))
    .orderBy(asc(season.startDate), asc(season.name))
  if (seasons.length === 0) return []
  const ids = seasons.map((s) => s.id)
  const [phases, events, assignments] = await Promise.all([
    db.select().from(seasonPhase).where(inArray(seasonPhase.seasonId, ids)).orderBy(asc(seasonPhase.startDate)),
    db
      .select({ seasonId: seasonEvent.seasonId, eventId: teamEvent.id, name: teamEvent.name, eventDate: teamEvent.eventDate, modality: teamEvent.modality, priority: seasonEvent.priority })
      .from(seasonEvent)
      .innerJoin(teamEvent, eq(teamEvent.id, seasonEvent.eventId))
      .where(inArray(seasonEvent.seasonId, ids))
      .orderBy(asc(teamEvent.eventDate)),
    db
      .select({ assignmentId: trainingPlanAssignment.id, seasonId: trainingPlanAssignment.seasonId, planId: trainingPlan.id, name: trainingPlan.name, startDate: trainingPlanAssignment.startDate, weeks: trainingPlan.weeksCount, phase: trainingPlanAssignment.phase })
      .from(trainingPlanAssignment)
      .innerJoin(trainingPlan, eq(trainingPlan.id, trainingPlanAssignment.planId))
      .where(and(inArray(trainingPlanAssignment.seasonId, ids), eq(trainingPlanAssignment.status, "active")))
      .orderBy(asc(trainingPlanAssignment.startDate)),
  ])
  return seasons.map((s) => ({
    ...s,
    phases: phases.filter((p) => p.seasonId === s.id).map((p) => ({ id: p.id, kind: p.kind, startDate: p.startDate, endDate: p.endDate })),
    events: events.filter((e) => e.seasonId === s.id).map(({ seasonId: _s, ...e }) => e),
    mesocycles: cutOverwrittenMesocycles(
      assignments
        .filter((a) => a.seasonId === s.id)
        .map((a) => ({ assignmentId: a.assignmentId, planId: a.planId, name: a.name, startDate: a.startDate, endDate: mesoEndDate(a.startDate, a.weeks), phase: a.phase })),
    ),
  }))
}
