// Método AIYM de zonas (aiym.md §3.2, decisión 59): función pura que arma las 10 zonas de una disciplina a partir
// de valores ANCLADOS de Z2, Z4 y Z6 y de un criterio para Z7–Z8 y otro para Z9–Z10. No reemplaza la plantilla
// genérica (`zones.ts`): es un método que el coach activa por equipo.
//
// Supuestos documentados (deducidos del panel de AIYM, sin confirmar con el cliente):
// - Z2, Z4 y Z6 = valor capturado ±3 %; Z3 y Z5 = el hueco entre sus vecinas; Z1 va de ≈80 % del valor de Z2 hasta
//   justo antes de Z2 (en ritmo, el 80 % se aplica a la VELOCIDAD; natación usa el mismo criterio que carrera).
// - Cada porcentaje de Z7–Z10 es el LÍMITE SUPERIOR de la zona (el techo); el piso es el techo de la anterior + 1.
//   Así los rangos nunca se traslapan ni quedan invertidos (AIYM muestra "60 a 35 W": aquí es un error claro).
// - Los porcentajes se aplican a la velocidad (ritmo → velocidad) o a la potencia, no a los segundos.
// - "Marca" (1 min, 5 s, máxima) se captura como ritmo (s/km o s/100 m) en carrera y natación y como W en ciclismo.
// - FC solo hasta Z6 (los criterios de Z7–Z10 son de velocidad o potencia).
import type { AthleteZone, AthleteZones } from "./types"
import { ZONE_LABELS, type ZoneTemplateDiscipline } from "./zones"

export type AiymDiscipline = ZoneTemplateDiscipline
export type AiymZ78Criterion = "vam" | "reserve" | "mark1min"
export type AiymZ910Criterion = "reserve" | "max" | "mark5s"
export const AIYM_Z78_CRITERIA: readonly AiymZ78Criterion[] = ["vam", "reserve", "mark1min"]
export const AIYM_Z910_CRITERIA: readonly AiymZ910Criterion[] = ["reserve", "max", "mark5s"]

/** Valores anclados (misma unidad): FC en lpm; ciclismo en W; carrera en s/km; natación en s/100 m. */
export type AiymAnchors = { z2: number; z4: number; z6: number }

export type AiymZonesInput = {
  discipline: AiymDiscipline
  /** FC de Z2, Z4 y Z6 (lpm). */
  hr?: AiymAnchors
  /** Potencia (ciclismo, W) o ritmo (carrera s/km, natación s/100 m) de Z2, Z4 y Z6. */
  main?: AiymAnchors
  /** Velocidad o potencia máxima (ritmo en carrera y natación). */
  max?: number
  /** Marca o potencia de 1 minuto. */
  oneMin?: number
  /** Marca o potencia de 5 segundos. */
  fiveSec?: number
  criteria?: { z7z8?: AiymZ78Criterion; z9z10?: AiymZ910Criterion }
}

export type AiymZonesResult = {
  zones: AthleteZones
  zoneCount: 6 | 8 | 10
  /** Qué falta o por qué se generaron menos zonas. Vacío si salieron las 10. */
  warnings: string[]
}

export class AiymZonesError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "AiymZonesError"
  }
}

export const AIYM_RPE: Record<number, readonly [number, number]> = {
  1: [1, 2],
  2: [3, 4],
  3: [5, 6],
  4: [7, 7],
  5: [8, 9],
  6: [9, 10],
}

export const AIYM_ANCHOR_TOLERANCE = 0.03
export const AIYM_Z1_FRACTION = 0.8
export const AIYM_VAM_TOPS = [1.07, 1.155] as const
/** Fracciones de la reserva (máxima − Z6) para Z7, Z8, Z9 y Z10. */
export const AIYM_RESERVE_FRACTIONS = [0.3, 0.62, 0.795, 0.95] as const
export const AIYM_MARK1MIN_TOPS = [0.825, 0.93] as const
export const AIYM_MAX_TOPS = [0.96, 0.99] as const

// Rangos del esquema de zonas del API (athlete-zones-schema.ts); se repiten aquí para validar sin depender del API.
const HR_LIMITS = [20, 260] as const
const POWER_LIMITS = [0, 3000] as const
const PACE_LIMITS = { run: [30, 3600], bike: [30, 3600], swim: [10, 1200] } as const
const PACE_DISTANCE_M = { run: 1000, bike: 1000, swim: 100 } as const

type Axis = {
  name: string
  /** Valor capturado → intensidad real (FC, W o velocidad m/s). */
  toReal: (v: number) => number
  /** Intensidad real → unidad entera ascendente `u` (más alta = más intensa; en ritmo, segundos negativos). */
  toU: (real: number) => number
  /** `u` → valor mostrado (FC, W o segundos). */
  fromU: (u: number) => number
  limits: readonly [number, number]
  unit: string
}

