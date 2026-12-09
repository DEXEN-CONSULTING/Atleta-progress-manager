import { DEFAULT_ZONE_COUNT, defaultZoneTemplate, ZoneTemplateError } from "@atleta/endurance"
import { TRPCError } from "@trpc/server"
import { z } from "zod"
import {
  athleteZonesBaseSchema,
  validateZonesForDiscipline,
  effectiveFromSchema,
  zoneDisciplineSchema,
  zoneReferenceSchema,
  ZONE_DISCIPLINES,
} from "../services/athlete-zones-schema"
import { aiymInputBaseSchema, buildAiymZoneSet } from "../services/athlete-zones-aiym"
import { getEffectiveZones, listZoneVersions, saveZoneSet } from "../services/athlete-zones"
import { todayUtc } from "../services/session-assign"
import { assertSportEnabled, isSportEnabled } from "../lib/sports"
import { enduranceProcedure, router } from "../trpc"
import { db } from "@atleta/db/client"
import { team } from "@atleta/db/schema"
import { eq } from "drizzle-orm"
import { assertAthleteInTeam, assertCanReadAthlete, assertCoach } from "./teams"

// Zonas por atleta (requiere deportes de resistencia). Escribe el coach; lee el coach del equipo o el propio atleta.
const athleteScope = z.object({ teamId: z.string().uuid(), athleteId: z.string().min(1) })

/** Solo los equipos con método AIYM usan el generador por anclas (D60). */
async function assertAiymTeam(teamId: string) {
  const [row] = await db.select({ zoneMethod: team.zoneMethod }).from(team).where(eq(team.id, teamId)).limit(1)
  if (row?.zoneMethod !== "aiym") throw new TRPCError({ code: "BAD_REQUEST", message: "El equipo no usa el método AIYM de zonas: actívalo en Ajustes del equipo" })
}

export const zonesRouter = router({
  get: enduranceProcedure
    .input(athleteScope.extend({ discipline: zoneDisciplineSchema, date: effectiveFromSchema.optional() }))
    .query(async ({ ctx, input }) => {
      assertSportEnabled(input.discipline)
      await assertCanReadAthlete(ctx.session.user.id, input.teamId, input.athleteId)
      return getEffectiveZones(input.athleteId, input.teamId, input.discipline, input.date ?? todayUtc())
    }),

  list: enduranceProcedure
    .input(athleteScope)
    .query(async ({ ctx, input }) => {
      await assertCanReadAthlete(ctx.session.user.id, input.teamId, input.athleteId)
      const today = todayUtc()
      const current = await Promise.all(ZONE_DISCIPLINES.filter(isSportEnabled).map((d) => getEffectiveZones(input.athleteId, input.teamId, d, today)))
      return {
        current: current.filter((c) => c !== null),
        history: (await listZoneVersions(input.athleteId, input.teamId)).filter((v) => isSportEnabled(v.discipline)),
      }
    }),

  set: enduranceProcedure
    .input(
      athleteZonesBaseSchema
        .extend({ teamId: z.string().uuid(), athleteId: z.string().min(1) })
        .superRefine((v, ctx) => validateZonesForDiscipline(v.discipline, v.zones, ctx)),
    )
    .mutation(async ({ ctx, input }) => {
      assertSportEnabled(input.discipline)
      await assertCoach(ctx.session.user.id, input.teamId)
      await assertAthleteInTeam(input.athleteId, input.teamId)
      return saveZoneSet({
        teamId: input.teamId,
        athleteId: input.athleteId,
        discipline: input.discipline,
        zones: input.zones,
        reference: input.reference,
        effectiveFrom: input.effectiveFrom ?? todayUtc(),
        createdBy: ctx.session.user.id,
      })
    }),

  // Plantilla por defecto (pura): no guarda nada; el coach la revisa y la guarda con `set`
  template: enduranceProcedure
    .input(
      z.object({
        discipline: zoneDisciplineSchema,
        reference: zoneReferenceSchema,
        zoneCount: z.union([z.literal(10), z.literal(8), z.literal(7), z.literal(5)]).default(DEFAULT_ZONE_COUNT),
      }),
    )
    .query(({ input }) => {
      assertSportEnabled(input.discipline)
      try {
        return defaultZoneTemplate(input.discipline, input.reference, input.zoneCount)
      } catch (e) {
        if (e instanceof ZoneTemplateError) throw new TRPCError({ code: "BAD_REQUEST", message: e.message })
        throw e
      }
    }),

  // Método AIYM (equipos con `zoneMethod = aiym`): propone las zonas desde las anclas Z2/Z4/Z6 sin guardar
  aiymPropose: enduranceProcedure
    .input(aiymInputBaseSchema.extend({ teamId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      assertSportEnabled(input.discipline)
      await assertCoach(ctx.session.user.id, input.teamId)
      await assertAiymTeam(input.teamId)
      const { teamId: _t, ...aiym } = input
      const { zones, zoneCount, warnings } = buildAiymZoneSet(aiym)
      return { zones, zoneCount, warnings }
    }),

  // Genera con el método AIYM y guarda como versión nueva (append-only, D25; el mismo día reemplaza)
  aiymSave: enduranceProcedure
    .input(aiymInputBaseSchema.extend({ teamId: z.string().uuid(), athleteId: z.string().min(1), effectiveFrom: effectiveFromSchema.optional() }))
    .mutation(async ({ ctx, input }) => {
      assertSportEnabled(input.discipline)
      await assertCoach(ctx.session.user.id, input.teamId)
      await assertAiymTeam(input.teamId)
      await assertAthleteInTeam(input.athleteId, input.teamId)
      const { teamId, athleteId, effectiveFrom, ...aiym } = input
      const { zones, warnings, reference } = buildAiymZoneSet(aiym)
      const saved = await saveZoneSet({ teamId, athleteId, discipline: aiym.discipline, zones, reference, effectiveFrom: effectiveFrom ?? todayUtc(), createdBy: ctx.session.user.id })
      return { ...saved, warnings }
    }),
})
