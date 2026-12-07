// Plantilla por defecto de zonas (D22b): función pura, porcentajes genéricos fijos en código, sin
// personalización por equipo. Son puntos de partida razonables (estilo Friel/Coggan/Daniels), NO el
// método del cliente: se reemplazan si llegan los porcentajes de AIYM. El coach siempre puede editar las zonas.
import type { Discipline } from "@atleta/db/schema"
import type { AthleteZone, AthleteZones } from "./types"

export type ZoneTemplateDiscipline = Exclude<Discipline, "strength">
export type ZoneCount = 10 | 8 | 7 | 5
export const ZONE_COUNTS: readonly ZoneCount[] = [10, 8, 7, 5]
export const DEFAULT_ZONE_COUNT: ZoneCount = 8

/** Datos de origen: FC (lpm), FTP (W), ritmo de umbral (s/km) y CSS (s por 100 m). */
export type ZoneReference = {
  hrMax?: number
  hrThreshold?: number
  ftp?: number
  thresholdPaceSecondsPerKm?: number
  cssSecondsPer100m?: number
}

/** Límites aceptados de la referencia: con ellos la plantilla siempre produce zonas válidas y sin traslape. */
export const REFERENCE_HR_RANGE = [50, 235] as const
export const REFERENCE_FTP_RANGE = [20, 1500] as const
export const REFERENCE_THRESHOLD_PACE_RANGE = [120, 1800] as const
export const REFERENCE_CSS_RANGE = [40, 600] as const

/** Sin FC de umbral, se estima como esta fracción de la FC máxima. */
export const HR_THRESHOLD_FRACTION_OF_MAX = 0.9

// Cada tabla lista los LÍMITES entre zonas (n zonas → n + 1 valores), como fracción del umbral:
// FC y potencia, de la FC de umbral y del FTP; ritmo, de la VELOCIDAD de umbral (ritmo = umbral ÷ fracción).
// El primer valor es el piso de la zona 1 y el último, el techo de la última zona.
// 10 zonas (AIYM usa hasta Z10): Z1–Z7 como en 8 zonas y las zonas 8–10 son supramáximas/sprint. FC y potencia
// tienen techo en los validadores (260 lpm, 3000 W), así que ahí las zonas 8–10 reparten la banda alta de las 8
// zonas; en ritmo (carrera y natación) no hay ese techo y las zonas 9 y 10 extienden por encima de la Z8.

/** FC como fracción de la FC de umbral. La última zona termina en la FC máx. si se conoce. */
export const HR_BOUNDARIES: Record<ZoneCount, readonly number[]> = {
  10: [0.5, 0.68, 0.78, 0.85, 0.92, 0.98, 1.02, 1.05, 1.07, 1.09, 1.1],
  8: [0.5, 0.68, 0.78, 0.85, 0.92, 0.98, 1.03, 1.07, 1.1],
  7: [0.5, 0.68, 0.82, 0.89, 0.95, 1.0, 1.05, 1.1],
  5: [0.5, 0.85, 0.9, 0.95, 1.0, 1.1],
}

/** Potencia como fracción del FTP (7 zonas = Coggan). */
export const POWER_BOUNDARIES: Record<ZoneCount, readonly number[]> = {
  10: [0, 0.55, 0.75, 0.87, 0.95, 1.05, 1.2, 1.5, 1.7, 1.85, 2.0],
  8: [0, 0.55, 0.75, 0.87, 0.95, 1.05, 1.2, 1.5, 2.0],
  7: [0, 0.55, 0.75, 0.9, 1.05, 1.2, 1.5, 2.0],
  5: [0, 0.55, 0.75, 0.9, 1.05, 1.5],
}

/** Ritmo de carrera como fracción de la velocidad de umbral. */
export const RUN_SPEED_BOUNDARIES: Record<ZoneCount, readonly number[]> = {
  10: [0.6, 0.72, 0.8, 0.87, 0.93, 0.98, 1.03, 1.08, 1.15, 1.25, 1.4],
  8: [0.6, 0.72, 0.8, 0.87, 0.93, 0.98, 1.03, 1.08, 1.15],
  7: [0.6, 0.72, 0.82, 0.9, 0.97, 1.03, 1.1, 1.2],
  5: [0.6, 0.78, 0.89, 0.97, 1.03, 1.12],
}

/** Ritmo de natación como fracción de la velocidad de CSS (rangos más estrechos que en carrera). */
export const SWIM_SPEED_BOUNDARIES: Record<ZoneCount, readonly number[]> = {
  10: [0.75, 0.82, 0.88, 0.93, 0.97, 1.0, 1.04, 1.08, 1.15, 1.22, 1.3],
  8: [0.75, 0.82, 0.88, 0.93, 0.97, 1.0, 1.04, 1.08, 1.15],
  7: [0.75, 0.82, 0.89, 0.95, 1.0, 1.05, 1.1, 1.2],
  5: [0.75, 0.85, 0.93, 1.0, 1.06, 1.15],
}

