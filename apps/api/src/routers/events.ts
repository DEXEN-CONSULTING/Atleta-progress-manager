import { db } from "@atleta/db/client"
import { teamEvent } from "@atleta/db/schema"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { isCoachOf } from "./season-access"
import { assignEvent, listTeamEvents, loadSeason, loadTeamEvent, unassignEvent } from "../services/seasons"
import { EVENT_PRIORITIES, eventBaseSchema, isoDate } from "../services/season-rules"
import { featureProcedure, router } from "../trpc"
import { assertAthleteInTeam, assertCoach } from "./teams"

// Competencias del equipo y su prioridad A/B/C por temporada (flag `seasons`).
// El evento es del equipo; la prioridad es del atleta (season_event). Escribe el coach.
const teamScope = z.object({ teamId: z.string().uuid() })
const eventScope = teamScope.extend({ eventId: z.string().uuid() })
const priority = z.enum(EVENT_PRIORITIES)

export const eventsRouter = router({
  // Coach: todas las competencias con los atletas que van. Atleta: solo las de sus temporadas.
  list: featureProcedure("seasons")
    .input(teamScope.extend({ from: isoDate.optional(), to: isoDate.optional() }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      const coach = await isCoachOf(userId, input.teamId)
      return listTeamEvents(input.teamId, { from: input.from, to: input.to, onlyAthleteId: coach ? undefined : userId })
    }),

  create: featureProcedure("seasons")
    .input(teamScope.extend(eventBaseSchema.shape))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const [row] = await db.insert(teamEvent).values({ ...input, createdBy: ctx.session.user.id }).returning()
      return row!
    }),

  update: featureProcedure("seasons")
    .input(eventScope.extend(eventBaseSchema.partial().shape))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      await loadTeamEvent(input.teamId, input.eventId)
      const { teamId, eventId, ...patch } = input
      if (Object.keys(patch).length === 0) return loadTeamEvent(teamId, eventId)
      const [row] = await db.update(teamEvent).set(patch).where(and(eq(teamEvent.id, eventId), eq(teamEvent.teamId, teamId))).returning()
      return row!
    }),

  // Borra la competencia y, en cascada, su asignación a las temporadas
  delete: featureProcedure("seasons")
    .input(eventScope)
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      await loadTeamEvent(input.teamId, input.eventId)
      await db.delete(teamEvent).where(eq(teamEvent.id, input.eventId))
      return { ok: true as const }
    }),

  // Asigna la competencia a la temporada de un atleta con prioridad (o cambia la prioridad). Una sola A por temporada.
  assign: featureProcedure("seasons")
    .input(eventScope.extend({ seasonId: z.string().uuid(), priority }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const s = await loadSeason(input.teamId, input.seasonId)
      await assertAthleteInTeam(s.athleteId, input.teamId)
      await loadTeamEvent(input.teamId, input.eventId)
      return assignEvent(input.seasonId, input.eventId, input.priority)
    }),

  unassign: featureProcedure("seasons")
    .input(eventScope.extend({ seasonId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      await loadSeason(input.teamId, input.seasonId)
      await loadTeamEvent(input.teamId, input.eventId)
      return unassignEvent(input.seasonId, input.eventId)
    }),
})
