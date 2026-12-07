// Lógica pura de los componentes base del dashboard del coach (sin React, probada con node:test).

export type DeltaDirection = "up" | "down" | "flat"

export type FormattedDelta = {
  direction: DeltaDirection
  /** Texto con signo explícito: "+4 pp", "−2", "0" (sin decimales falsos). */
  text: string
  /** Flecha en texto: la dirección nunca depende solo del color. */
  arrow: "▲" | "▼" | "▬"
  /** Texto para lectores de pantalla. */
  label: string
}

/** Redondea a `decimals` sin dejar "-0". */
export function roundTo(value: number, decimals = 0): number {
  const f = 10 ** decimals
  const r = Math.round(value * f) / f
  return r === 0 ? 0 : r
}

/** Formatea una variación con signo y flecha. Lo que redondea a 0 se muestra como "0" (estable). */
export function formatDelta(delta: number, opts: { decimals?: number; unit?: string } = {}): FormattedDelta | null {
  if (!Number.isFinite(delta)) return null
  const decimals = opts.decimals ?? 0
  const r = roundTo(delta, decimals)
  const unit = opts.unit ? ` ${opts.unit}` : ""
  const abs = Math.abs(r).toLocaleString("es-MX", { minimumFractionDigits: 0, maximumFractionDigits: decimals })
  if (r === 0) return { direction: "flat", text: `0${unit}`, arrow: "▬", label: `Sin cambio${unit}` }
  if (r > 0) return { direction: "up", text: `+${abs}${unit}`, arrow: "▲", label: `Sube ${abs}${unit}` }
  return { direction: "down", text: `−${abs}${unit}`, arrow: "▼", label: `Baja ${abs}${unit}` }
}

/** Número héroe sin decimales falsos: enteros salvo que se pidan; null/NaN → "—". */
export function formatHero(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—"
  return roundTo(value, decimals).toLocaleString("es-MX", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

// ---------- Escalas ----------

/** Mapeo lineal de un dominio a un rango. Dominio degenerado → punto medio del rango. */
export function linearScale(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  if (d1 === d0) return () => (r0 + r1) / 2
  return (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0)
}

/** Máximo "redondo" ≥ value (1, 2, 5 × 10^n) para el eje; mínimo 1. */
export function niceMax(value: number): number {
  if (!(value > 0)) return 1
  const exp = Math.floor(Math.log10(value))
  const base = 10 ** exp
  const m = value / base
  const nice = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10
  return nice * base
}

export type BarDatum = { label: string; planned: number; done: number; current?: boolean }
export type BarGeometry = { x: number; width: number; plannedY: number; plannedH: number; doneY: number; doneH: number }

/** Geometría de barras programado + hecho (el hecho se dibuja encima, con el mismo ancho). */
export function barGeometry(data: BarDatum[], width: number, height: number, gap = 0.35): { bars: BarGeometry[]; max: number } {
  const max = niceMax(Math.max(0, ...data.flatMap((d) => [d.planned, d.done])))
  const y = linearScale(0, max, height, 0)
  const slot = data.length ? width / data.length : width
  const bw = slot * (1 - gap)
  const bars = data.map((d, i) => {
    const plannedY = y(Math.max(0, d.planned))
    const doneY = y(Math.max(0, d.done))
    return { x: i * slot + (slot - bw) / 2, width: bw, plannedY, plannedH: height - plannedY, doneY, doneH: height - doneY }
  })
  return { bars, max }
}

/** Puntos de una línea; los valores null rompen la línea (segmentos). */
export function linePoints(values: (number | null)[], width: number, height: number): { segments: [number, number][][]; max: number; min: number } {
  const nums = values.filter((v): v is number => v !== null && Number.isFinite(v))
  const min = nums.length ? Math.min(...nums) : 0
  const maxRaw = nums.length ? Math.max(...nums) : 1
  const max = maxRaw === min ? min + 1 : maxRaw
  const x = linearScale(0, Math.max(1, values.length - 1), 0, width)
  const y = linearScale(min, max, height, 0)
  const segments: [number, number][][] = []
  let cur: [number, number][] = []
  values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) {
      if (cur.length) segments.push(cur)
      cur = []
    } else cur.push([x(i), y(v)])
  })
  if (cur.length) segments.push(cur)
  return { segments, min, max }
}

