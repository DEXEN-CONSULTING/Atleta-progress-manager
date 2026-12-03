// Modelo de carga del equipo (V45–V47): validación y reinterpolación puras, sin base de datos.
// `validateLoadModelInput` está aislada para sustituirla por `validateLoadModel` de @atleta/endurance.
import { z } from "zod"
import { effectiveFromSchema } from "./athlete-zones-schema"

export const LOAD_ZONE_COUNTS = [5, 7, 8] as const
export type LoadZoneCount = (typeof LOAD_ZONE_COUNTS)[number]
/** Puntaje por zona: 0 < p ≤ 50. Factor por disciplina: 0 < f ≤ 2. */
export const MAX_ZONE_SCORE = 50
export const MAX_DISCIPLINE_FACTOR = 2

export const zoneCountSchema = z.union([z.literal(5), z.literal(7), z.literal(8)])
export const loadMethodSchema = z.enum(["eco", "srpe"])
const factor = z.number().gt(0).lte(MAX_DISCIPLINE_FACTOR)
export const disciplineFactorsSchema = z.object({ swim: factor, bike: factor, run: factor }).strict()

export const loadModelBaseSchema = z
  .object({
    method: loadMethodSchema,
    zoneCount: zoneCountSchema,
    zoneScores: z.array(z.number().gt(0).lte(MAX_ZONE_SCORE)).min(1).max(8),
    disciplineFactors: disciplineFactorsSchema,
    effectiveFrom: effectiveFromSchema.optional(),
  })
  .strict()

export type LoadModelInput = z.infer<typeof loadModelBaseSchema>

/** Reglas cruzadas: longitud = zoneCount y puntajes no decrecientes. */
export function validateLoadModelInput(v: { zoneCount: number; zoneScores: number[] }, ctx: z.RefinementCtx) {
  if (v.zoneScores.length !== v.zoneCount) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["zoneScores"], message: `Se esperan ${v.zoneCount} puntajes (uno por zona)` })
    return
  }
  for (let i = 1; i < v.zoneScores.length; i++) {
    if (v.zoneScores[i]! < v.zoneScores[i - 1]!) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["zoneScores", i], message: "Los puntajes no pueden decrecer de una zona a la siguiente" })
      return
    }
  }
}

export const loadModelInputSchema = loadModelBaseSchema.superRefine(validateLoadModelInput)

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Reinterpola la curva de puntajes a otro nº de zonas por posición relativa (zona 1 → zona 1, última → última,
 * lineal entre medias). Conserva el rango (0, 50] y el orden no decreciente.
 */
export function reinterpolateScores(scores: number[], newCount: number): number[] {
  const n = scores.length
  if (n === 0 || newCount < 1) return []
  if (n === 1) return Array.from({ length: newCount }, () => scores[0]!)
  if (newCount === 1) return [scores[0]!]
  return Array.from({ length: newCount }, (_, j) => {
    const pos = (j * (n - 1)) / (newCount - 1)
    const lo = Math.floor(pos)
    const hi = Math.min(lo + 1, n - 1)
    const frac = pos - lo
    return round2(scores[lo]! + (scores[hi]! - scores[lo]!) * frac)
  })
}

/** De las versiones, la de `effectiveFrom` más reciente que no supera `date` (misma regla que las zonas). */
export function pickEffectiveLoadModel<T extends { effectiveFrom: string }>(versions: T[], date: string): T | null {
  let best: T | null = null
  for (const v of versions) {
    if (v.effectiveFrom <= date && (best === null || v.effectiveFrom > best.effectiveFrom)) best = v
  }
  return best
}