export const ZONE_LABELS: Record<ZoneCount, readonly string[]> = {
  10: ["Recuperación", "Fondo", "Aeróbica", "Tempo", "Umbral", "VO2 máx", "Anaeróbica", "Capacidad anaeróbica", "Sprint", "Neuromuscular"],
  8: ["Recuperación", "Fondo", "Aeróbica", "Tempo", "Umbral", "VO2 máx", "Anaeróbica", "Sprint"],
  7: ["Recuperación", "Fondo", "Tempo", "Umbral", "VO2 máx", "Anaeróbica", "Sprint"],
  5: ["Recuperación", "Fondo", "Tempo", "Umbral", "VO2 máx"],
}

export class ZoneTemplateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ZoneTemplateError"
  }
}

const inRange = (n: number | undefined, r: readonly [number, number]) => n === undefined || (Number.isFinite(n) && n >= r[0] && n <= r[1])

const positive = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0

/** Rango entero de la zona `i`: el mínimo es el máximo de la anterior + 1, así no se traslapan. */
function intRange(bounds: readonly number[], i: number, base: number): [number, number] {
  const lo = i === 0 ? Math.round(bounds[0]! * base) : Math.round(bounds[i]! * base) + 1
  const hi = Math.round(bounds[i + 1]! * base)
  return [lo, Math.max(lo, hi)]
}

/** Rango de ritmo (s): la zona más rápida tiene el ritmo más bajo (`paceMin`). Sin traslape de segundos. */
function paceRange(bounds: readonly number[], i: number, thresholdPace: number): [number, number] {
  const slow = Math.round(thresholdPace / bounds[i]!)
  const fastEdge = Math.round(thresholdPace / bounds[i + 1]!)
  const fast = i === bounds.length - 2 ? fastEdge : fastEdge + 1
  return [Math.min(fast, slow), slow]
}

/**
 * Zonas por defecto de una disciplina a partir de sus datos de referencia.
 * - Carrera: ritmo desde `thresholdPaceSecondsPerKm`; FC si hay FC de umbral o máxima.
 * - Ciclismo: potencia (W) desde `ftp`; FC si hay.
 * - Natación: ritmo por 100 m desde `cssSecondsPer100m`; FC si hay.
 * Lanza `ZoneTemplateError` si no hay ningún dato que sirva para la disciplina.
 */
export function defaultZoneTemplate(
  discipline: ZoneTemplateDiscipline,
  reference: ZoneReference,
  zoneCount: ZoneCount = DEFAULT_ZONE_COUNT,
): AthleteZones {
  if (!ZONE_COUNTS.includes(zoneCount)) throw new ZoneTemplateError("La plantilla admite 5, 7, 8 o 10 zonas")
  const checks: [string, number | undefined, readonly [number, number]][] = [
    ["FC máxima", reference.hrMax, REFERENCE_HR_RANGE],
    ["FC de umbral", reference.hrThreshold, REFERENCE_HR_RANGE],
    ["FTP", reference.ftp, REFERENCE_FTP_RANGE],
    ["ritmo de umbral", reference.thresholdPaceSecondsPerKm, REFERENCE_THRESHOLD_PACE_RANGE],
    ["CSS", reference.cssSecondsPer100m, REFERENCE_CSS_RANGE],
  ]
  for (const [name, v, r] of checks) {
    if (!inRange(v, r)) throw new ZoneTemplateError(`${name} fuera de rango (${r[0]}–${r[1]})`)
  }
  const hrThreshold = positive(reference.hrThreshold)
    ? reference.hrThreshold
    : positive(reference.hrMax)
      ? reference.hrMax * HR_THRESHOLD_FRACTION_OF_MAX
      : undefined
  const hrMax = positive(reference.hrMax) ? reference.hrMax : undefined

  let pace: { bounds: readonly number[]; threshold: number } | undefined
  let power: number | undefined
  if (discipline === "run" && positive(reference.thresholdPaceSecondsPerKm)) {
    pace = { bounds: RUN_SPEED_BOUNDARIES[zoneCount], threshold: reference.thresholdPaceSecondsPerKm }
  } else if (discipline === "swim" && positive(reference.cssSecondsPer100m)) {
    pace = { bounds: SWIM_SPEED_BOUNDARIES[zoneCount], threshold: reference.cssSecondsPer100m }
  } else if (discipline === "bike" && positive(reference.ftp)) {
    power = reference.ftp
  }
  if (!pace && power === undefined && hrThreshold === undefined) {
    throw new ZoneTemplateError("Faltan datos de referencia para esta disciplina (FC, FTP, ritmo de umbral o CSS)")
  }

  const hrBounds = HR_BOUNDARIES[zoneCount]
  const lastHr = hrBounds.length - 1
  return ZONE_LABELS[zoneCount].map((label, i): AthleteZone => {
    const zone: AthleteZone = { zone: i + 1, label }
    if (pace) [zone.paceMin, zone.paceMax] = paceRange(pace.bounds, i, pace.threshold)
    if (power !== undefined) [zone.powerMin, zone.powerMax] = intRange(POWER_BOUNDARIES[zoneCount], i, power)
    if (hrThreshold !== undefined) {
      const [lo, hi] = intRange(hrBounds, i, hrThreshold)
      zone.hrMin = lo
      // La última zona llega hasta la FC máxima real si se conoce y queda por encima del mínimo
      zone.hrMax = i === lastHr - 1 && hrMax !== undefined && hrMax > lo ? Math.round(hrMax) : hi
    }
    return zone
  })
}
