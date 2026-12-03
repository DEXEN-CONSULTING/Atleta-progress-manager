import { TRPCError } from "@trpc/server"
import { z } from "zod"
import { effectiveFromSchema } from "../services/athlete-zones-schema"
import { getEffectiveLoadModel, listLoadModelVersions, saveLoadModel, zoneChangeImpact } from "../services/load-model"
import { loadModelBaseSchema, reinterpolateScores, validateLoadModelInput, zoneCountSchema } from "../services/load-model-schema"
import { todayUtc } from "../services/session-assign"
import { featureProcedure, router } from "../trpc"
import { assertCoach, assertMember } from "./teams"

// Modelo de carga del equipo (flag `endurance`). Escribe el coach; cualquier miembro del equipo puede leer.
const teamScope = z.object({ teamId: z.string().uuid() })

export const loadModelRouter = router({
  // Versión vigente a `date` (hoy por defecto) + lista de versiones. Sin filas: sRPE (V12).
  get: featureProcedure("endurance")
    .input(teamScope.extend({ date: effectiveFromSchema.optional() }))
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId)
      const [model, versions] = await Promise.all([
        getEffectiveLoadModel(input.teamId, input.date ?? todayUtc()),
        listLoadModelVersions(input.teamId),
      ])
      return { method: model?.method ?? ("srpe" as const), model, versions }
    }),

  set: featureProcedure("endurance")
    .input(
      loadModelBaseSchema
        .extend({ teamId: z.string().uuid() })
        .superRefine((v, ctx) => validateLoadModelInput(v, ctx)),
    )
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      return saveLoadModel({ ...input, effectiveFrom: input.effectiveFrom ?? todayUtc(), createdBy: ctx.session.user.id })
    }),

  // Impacto de cambiar el nº de zonas (solo lectura): atletas con otro nº de zonas y puntajes reinterpolados
  previewZoneChange: featureProcedure("endurance")
    .input(teamScope.extend({ zoneCount: zoneCountSchema }))
    .query(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const today = todayUtc()
      const current = await getEffectiveLoadModel(input.teamId, today)
      return {
        currentZoneCount: current?.zoneCount ?? null,
        newZoneCount: input.zoneCount,
        reinterpolatedScores: current ? reinterpolateScores(current.zoneScores, input.zoneCount) : null,
        affectedAthletes: await zoneChangeImpact(input.teamId, input.zoneCount, today),
      }
    }),

  // Confirma el cambio de nº de zonas: versión nueva con puntajes reinterpolados. No toca athlete_zone_set (V46)
  remap: featureProcedure("endurance")
    .input(teamScope.extend({ zoneCount: zoneCountSchema, effectiveFrom: effectiveFromSchema.optional() }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const effectiveFrom = input.effectiveFrom ?? todayUtc()
      const current = await getEffectiveLoadModel(input.teamId, effectiveFrom)
      if (!current) throw new TRPCError({ code: "BAD_REQUEST", message: "El equipo no tiene modelo de carga que reinterpolar" })
      if (current.zoneCount === input.zoneCount) throw new TRPCError({ code: "BAD_REQUEST", message: "El modelo ya tiene ese nº de zonas" })
      return saveLoadModel({
        teamId: input.teamId,
        method: current.method,
        zoneCount: input.zoneCount,
        zoneScores: reinterpolateScores(current.zoneScores, input.zoneCount),
        disciplineFactors: current.disciplineFactors,
        effectiveFrom,
        createdBy: ctx.session.user.id,
      })
    }),
})
