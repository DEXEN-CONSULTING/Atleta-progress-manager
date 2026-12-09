import { db } from "@atleta/db/client"
import { globalEvent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { MAX_TEAM_RANGE_DAYS, rangeDays } from "../services/team-calendar"
import { effectiveFromSchema } from "../services/athlete-zones-schema"
import { eventFieldsError, eventFieldsSchema, normalizeTags } from "../services/global-event-rules"
import {
  assertOwnerTeam, dropForeignEnrollments, enrollAthletes, getEventDetail, listEvents, loadVisibleEvent, teamEnrollmentsInRange, unenrollAthletes,
} from "../services/global-events"
import { featureProcedure, router } from "../trpc"
import { assertAthleteInTeam, assertCoach } from "./teams"

// Eventos globales (flag `events`): los crea cualquier coach, los ven los demás según su visibilidad y cada coach
// inscribe a SUS atletas. Todo es del coach: el atleta aún no los ve (la app móvil queda para después).
const teamScope = z.object({ teamId: z.string().uuid() })
const eventScope = teamScope.extend({ eventId: z.string().uuid() })
const athleteIds = z.array(z.string().min(1)).min(1).max(200)

const badRequest = (message: string) => new TRPCError({ code: "BAD_REQUEST", message })

export const globalEventsRouter = router({
  list: featureProcedure("events")
    .input(
      teamScope.extend({
        query: z.string().trim().max(120).optional(),
        when: z.enum(["upcoming", "past", "all"]).default("upcoming"),
        scope: z.enum(["all", "mine", "public"]).default("all"),
        tags: z.array(z.string().trim().min(1).max(30)).max(12).default([]),
        from: effectiveFromSchema.optional(),
        to: effectiveFromSchema.optional(),
        // "Hoy" del navegador: el servidor corre en UTC y el día del coach puede ser otro
        localDate: effectiveFromSchema,
        limit: z.number().int().min(1).max(200).default(100),
      }),
    )
    .query(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      return listEvents({
        teamId: input.teamId, query: input.query || undefined, when: input.when, today: input.localDate, scope: input.scope,
        tags: normalizeTags(input.tags), from: input.from, to: input.to, limit: input.limit,
      })
    }),

  get: featureProcedure("events")
    .input(eventScope)
    .query(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      return getEventDetail(input.teamId, input.eventId)
    }),

  create: featureProcedure("events")
    .input(teamScope.extend(eventFieldsSchema.shape))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      await assertCoach(userId, input.teamId)
      const { teamId, ...fields } = input
      const error = eventFieldsError(fields)
      if (error) throw badRequest(error)
      if (fields.athleteId) await assertAthleteInTeam(fields.athleteId, teamId)
      const [row] = await db
        .insert(globalEvent)
        .values({
          teamId, createdBy: userId, name: fields.name, description: fields.description || null,
          startDate: fields.startDate, endDate: fields.endDate, visibility: fields.visibility, athleteId: fields.athleteId ?? null,
          tags: fields.tags, imageThumbDataUrl: fields.imageThumbDataUrl ?? null, imageDataUrl: fields.imageDataUrl ?? null,
        })
        .returning({ id: globalEvent.id })
      // El atleta de un evento privado queda inscrito desde el principio
      if (fields.athleteId) await enrollAthletes({ id: row!.id, visibility: fields.visibility, athleteId: fields.athleteId }, teamId, [fields.athleteId], userId)
      return { id: row!.id }
    }),

  // Parcial: lo que no se envía no cambia; `description`, `athleteId` e imágenes aceptan null para borrarse
  update: featureProcedure("events")
    .input(eventScope.extend(eventFieldsSchema.partial().shape))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      await assertCoach(userId, input.teamId)
      const current = await loadVisibleEvent(input.teamId, input.eventId)
      assertOwnerTeam(current, input.teamId)
      const { teamId, eventId, ...patch } = input
      const next = {
        name: patch.name ?? current.name,
        description: patch.description === undefined ? current.description : patch.description || null,
        startDate: patch.startDate ?? current.startDate,
        endDate: patch.endDate ?? current.endDate,
        visibility: patch.visibility ?? current.visibility,
        athleteId: patch.athleteId === undefined ? (patch.visibility && patch.visibility !== "athlete" ? null : current.athleteId) : patch.athleteId,
        tags: patch.tags ?? current.tags,
        imageThumbDataUrl: patch.imageThumbDataUrl === undefined ? current.imageThumbDataUrl : patch.imageThumbDataUrl,
        imageDataUrl: patch.imageDataUrl === undefined ? current.imageDataUrl : patch.imageDataUrl,
      }
      const error = eventFieldsError(next)
      if (error) throw badRequest(error)
      if (next.athleteId && next.athleteId !== current.athleteId) await assertAthleteInTeam(next.athleteId, teamId)
      await db.update(globalEvent).set({ ...next, updatedAt: new Date() }).where(and(eq(globalEvent.id, eventId), eq(globalEvent.teamId, teamId)))
      if (next.visibility !== "public") await dropForeignEnrollments(eventId, teamId)
      if (next.visibility === "athlete" && next.athleteId) {
        await enrollAthletes({ id: eventId, visibility: "athlete", athleteId: next.athleteId }, teamId, [next.athleteId], userId)
      }
      return { id: eventId }
    }),

  // Borra el evento y, en cascada, las inscripciones de todos los equipos
  delete: featureProcedure("events")
    .input(eventScope)
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const current = await loadVisibleEvent(input.teamId, input.eventId)
      assertOwnerTeam(current, input.teamId)
      await db.delete(globalEvent).where(eq(globalEvent.id, input.eventId))
      return { ok: true as const }
    }),

  // Inscribe atletas del equipo del coach (idempotente: los ya inscritos se ignoran)
  enroll: featureProcedure("events")
    .input(eventScope.extend({ athleteIds }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const event = await loadVisibleEvent(input.teamId, input.eventId)
      const ids = [...new Set(input.athleteIds)]
      for (const id of ids) await assertAthleteInTeam(id, input.teamId)
      await enrollAthletes(event, input.teamId, ids, ctx.session.user.id)
      return { ok: true as const }
    }),

  unenroll: featureProcedure("events")
    .input(eventScope.extend({ athleteIds }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const event = await loadVisibleEvent(input.teamId, input.eventId)
      await unenrollAthletes(event, input.teamId, [...new Set(input.athleteIds)])
      return { ok: true as const }
    }),

  // Para el calendario del equipo: inscripciones de los atletas del equipo que caen en el rango
  teamRange: featureProcedure("events")
    .input(teamScope.extend({ from: effectiveFromSchema, to: effectiveFromSchema }))
    .query(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const days = rangeDays(input.from, input.to)
      if (days < 1 || days > MAX_TEAM_RANGE_DAYS) throw badRequest(`El rango debe ser de 1 a ${MAX_TEAM_RANGE_DAYS} días`)
      return teamEnrollmentsInRange(input.teamId, input.from, input.to)
    }),
})