export type LollipopDatum = { label: string; value: number; done: boolean; discipline: Discipline }
export type Discipline = "strength" | "swim" | "bike" | "run"

export const DISCIPLINE_VAR: Record<Discipline, string> = {
  strength: "var(--cu-strength)",
  swim: "var(--cu-swim)",
  bike: "var(--cu-bike)",
  run: "var(--cu-run)",
}
export const DISCIPLINE_LABEL: Record<Discipline, string> = { strength: "Fuerza", swim: "Natación", bike: "Ciclismo", run: "Carrera" }

export function lollipopGeometry(data: LollipopDatum[], width: number, height: number, radius: number) {
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)))
  const y = linearScale(0, max, height - radius, radius)
  const slot = data.length ? width / data.length : width
  return { max, items: data.map((d, i) => ({ cx: i * slot + slot / 2, cy: y(Math.max(0, d.value)), base: height })) }
}

// ---------- Zonas ----------

export type ZoneCount = 5 | 7 | 8 | 10
export const ZONE_VARS = ["--cu-z1", "--cu-z2", "--cu-z3", "--cu-z4", "--cu-z5", "--cu-z6", "--cu-z7", "--cu-z8", "--cu-z9", "--cu-z10"] as const

/** Índices de la rampa Z1–Z10 usados según el número de zonas (5 y 7 conservan el recorrido frío → caliente). */
const RAMP_INDEX: Record<ZoneCount, number[]> = {
  5: [0, 1, 3, 5, 7],
  7: [0, 1, 2, 3, 4, 5, 7],
  8: [0, 1, 2, 3, 4, 5, 6, 7],
  10: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
}

export function zoneColorVar(count: ZoneCount, zone: number): string {
  const idx = RAMP_INDEX[count][zone - 1] ?? 0
  return `var(${ZONE_VARS[idx]})`
}

/** Tinta del rótulo con contraste AA sobre el color de la zona. */
export function zoneInkIsLight(count: ZoneCount, zone: number): boolean {
  const idx = RAMP_INDEX[count][zone - 1] ?? 0
  return idx >= 6
}

export type ZoneLimit = { min?: number; max?: number }

/**
 * Fracción de ancho de cada zona. Sin límites (o con alguno inservible) reparte en partes iguales.
 * Con límites ("a escala") el ancho es proporcional a max − min; una zona sin límites toma el ancho medio
 * y ninguna baja de 5 % del promedio para seguir siendo visible. Las fracciones suman 1.
 */
export function zoneFractions(count: number, limits?: ZoneLimit[]): number[] {
  if (count <= 0) return []
  const equal = () => Array.from({ length: count }, () => 1 / count)
  if (!limits || limits.length !== count) return equal()
  const spans = limits.map((l) => (l.min !== undefined && l.max !== undefined && l.max > l.min ? l.max - l.min : null))
  const valid = spans.filter((s): s is number => s !== null)
  if (valid.length === 0) return equal()
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length
  const widths = spans.map((s) => (s === null ? mean : Math.max(s, mean * 0.05)))
  const total = widths.reduce((a, b) => a + b, 0)
  return widths.map((w) => w / total)
}

// ---------- Indicador de segmentos y animación numérica ----------

/** Segmentos encendidos de un medidor de `count` segmentos para un porcentaje (0–100, se acota). */
export function gaugeFilled(pct: number | null | undefined, count = 30): number {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return 0
  return Math.round((Math.min(100, Math.max(0, pct)) / 100) * count)
}

/** Interpolación ease-out cúbica del conteo numérico: progreso `t` en [0,1]. */
export function countUpValue(target: number, t: number, decimals = 0): number {
  const p = Math.min(1, Math.max(0, t))
  const eased = 1 - Math.pow(1 - p, 3)
  return roundTo(target * eased, decimals)
}