function makeAxis(kind: "hr" | "power" | "pace", discipline: AiymDiscipline): Axis {
  if (kind === "pace") {
    const dist = PACE_DISTANCE_M[discipline]
    return {
      name: "ritmo",
      toReal: (s) => dist / s,
      toU: (r) => -Math.round(dist / r),
      fromU: (u) => -u,
      limits: PACE_LIMITS[discipline],
      unit: discipline === "swim" ? "s por 100 m" : "s por km",
    }
  }
  return {
    name: kind === "hr" ? "FC" : "potencia",
    toReal: (v) => v,
    toU: (r) => Math.round(r),
    fromU: (u) => u,
    limits: kind === "hr" ? HR_LIMITS : POWER_LIMITS,
    unit: kind === "hr" ? "lpm" : "W",
  }
}

const finitePositive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0

function checkAnchors(label: string, a: AiymAnchors, axis: Axis): void {
  for (const k of ["z2", "z4", "z6"] as const) {
    if (!finitePositive(a[k])) throw new AiymZonesError(`${label}: falta el valor de ${k.toUpperCase()} o no es un número positivo`)
  }
  // Orden por intensidad (en ritmo, más rápido = menos segundos)
  if (!(axis.toReal(a.z2) < axis.toReal(a.z4) && axis.toReal(a.z4) < axis.toReal(a.z6))) {
    const hint = axis.name === "ritmo" ? "el ritmo de Z2 debe ser más lento que el de Z4 y este más lento que el de Z6" : `Z2 < Z4 < Z6 (${axis.unit})`
    throw new AiymZonesError(`${label}: ${hint}`)
  }
}

type Cell = { lo: number; hi: number }

/** Zonas 1..6 en unidades `u` y, si hay techos, las zonas 7.. contiguas. */
function buildCells(label: string, a: AiymAnchors, axis: Axis, topsReal: number[]): Cell[] {
  const band = (v: number): Cell => {
    const r = axis.toReal(v)
    return { lo: axis.toU(r * (1 - AIYM_ANCHOR_TOLERANCE)), hi: axis.toU(r * (1 + AIYM_ANCHOR_TOLERANCE)) }
  }
  const z2 = band(a.z2)
  const z4 = band(a.z4)
  const z6 = band(a.z6)
  const cells: Cell[] = [
    { lo: axis.toU(axis.toReal(a.z2) * AIYM_Z1_FRACTION), hi: z2.lo - 1 },
    z2,
    { lo: z2.hi + 1, hi: z4.lo - 1 },
    z4,
    { lo: z4.hi + 1, hi: z6.lo - 1 },
    z6,
  ]
  for (const t of topsReal) {
    const prev = cells[cells.length - 1]!
    cells.push({ lo: prev.hi + 1, hi: axis.toU(t) })
  }
  cells.forEach((c, i) => {
    if (c.lo > c.hi) {
      const why =
        i === 2 || i === 4
          ? `Z${i} y Z${i + 2} quedan demasiado cerca: no hay espacio para Z${i + 1}`
          : i >= 6
            ? `el criterio deja la Z${i + 1} vacía o invertida (revisa que los datos máximos sean mayores que Z6 y crezcan entre criterios)`
            : `no se pudo armar la Z${i + 1}`
      throw new AiymZonesError(`${label}: ${why}`)
    }
    const [lo, hi] = [axis.fromU(c.lo), axis.fromU(c.hi)].sort((x, y) => x - y) as [number, number]
    if (lo < axis.limits[0] || hi > axis.limits[1]) {
      throw new AiymZonesError(`${label}: la Z${i + 1} (${lo}–${hi} ${axis.unit}) queda fuera del rango admitido (${axis.limits[0]}–${axis.limits[1]})`)
    }
  })
  return cells
}

type Tops = { tops: number[] } | { missing: string }

/** Techos reales (Z7, Z8) del criterio de Z7–Z8. */
function z78Tops(c: AiymZ78Criterion, v6: number, max: number | undefined, oneMin: number | undefined, axis: Axis): Tops {
  if (c === "vam") return { tops: AIYM_VAM_TOPS.map((p) => p * v6) }
  if (c === "reserve") {
    if (max === undefined) return { missing: "la velocidad o potencia máxima" }
    const m = axis.toReal(max)
    return { tops: [AIYM_RESERVE_FRACTIONS[0], AIYM_RESERVE_FRACTIONS[1]].map((p) => v6 + p * (m - v6)) }
  }
  if (oneMin === undefined) return { missing: "la marca o potencia de 1 minuto" }
  const m = axis.toReal(oneMin)
  return { tops: AIYM_MARK1MIN_TOPS.map((p) => p * m) }
}

/** Techos reales (Z9, Z10) del criterio de Z9–Z10. */
function z910Tops(c: AiymZ910Criterion, v6: number, max: number | undefined, fiveSec: number | undefined, axis: Axis): Tops {
  if (c === "reserve") {
    if (max === undefined) return { missing: "la velocidad o potencia máxima" }
    const m = axis.toReal(max)
    return { tops: [AIYM_RESERVE_FRACTIONS[2], AIYM_RESERVE_FRACTIONS[3]].map((p) => v6 + p * (m - v6)) }
  }
  if (c === "max") {
    if (max === undefined) return { missing: "la velocidad o potencia máxima" }
    const m = axis.toReal(max)
    return { tops: AIYM_MAX_TOPS.map((p) => p * m) }
  }
  if (fiveSec === undefined) return { missing: "la marca o potencia de 5 segundos" }
  const m = axis.toReal(fiveSec)
  return { tops: AIYM_MAX_TOPS.map((p) => p * m) }
}

