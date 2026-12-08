// Acceso a global_event y global_event_enrollment (flag `events`). Las reglas puras viven en global-event-rules.ts.
import { db } from "@atleta/db/client"
import { globalEvent, globalEventEnrollment, team, user } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, asc, desc, eq, gte, inArray, lte, ne, or, sql, type SQL } from "drizzle-orm"
import { containsText } from "../lib/text-search"

type EventRow = typeof globalEvent.$inferSelect

/** Lo que ve el equipo `teamId`: los públicos de cualquiera y todo lo que su propio equipo creó (privados incluidos). */
export const visibleToTeam = (teamId: string): SQL => or(eq(globalEvent.visibility, "public"), eq(globalEvent.teamId, teamId))!

/** Evento visible para el equipo (NOT_FOUND si no existe o no lo puede ver: no revela eventos privados de otros). */
export async function loadVisibleEvent(teamId: string, eventId: string): Promise<EventRow> {
  const [row] = await db.select().from(globalEvent).where(and(eq(globalEvent.id, eventId), visibleToTeam(teamId))).limit(1)
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Evento no encontrado" })
  return row
}

/** Solo el equipo autor puede editar o borrar. */
export function assertOwnerTeam(event: Pick<EventRow, "teamId">, teamId: string) {
  if (event.teamId !== teamId) throw new TRPCError({ code: "FORBIDDEN", message: "Solo el equipo que creó el evento puede cambiarlo" })
}

export type ListEventsOpts = {
  teamId: string
  query?: string
  /** `upcoming` = no ha terminado (hoy incluido); `past` = ya terminó. */
  when: "upcoming" | "past" | "all"
  today: string
  scope: "all" | "mine" | "public"
  tags: string[]
  from?: string
  to?: string
  limit: number
}

/** Tarjetas de la vista Eventos: sin descripción ni imagen grande (la miniatura basta). */
export async function listEvents(o: ListEventsOpts) {
  const conds: SQL[] = [visibleToTeam(o.teamId)]
  if (o.query) conds.push(containsText(globalEvent.name, o.query))
  if (o.when === "upcoming") conds.push(gte(globalEvent.endDate, o.today))
  if (o.when === "past") conds.push(sql`${globalEvent.endDate} < ${o.today}`)
  if (o.scope === "mine") conds.push(eq(globalEvent.teamId, o.teamId))
  if (o.scope === "public") conds.push(eq(globalEvent.visibility, "public"))
  if (o.from) conds.push(gte(globalEvent.endDate, o.from))
  if (o.to) conds.push(lte(globalEvent.startDate, o.to))
  // Con varias etiquetas basta que tenga alguna (igual que los filtros de la biblioteca)
  if (o.tags.length) conds.push(sql`${globalEvent.tags} && ARRAY[${sql.join(o.tags.map((t) => sql`${t}`), sql`, `)}]::text[]`)
  const enrolled = sql<number>`(select count(*)::int from ${globalEventEnrollment} e where e.event_id = ${globalEvent.id} and e.team_id = ${o.teamId})`
  return db
    .select({
      id: globalEvent.id,
      name: globalEvent.name,
      startDate: globalEvent.startDate,
      endDate: globalEvent.endDate,
      visibility: globalEvent.visibility,
      tags: globalEvent.tags,
      imageThumbDataUrl: globalEvent.imageThumbDataUrl,
      teamId: globalEvent.teamId,
      teamName: team.name,
      authorName: user.name,
      enrolledCount: enrolled,
    })
    .from(globalEvent)
    .innerJoin(team, eq(team.id, globalEvent.teamId))
    .innerJoin(user, eq(user.id, globalEvent.createdBy))
    .where(and(...conds))
    .orderBy(o.when === "past" ? desc(globalEvent.startDate) : asc(globalEvent.startDate), asc(globalEvent.name))
    .limit(o.limit)
}

/** Detalle completo; `enrolledAthleteIds` solo con los atletas del equipo que consulta. */
export async function getEventDetail(teamId: string, eventId: string) {
  const [row] = await db
    .select({ event: globalEvent, teamName: team.name, authorName: user.name })
    .from(globalEvent)
    .innerJoin(team, eq(team.id, globalEvent.teamId))
    .innerJoin(user, eq(user.id, globalEvent.createdBy))
    .where(and(eq(globalEvent.id, eventId), visibleToTeam(teamId)))
    .limit(1)
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Evento no encontrado" })
  const enrolled = await db
    .select({ athleteId: globalEventEnrollment.athleteId })
    .from(globalEventEnrollment)
    .where(and(eq(globalEventEnrollment.eventId, eventId), eq(globalEventEnrollment.teamId, teamId)))
  const { event } = row
  return {
    id: event.id,
    name: event.name,
    description: event.description,
    startDate: event.startDate,
    endDate: event.endDate,
    visibility: event.visibility,
    athleteId: event.athleteId,
    tags: event.tags,
    imageDataUrl: event.imageDataUrl,
    imageThumbDataUrl: event.imageThumbDataUrl,
    teamId: event.teamId,
    teamName: row.teamName,
    authorName: row.authorName,
    isOwnerTeam: event.teamId === teamId,
    enrolledAthleteIds: enrolled.map((e) => e.athleteId),
  }
}

/** Inscripciones de los atletas del equipo que caen en [from, to] (para pintarlas en el calendario). */
export async function teamEnrollmentsInRange(teamId: string, from: string, to: string) {
  return db
    .select({
      eventId: globalEvent.id,
      athleteId: globalEventEnrollment.athleteId,
      name: globalEvent.name,
      startDate: globalEvent.startDate,
      endDate: globalEvent.endDate,
      tags: globalEvent.tags,
    })
    .from(globalEventEnrollment)
    .innerJoin(globalEvent, eq(globalEvent.id, globalEventEnrollment.eventId))
    .where(and(eq(globalEventEnrollment.teamId, teamId), lte(globalEvent.startDate, to), gte(globalEvent.endDate, from)))
    .orderBy(asc(globalEvent.startDate), asc(globalEvent.name))
}

export async function enrollAthletes(event: Pick<EventRow, "id" | "visibility" | "athleteId">, teamId: string, athleteIds: string[], enrolledBy: string) {
  if (event.visibility === "athlete" && athleteIds.some((a) => a !== event.athleteId)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Este evento es solo para un atleta" })
  }
  if (athleteIds.length === 0) return
  await db
    .insert(globalEventEnrollment)
    .values(athleteIds.map((athleteId) => ({ eventId: event.id, athleteId, teamId, enrolledBy })))
    .onConflictDoNothing()
}

export async function unenrollAthletes(event: Pick<EventRow, "id" | "visibility" | "athleteId">, teamId: string, athleteIds: string[]) {
  // En un evento para un solo atleta la inscripción es parte del evento: se cambia el evento, no se quita
  if (event.visibility === "athlete" && athleteIds.includes(event.athleteId ?? "")) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "El atleta de un evento privado no se puede desinscribir; borra el evento" })
  }
  if (athleteIds.length === 0) return
  await db
    .delete(globalEventEnrollment)
    .where(and(eq(globalEventEnrollment.eventId, event.id), eq(globalEventEnrollment.teamId, teamId), inArray(globalEventEnrollment.athleteId, athleteIds)))
}

/** Al volver privado un evento, las inscripciones de otros equipos ya no lo pueden ver: se retiran. */
export async function dropForeignEnrollments(eventId: string, ownerTeamId: string) {
  await db.delete(globalEventEnrollment).where(and(eq(globalEventEnrollment.eventId, eventId), ne(globalEventEnrollment.teamId, ownerTeamId)))
}
