// Modelo de carga del equipo (V45–V47): validación y reinterpolación puras, sin base de datos.
import { validateLoadModel, type LoadModel } from "@atleta/endurance"
import { z } from "zod"
import { effectiveFromSchema } from "./athlete-zones-schema"

export const LOAD_ZONE_COUNTS = [5, 7, 8, 10] as const
export type LoadZoneCount = (typeof LOAD_ZONE_COUNTS)[number]
/** Puntaje por zona: 0 < p ≤ 50. Factor por disciplina: 0 < f ≤ 2. */
export const MAX_ZONE_SCORE = 50
export const MAX_DISCIPLINE_FACTOR = 2

export const zoneCountSchema = z.union([z.literal(5), z.literal(7), z.literal(8), z.literal(10)])
export const loadMethodSchema = z.enum(["eco", "srpe"])
const factor = z.number().gt(0).lte(MAX_DISCIPLINE_FACTOR)
export const disciplineFactorsSchema = z.object({ swim: factor, bike: factor, run: factor }).strict()

export const loadModelBaseSchema = z
  .object({
    method: loadMethodSchema,
    zoneCount: zoneCountSchema,
    zoneScores: z.array(z.number().gt(0).lte(MAX_ZONE_SCORE)).min(1).max(10),
    disciplineFactors: disciplineFactorsSchema,
    effectiveFrom: effectiveFromSchema.optional(),
  })
  .strict()

export type LoadModelInput = z.infer<typeof loadModelBaseSchema>

/** Reglas cruzadas (longitud = zoneCount, puntajes no decrecientes) delegadas en `validateLoadModel` de @atleta/endurance. */
export function validateLoadModelInput(v: Omit<LoadModel, "effectiveFrom"> & { effectiveFrom?: string }, ctx: z.RefinementCtx) {
  const issues = validateLoadModel({ ...v, effectiveFrom: v.effectiveFrom ?? "" })
  if (issues.some((i) => i.path === "zoneScores")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["zoneScores"], message: `Se esperan ${v.zoneCount} puntajes (uno por zona)` })
    return
  }
  const dec = issues.find((i) => i.path.startsWith("zoneScores."))
  if (dec) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["zoneScores", Number(dec.path.split(".")[1])], message: "Los puntajes no pueden decrecer de una zona a la siguiente" })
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
