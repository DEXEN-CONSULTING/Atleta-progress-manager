import type { EnduranceEstimate } from "./estimate"
import { ZONE_COUNTS, type ZoneCount } from "./zones"

/** Versión de modelo de carga del equipo (modelo-datos §2.1). Se versiona por `effectiveFrom` (V45–V47). */
export type LoadModel = {
  method: "eco" | "srpe"
  zoneCount: ZoneCount
  /** Puntos ECO por minuto en cada zona; `zoneScores[zona - 1]`. Longitud = `zoneCount`. */
  zoneScores: number[]
  /** Multiplicador por disciplina de resistencia. La fuerza no tiene factor: no suma ECOs. */
  disciplineFactors: { swim: number; bike: number; run: number }
  /** Fecha (YYYY-MM-DD) desde la que rige la versión. */
  effectiveFrom: string
}

/**
 * Resultado de `eco`. `null` significa "no hay ECOs": el llamador cae a sRPE (V12).
 * - `estimated`: true si alguna zona superó `zoneCount` (se usó el último puntaje) o si la estimación de
 *   entrada ya era aproximada (ritmos por defecto).
 */
export type EcoResult = {
  total: number
  /** Solo la disciplina del estimado (un estimado es de un solo contenido). */
  byDiscipline?: Partial<Record<"swim" | "bike" | "run", number>>
  estimated: boolean
  /** Zonas fuera de la tabla del modelo (se puntuaron con la última). */
  outOfTableZones: number[]
  /** Minutos de trabajo sin zona: no suman ECOs. */
  unzonedMinutes: number
}

/**
 * ECO = Σ minutos_en_zona × zoneScores[zona-1] × disciplineFactors[disciplina].
 * Devuelve `null` si no hay modelo, si el método es 'srpe' o si la tabla es inválida (el llamador usa sRPE).
 * Fuerza (o cualquier disciplina sin factor) no suma ni falla: total 0.
 */
export function eco(estimate: EnduranceEstimate, model: LoadModel | null | undefined): EcoResult | null {
  if (!model || model.method !== "eco" || model.zoneScores.length === 0) return null
  const factors = model.disciplineFactors as Record<string, number | undefined>
  const factor = factors[estimate.discipline as string]
  const unzonedMinutes = estimate.unzoned.seconds / 60
  const out: EcoResult = { total: 0, estimated: estimate.estimated, outOfTableZones: [], unzonedMinutes }
  if (factor === undefined) return out
  const last = model.zoneScores[model.zoneScores.length - 1]!
  let total = 0
  for (const [key, vol] of Object.entries(estimate.byZone)) {
    const zone = Number(key)
    const inTable = zone >= 1 && zone <= model.zoneCount && zone <= model.zoneScores.length
    const score = inTable ? model.zoneScores[zone - 1]! : last
    if (!inTable) {
      out.estimated = true
      out.outOfTableZones.push(zone)
    }
    total += (vol.seconds / 60) * score * factor
  }
  out.outOfTableZones.sort((a, b) => a - b)
  out.total = total
  out.byDiscipline = { [estimate.discipline as "swim"]: total }
  return out
}

/** Versión vigente en `date` (YYYY-MM-DD): la de `effectiveFrom` más reciente que no la supera. Sin versión → null (sRPE). */
export function pickLoadModel<T extends { effectiveFrom: string }>(versions: readonly T[], date: string): T | null {
  let best: T | null = null
  for (const v of versions) {
    if (v.effectiveFrom > date) continue
    if (!best || v.effectiveFrom > best.effectiveFrom) best = v
  }
  return best
}

export const ECO_MAX_ZONE_SCORE = 50
export const ECO_MAX_DISCIPLINE_FACTOR = 2

export type LoadModelIssue = { path: string; message: string }

/** Valida un modelo: devuelve la lista de problemas (vacía si es válido). No lanza. */
export function validateLoadModel(model: LoadModel): LoadModelIssue[] {
  const issues: LoadModelIssue[] = []
  if (!ZONE_COUNTS.includes(model.zoneCount)) issues.push({ path: "zoneCount", message: "Debe ser 5, 7, 8 o 10" })
  if (model.zoneScores.length !== model.zoneCount) issues.push({ path: "zoneScores", message: "La longitud debe ser igual a zoneCount" })
  model.zoneScores.forEach((p, i) => {
    if (!(p > 0 && p <= ECO_MAX_ZONE_SCORE)) issues.push({ path: `zoneScores.${i}`, message: `Debe cumplir 0 < p ≤ ${ECO_MAX_ZONE_SCORE}` })
    else if (i > 0 && p < model.zoneScores[i - 1]!) issues.push({ path: `zoneScores.${i}`, message: "Los puntajes no pueden decrecer" })
  })
  for (const d of ["swim", "bike", "run"] as const) {
    const f = model.disciplineFactors[d]
    if (!(f > 0 && f <= ECO_MAX_DISCIPLINE_FACTOR)) issues.push({ path: `disciplineFactors.${d}`, message: `Debe cumplir 0 < f ≤ ${ECO_MAX_DISCIPLINE_FACTOR}` })
  }
  return issues
}
