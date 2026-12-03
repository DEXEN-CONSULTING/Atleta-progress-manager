import { TRPCError } from "@trpc/server"
import { z } from "zod"
import { assertCoachOrSelf, isCoachOf } from "./season-access"
import { createSeason, getSeasonDetail, loadSeason, removePhase, replacePhases, updateSeason, upsertPhase } from "../services/seasons"
import { MAX_PHASES, phaseInputSchema, seasonBaseSchema, seasonDatesError } from "../services/season-rules"
import { db } from "@atleta/db/client"
import { season } from "@atleta/db/schema"
import { and, asc, desc, eq } from "drizzle-orm"
import { featureProcedure, router } from "../trpc"
import { assertAthleteInTeam, assertCoach, assertMember } from "./teams"

// Temporada por atleta (flag `seasons`). Escribe el coach; el atleta solo lee la suya.
const teamScope = z.object({ teamId: z.string().uuid() })
const seasonScope = teamScope.extend({ seasonId: z.string().uuid() })

const withDates = <T extends { startDate?: string; endDate?: string }>(v: T, ctx: z.RefinementCtx) => {
  if (v.startDate && v.endDate) {
    const msg = seasonDatesError(v.startDate, v.endDate)
    if (msg) ctx.addIssue({ code: "custom", path: ["endDate"], message: msg })
  }
}

export const seasonsRouter = router({
  list: featureProcedure("seasons")
    .input(teamScope.extend({ athleteId: z.string().min(1).optional(), status: z.enum(["draft", "active", "archived"]).optional() }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      const coach = await isCoachOf(userId, input.teamId)
      // El atleta solo ve lo suyo, aunque pida otro atleta
      const athleteId = coach ? input.athleteId : userId
      if (!coach && input.athleteId && input.athleteId !== userId) throw new TRPCError({ code: "FORBIDDEN" })
      const conds = [eq(season.teamId, input.teamId)]
      if (athleteId) conds.push(eq(season.athleteId, athleteId))
      if (input.status) conds.push(eq(season.status, input.status))
      return db.select().from(season).where(and(...conds)).orderBy(desc(season.startDate), asc(season.name))
    }),

  get: featureProcedure("seasons")
    .input(seasonScope)
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId) // antes de buscar: no revela temporadas de otros equipos
      const s = await loadSeason(input.teamId, input.seasonId)
      await assertCoachOrSelf(ctx.session.user.id, input.teamId, s.athleteId)
      return getSeasonDetail(s)
    }),

  create: featureProcedure("seasons")
    .input(
      teamScope
        .extend({ athleteId: z.string().min(1), phases: z.array(phaseInputSchema).max(MAX_PHASES).default([]) })
        .extend(seasonBaseSchema.shape)
        .superRefine(withDates),
    )
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      await assertAthleteInTeam(input.athleteId, input.teamId)
      const created = await createSeason({ ...input, createdBy: ctx.session.user.id })
      return getSeasonDetail(created)
    }),

  update: featureProcedure("seasons")
    .input(
      seasonScope
        .extend({
          name: seasonBaseSchema.shape.name.optional(),
          startDate: seasonBaseSchema.shape.startDate.optional(),
          endDate: seasonBaseSchema.shape.endDate.optional(),
          status: z.enum(["draft", "active", "archived"]).optional(),
        })
        .superRefine(withDates),
    )
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const current = await loadSeason(input.teamId, input.seasonId)
      const { teamId: _t, seasonId: _s, ...patch } = input
      const start = patch.startDate ?? current.startDate
      const end = patch.endDate ?? current.endDate
      const msg = seasonDatesError(start, end)
      if (msg) throw new TRPCError({ code: "BAD_REQUEST", message: msg })
      return updateSeason(current, patch)
    }),

  archive: featureProcedure("seasons")
    .input(seasonScope)
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const current = await loadSeason(input.teamId, input.seasonId)
      return updateSeason(current, { status: "archived" })
    }),

  // Reemplaza todas las fases (sin traslape y dentro de la temporada); se guardan ordenadas por fecha
  setPhases: featureProcedure("seasons")
    .input(seasonScope.extend({ phases: z.array(phaseInputSchema).max(MAX_PHASES) }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      return replacePhases(await loadSeason(input.teamId, input.seasonId), input.phases)
    }),

  // Agrega una fase, o modifica la de `phaseId`
  upsertPhase: featureProcedure("seasons")
    .input(seasonScope.extend({ phaseId: z.string().uuid().optional(), phase: phaseInputSchema }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      return upsertPhase(await loadSeason(input.teamId, input.seasonId), input.phase, input.phaseId)
    }),

  removePhase: featureProcedure("seasons")
    .input(seasonScope.extend({ phaseId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      return removePhase(await loadSeason(input.teamId, input.seasonId), input.phaseId)
    }),
})