/**
 * Zonas AIYM de una disciplina. Lanza `AiymZonesError` si las entradas son inválidas (orden Z2<Z4<Z6, máximos
 * por debajo de Z6, zonas vacías o fuera de rango). Si faltan datos de Z7–Z10 no inventa: devuelve solo hasta Z6 u
 * Z8 y lo explica en `warnings`.
 */
export function aiymZones(input: AiymZonesInput): AiymZonesResult {
  const { discipline } = input
  if (discipline !== "swim" && discipline !== "bike" && discipline !== "run") throw new AiymZonesError("Disciplina inválida")
  const mainKind = discipline === "bike" ? "power" : "pace"
  const mainAxis = makeAxis(mainKind, discipline)
  const mainLabel = mainKind === "pace" ? "Ritmo" : "Potencia"
  const hrAxis = makeAxis("hr", discipline)
  const warnings: string[] = []

  if (!input.hr && !input.main) throw new AiymZonesError(`Captura Z2, Z4 y Z6 de FC o de ${mainLabel.toLowerCase()}`)
  if (input.hr) checkAnchors("FC", input.hr, hrAxis)
  if (input.main) checkAnchors(mainLabel, input.main, mainAxis)

  const v6 = input.main ? mainAxis.toReal(input.main.z6) : undefined
  for (const [k, label] of [
    ["max", "La velocidad o potencia máxima"],
    ["oneMin", "La marca o potencia de 1 minuto"],
    ["fiveSec", "La marca o potencia de 5 segundos"],
  ] as const) {
    const v = input[k]
    if (v === undefined) continue
    if (!finitePositive(v)) throw new AiymZonesError(`${label} no es un número positivo`)
    if (v6 !== undefined && !(mainAxis.toReal(v) > v6)) {
      throw new AiymZonesError(`${label} debe ser más intensa que Z6${mainKind === "pace" ? " (ritmo más rápido, menos segundos)" : " (mayor)"}`)
    }
  }
  const c78 = input.criteria?.z7z8
  const c910 = input.criteria?.z9z10
  if (c78 !== undefined && !AIYM_Z78_CRITERIA.includes(c78)) throw new AiymZonesError("Criterio de Z7–Z8 inválido")
  if (c910 !== undefined && !AIYM_Z910_CRITERIA.includes(c910)) throw new AiymZonesError("Criterio de Z9–Z10 inválido")

  // Techos de Z7..Z10 (solo con valores principales: los criterios son de velocidad o potencia)
  const tops: number[] = []
  if (!input.main) {
    if (c78 || c910) warnings.push(`Z7–Z10 necesitan Z2, Z4 y Z6 de ${mainLabel.toLowerCase()}: se generan solo hasta Z6`)
  } else if (!c78) {
    warnings.push(`Sin criterio para Z7–Z8: se generan solo hasta Z6${c910 ? " (Z9–Z10 requieren Z7–Z8)" : ""}`)
  } else {
    const r78 = z78Tops(c78, v6!, input.max, input.oneMin, mainAxis)
    if ("missing" in r78) {
      warnings.push(`Z7–Z8: falta ${r78.missing} para el criterio elegido; se generan solo hasta Z6${c910 ? " (Z9–Z10 requieren Z7–Z8)" : ""}`)
    } else {
      tops.push(...r78.tops)
      if (!c910) {
        warnings.push("Sin criterio para Z9–Z10: se generan solo hasta Z8")
      } else {
        const r910 = z910Tops(c910, v6!, input.max, input.fiveSec, mainAxis)
        if ("missing" in r910) warnings.push(`Z9–Z10: falta ${r910.missing} para el criterio elegido; se generan solo hasta Z8`)
        else tops.push(...r910.tops)
      }
    }
  }

  const hrCells = input.hr ? buildCells("FC", input.hr, hrAxis, []) : undefined
  const mainCells = input.main ? buildCells(mainLabel, input.main, mainAxis, tops) : undefined
  const count = (mainCells?.length ?? hrCells!.length) as 6 | 8 | 10
  const labels = ZONE_LABELS[10]
  const zones: AthleteZones = Array.from({ length: count }, (_, i): AthleteZone => {
    const zone: AthleteZone = { zone: i + 1, label: labels[i]! }
    const hr = hrCells?.[i]
    if (hr) {
      zone.hrMin = hr.lo
      zone.hrMax = hr.hi
    }
    const m = mainCells?.[i]
    if (m) {
      if (mainKind === "power") {
        zone.powerMin = m.lo
        zone.powerMax = m.hi
      } else {
        zone.paceMin = mainAxis.fromU(m.hi)
        zone.paceMax = mainAxis.fromU(m.lo)
      }
    }
    const rpe = AIYM_RPE[i + 1]
    if (rpe) [zone.rpeMin, zone.rpeMax] = rpe
    return zone
  })
  return { zones, zoneCount: count, warnings }
}
