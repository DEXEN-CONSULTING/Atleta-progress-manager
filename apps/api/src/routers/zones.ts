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
import { getEffectiveZones, listZoneVersions, saveZoneSet } from "../services/athlete-zones"
import { todayUtc } from "../services/session-assign"
import { featureProcedure, router } from "../trpc"
import { assertAthleteInTeam, assertCoach, assertMember } from "./teams"

// Zonas por atleta (flag `endurance`). Escribe el coach; lee el coach del equipo o el propio atleta.
const athleteScope = z.object({ teamId: z.string().uuid(), athleteId: z.string().min(1) })

/** Lectura: el atleta lee las suyas (basta ser miembro); cualquier otra lectura es de coach. */
async function assertCanRead(userId: string, teamId: string, athleteId: string) {
  if (userId === athleteId) await assertMember(userId, teamId)
  else await assertCoach(userId, teamId)
  await assertAthleteInTeam(athleteId, teamId)
}

export const zonesRouter = router({
  get: featureProcedure("endurance")
    .input(athleteScope.extend({ discipline: zoneDisciplineSchema, date: effectiveFromSchema.optional() }))
    .query(async ({ ctx, input }) => {
      await assertCanRead(ctx.session.user.id, input.teamId, input.athleteId)
      return getEffectiveZones(input.athleteId, input.teamId, input.discipline, input.date ?? todayUtc())
    }),

  list: featureProcedure("endurance")
    .input(athleteScope)
    .query(async ({ ctx, input }) => {
      await assertCanRead(ctx.session.user.id, input.teamId, input.athleteId)
      const today = todayUtc()
      const current = await Promise.all(ZONE_DISCIPLINES.map((d) => getEffectiveZones(input.athleteId, input.teamId, d, today)))
      return {
        current: current.filter((c) => c !== null),
        history: await listZoneVersions(input.athleteId, input.teamId),
      }
    }),

  set: featureProcedure("endurance")
    .input(
      athleteZonesBaseSchema
        .extend({ teamId: z.string().uuid(), athleteId: z.string().min(1) })
        .superRefine((v, ctx) => validateZonesForDiscipline(v.discipline, v.zones, ctx)),
    )
    .mutation(async ({ ctx, input }) => {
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
  template: featureProcedure("endurance")
    .input(
      z.object({
        discipline: zoneDisciplineSchema,
        reference: zoneReferenceSchema,
        zoneCount: z.union([z.literal(8), z.literal(7), z.literal(5)]).default(DEFAULT_ZONE_COUNT),
      }),
    )
    .query(({ input }) => {
      try {
        return defaultZoneTemplate(input.discipline, input.reference, input.zoneCount)
      } catch (e) {
        if (e instanceof ZoneTemplateError) throw new TRPCError({ code: "BAD_REQUEST", message: e.message })
        throw e
      }
    }),
})
