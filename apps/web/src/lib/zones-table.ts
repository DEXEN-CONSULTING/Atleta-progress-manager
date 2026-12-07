// Lógica pura de la tabla editable de zonas del atleta (P6b, V36–V41): borradores en texto (mm:ss, enteros),
// referencia por disciplina, recalcular desde la plantilla respetando lo ajustado a mano, validar y convertir al
// formato de la API (`zones.set`). La marca "manual" vive solo en la pantalla (la API no la guarda).
import { DEFAULT_ZONE_COUNT, ZONE_COUNTS, type AthleteZone, type ZoneReference } from "@atleta/endurance"
import type { EnduranceDiscipline } from "./endurance-format"

// ─── Mm:ss ───────────────────────────────────────────────────────────────────

/** "4:30" → 270; también acepta segundos sueltos ("270"). null si no es un ritmo válido (> 0). */
export function parseClock(text: string): number | null {
  const t = text.trim()
  if (t === "") return null
  const m = /^(\d{1,3}):([0-5]?\d)$/.exec(t)
  if (m) {
    const s = Number(m[1]) * 60 + Number(m[2])
    return s > 0 ? s : null
  }
  if (/^\d+(\.\d+)?$/.test(t)) {
    const s = Number(t)
    return s > 0 ? s : null
  }
  return null
}

/** 270 → "4:30" (redondea al segundo). */
export function clockText(seconds: number | undefined): string {
  if (seconds === undefined) return ""
  const total = Math.round(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`
}

function parseInteger(text: string): number | null {
  const t = text.trim()
  if (!/^\d+$/.test(t)) return null
  return Number(t)
}

// ─── Campos por disciplina ───────────────────────────────────────────────────

export type ZoneField = "paceMin" | "paceMax" | "powerMin" | "powerMax" | "hrMin" | "hrMax"
export type ZoneColumn = { key: string; label: string; min: ZoneField; max: ZoneField; kind: "pace" | "int"; unit: string }

/** Columnas de la tabla: ritmo (natación y carrera) o potencia (ciclismo), y FC. */
export function zoneColumns(discipline: EnduranceDiscipline): ZoneColumn[] {
  const main: ZoneColumn =
    discipline === "bike"
      ? { key: "power", label: "Potencia", min: "powerMin", max: "powerMax", kind: "int", unit: "W" }
      : { key: "pace", label: "Ritmo", min: "paceMin", max: "paceMax", kind: "pace", unit: discipline === "swim" ? "/100 m" : "/km" }
  const hr: ZoneColumn = { key: "hr", label: "FC", min: "hrMin", max: "hrMax", kind: "int", unit: "lpm" }
  return [main, hr]
}

export const ZONE_FIELDS: ZoneField[] = ["paceMin", "paceMax", "powerMin", "powerMax", "hrMin", "hrMax"]
const PACE_FIELDS = new Set<ZoneField>(["paceMin", "paceMax"])

/** Zona en texto para los inputs; `rpeMin/rpeMax/label` se conservan para no perderlos al guardar. */
export type ZoneDraft = { zone: number; fields: Record<ZoneField, string>; keep: Pick<AthleteZone, "rpeMin" | "rpeMax" | "label"> }

function fieldText(z: AthleteZone, f: ZoneField): string {
  const v = z[f]
  if (v === undefined) return ""
  return PACE_FIELDS.has(f) ? clockText(v) : String(Math.round(v))
}

export function zoneToDraft(z: AthleteZone): ZoneDraft {
  const fields = Object.fromEntries(ZONE_FIELDS.map((f) => [f, fieldText(z, f)])) as Record<ZoneField, string>
  const keep: ZoneDraft["keep"] = {}
  if (z.rpeMin !== undefined) keep.rpeMin = z.rpeMin
  if (z.rpeMax !== undefined) keep.rpeMax = z.rpeMax
  if (z.label !== undefined) keep.label = z.label
  return { zone: z.zone, fields, keep }
}

export const zonesToDrafts = (zones: AthleteZone[]): ZoneDraft[] => zones.map(zoneToDraft)

// ─── Referencia ──────────────────────────────────────────────────────────────

export type ReferenceKey = "ftp" | "thresholdPaceSecondsPerKm" | "cssSecondsPer100m" | "hrMax" | "hrThreshold"
export type ReferenceInput = { key: ReferenceKey; label: string; kind: "pace" | "int"; unit: string; main: boolean }

/** Datos de referencia que se capturan por disciplina; el primero es el grande (FTP, umbral, CSS). */
export function referenceInputs(discipline: EnduranceDiscipline): ReferenceInput[] {
  const main: ReferenceInput =
    discipline === "bike"
      ? { key: "ftp", label: "FTP", kind: "int", unit: "W", main: true }
      : discipline === "run"
        ? { key: "thresholdPaceSecondsPerKm", label: "Ritmo umbral", kind: "pace", unit: "/km", main: true }
        : { key: "cssSecondsPer100m", label: "CSS", kind: "pace", unit: "/100 m", main: true }
  return [
    main,
    { key: "hrMax", label: "FC máx.", kind: "int", unit: "lpm", main: false },
    { key: "hrThreshold", label: "FC umbral", kind: "int", unit: "lpm", main: false },
  ]
}

/** "FTP 250 W · FC máx. 190 lpm" con lo que guarda la versión (vacío si no hay referencia). */
export function referenceSummary(discipline: EnduranceDiscipline, ref: ZoneReference | null | undefined): string {
  return referenceInputs(discipline)
    .flatMap((i) => {
      const v = ref?.[i.key]
      if (v === undefined) return []
      return [`${i.label} ${i.kind === "pace" ? clockText(v) : String(Math.round(v))} ${i.unit}`]
    })
    .join(" · ")
}

export type ReferenceDraft = Partial<Record<ReferenceKey, string>>

export function referenceToDraft(discipline: EnduranceDiscipline, ref: ZoneReference | null | undefined): ReferenceDraft {
  const out: ReferenceDraft = {}
  for (const input of referenceInputs(discipline)) {
    const v = ref?.[input.key]
    out[input.key] = v === undefined ? "" : input.kind === "pace" ? clockText(v) : String(Math.round(v))
  }
  return out
}

/** Convierte el borrador a referencia numérica; campos vacíos se omiten y los inválidos dan error. */
export function parseReference(
  discipline: EnduranceDiscipline,
  draft: ReferenceDraft,
): { reference: ZoneReference; errors: Partial<Record<ReferenceKey, string>> } {
  const reference: ZoneReference = {}
  const errors: Partial<Record<ReferenceKey, string>> = {}
  for (const input of referenceInputs(discipline)) {
    const text = (draft[input.key] ?? "").trim()
    if (text === "") continue
    const n = input.kind === "pace" ? parseClock(text) : parseInteger(text)
    if (n === null || n <= 0) errors[input.key] = input.kind === "pace" ? "Usa mm:ss" : "Usa un número entero"
    else reference[input.key] = n
  }
  if (reference.hrMax !== undefined && reference.hrThreshold !== undefined && reference.hrThreshold > reference.hrMax) {
    errors.hrThreshold = "La FC de umbral no puede superar la FC máxima"
  }
  return { reference, errors }
}

// ─── Recalcular y marcar lo manual ───────────────────────────────────────────

export type ManualKey = `${number}:${ZoneField}`
export const manualKey = (zone: number, field: ZoneField): ManualKey => `${zone}:${field}`

/**
 * Aplica una plantilla recalculada sobre los borradores: las celdas marcadas como manuales se conservan; el resto
 * se reemplaza (incluida la desaparición de columnas que la plantilla no trae). Las zonas salen según la plantilla.
 */
export function applyTemplate(current: ZoneDraft[], template: AthleteZone[], manual: ReadonlySet<ManualKey>): ZoneDraft[] {
  const byZone = new Map(current.map((d) => [d.zone, d]))
  return template.map((t) => {
    const fresh = zoneToDraft(t)
    const old = byZone.get(t.zone)
    if (!old) return fresh
    const fields = { ...fresh.fields }
    for (const f of ZONE_FIELDS) if (manual.has(manualKey(t.zone, f))) fields[f] = old.fields[f]
    // Etiqueta y RPE: se conservan los que ya tenía la zona si la plantilla no trae
    return { zone: t.zone, fields, keep: { ...old.keep, ...fresh.keep } }
  })
}

/** Quita las marcas de zonas que ya no existen (al bajar el número de zonas). */
export function pruneManual(manual: ReadonlySet<ManualKey>, zoneCount: number): Set<ManualKey> {
  return new Set([...manual].filter((k) => Number(k.split(":")[0]) <= zoneCount))
}

// ─── Validar y convertir ─────────────────────────────────────────────────────

export type ZoneErrors = Partial<Record<ZoneField | "row", string>>

/** Topes de ritmo como los valida la API (segundos por km o por 100 m). */
const PACE_RANGE: Record<EnduranceDiscipline, readonly [number, number]> = { swim: [10, 1200], bike: [30, 3600], run: [30, 3600] }
const HR_RANGE = [20, 260] as const
const POWER_RANGE = [0, 3000] as const

/**
 * Valida y convierte la tabla al formato de `zones.set`. Devuelve los errores por zona (índice de fila) y, si no
 * hay ninguno, las zonas listas para enviar. Reglas: texto numérico válido, mínimo ≤ máximo (en ritmo, `paceMin` =
 * más rápido = menos segundos), topes de la API y al menos un rango por zona.
 */
export function draftsToZones(
  discipline: EnduranceDiscipline,
  drafts: ZoneDraft[],
): { zones: AthleteZone[] | null; errors: ZoneErrors[] } {
  const errors: ZoneErrors[] = drafts.map(() => ({}))
  const zones: AthleteZone[] = []
  drafts.forEach((d, i) => {
    const err = errors[i]!
    const zone: AthleteZone = { zone: d.zone }
    for (const f of ZONE_FIELDS) {
      const text = d.fields[f].trim()
      if (text === "") continue
      const isPace = PACE_FIELDS.has(f)
      const n = isPace ? parseClock(text) : parseInteger(text)
      if (n === null) {
        err[f] = isPace ? "Usa mm:ss" : "Usa un número entero"
        continue
      }
      const [lo, hi] = isPace ? PACE_RANGE[discipline] : f.startsWith("hr") ? HR_RANGE : POWER_RANGE
      if (n < lo || n > hi) {
        err[f] = isPace ? "Ritmo fuera de rango" : `Entre ${lo} y ${hi}`
        continue
      }
      zone[f] = n
    }
    for (const [lo, hi] of [["paceMin", "paceMax"], ["powerMin", "powerMax"], ["hrMin", "hrMax"]] as const) {
      if (zone[lo] !== undefined && zone[hi] !== undefined && zone[lo]! > zone[hi]!) {
        err[lo] = lo === "paceMin" ? "El ritmo rápido no puede ser más lento que el lento" : "El mínimo no puede superar al máximo"
      }
    }
    const hasRange = ZONE_FIELDS.some((f) => zone[f] !== undefined)
    if (!hasRange && Object.keys(err).length === 0) err.row = "Cada zona necesita al menos un rango"
    Object.assign(zone, d.keep)
    zones.push(zone)
  })
  const ok = errors.every((e) => Object.keys(e).length === 0)
  return { zones: ok ? zones : null, errors }
}

export const hasErrors = (errors: ZoneErrors[]): boolean => errors.some((e) => Object.keys(e).length > 0)

/**
 * Número de zonas con el que se abre la tabla: el N real de la versión vigente (la API admite 1–10; la plantilla solo
 * 5, 7, 8 o 10) o 8 por defecto si no hay zonas (V40).
 */
export function initialZoneCount(current: { length: number } | null | undefined): number {
  const n = current?.length
  return n !== undefined && n >= 1 && n <= 10 ? n : DEFAULT_ZONE_COUNT
}

/** La plantilla por defecto solo se calcula para 5, 7, 8 o 10 zonas. */
export const isTemplateCount = (n: number): n is 5 | 7 | 8 | 10 => (ZONE_COUNTS as readonly number[]).includes(n)

/** Valores posibles del selector: 5, 7, 8 y 10, más el N real si la versión guardada trae otro (p. ej. 9). */
export function zoneCountOptions(current: number): number[] {
  return [...new Set([5, 7, 8, 10, current])].sort((a, b) => a - b)
}

/**
 * Celdas de una versión guardada que difieren de la plantilla de su referencia: son los ajustes a mano. Así un
 * recálculo posterior no los pisa aunque la marca no se guarde en la API.
 */
export function manualFromSaved(saved: ZoneDraft[], template: AthleteZone[]): Set<ManualKey> {
  const byZone = new Map(template.map((t) => [t.zone, zoneToDraft(t)]))
  const out = new Set<ManualKey>()
  for (const d of saved) {
    const t = byZone.get(d.zone)
    if (!t) continue
    for (const f of ZONE_FIELDS) if (d.fields[f] !== t.fields[f]) out.add(manualKey(d.zone, f))
  }
  return out
}

/**
 * Cuántos límites ajustados a mano (con un valor distinto al de la plantilla) reemplazaría aplicar `template` si
 * solo se conservan las marcas `kept`. Sirve para pedir confirmación antes de pisarlos.
 */
export function replacedManualCount(current: ZoneDraft[], template: AthleteZone[], manual: ReadonlySet<ManualKey>, kept: ReadonlySet<ManualKey>): number {
  const byZone = new Map(template.map((t) => [t.zone, zoneToDraft(t)]))
  let n = 0
  for (const d of current) {
    const t = byZone.get(d.zone)
    for (const f of ZONE_FIELDS) {
      const k = manualKey(d.zone, f)
      if (!manual.has(k) || kept.has(k)) continue
      if (!t || d.fields[f] !== t.fields[f]) n++
    }
  }
  return n
}

// ─── Barra a escala (solo lectura) ───────────────────────────────────────────

export type ScaleSegment = { zone: number; fraction: number }

/**
 * Anchos de la barra de zonas "a escala" sobre el eje principal de la disciplina: potencia (ciclismo), ritmo como
 * velocidad (natación) y FC si la carrera la trae (si no, ritmo). Los extremos abiertos se extienden con el ancho
 * medio de las zonas acotadas. null si no hay datos suficientes para dibujarla.
 */
export function scaleSegments(discipline: EnduranceDiscipline, zones: AthleteZone[]): ScaleSegment[] | null {
  if (zones.length === 0) return null
  const usePower = discipline === "bike" && zones.some((z) => z.powerMin !== undefined || z.powerMax !== undefined)
  const useHr = !usePower && (discipline === "run" || !zones.some((z) => z.paceMin !== undefined || z.paceMax !== undefined)) &&
    zones.some((z) => z.hrMin !== undefined || z.hrMax !== undefined)
  // [bajo, alto] de intensidad creciente (velocidad = 1/ritmo)
  const bounds: [number | undefined, number | undefined][] = zones.map((z) => {
    if (usePower) return [z.powerMin, z.powerMax]
    if (useHr) return [z.hrMin, z.hrMax]
    return [z.paceMax ? 1 / z.paceMax : undefined, z.paceMin ? 1 / z.paceMin : undefined]
  })
  // Une el techo de una zona con el piso de la siguiente cuando falta uno
  for (let i = 0; i < bounds.length; i++) {
    const next = bounds[i + 1]
    if (next && bounds[i]![1] === undefined && next[0] !== undefined) bounds[i]![1] = next[0]
    if (next && next[0] === undefined && bounds[i]![1] !== undefined) next[0] = bounds[i]![1]
  }
  const spans = bounds.filter((b): b is [number, number] => b[0] !== undefined && b[1] !== undefined && b[1] > b[0]).map((b) => b[1] - b[0])
  if (spans.length === 0) return null
  const mean = spans.reduce((a, b) => a + b, 0) / spans.length
  const widths = bounds.map(([lo, hi]) => {
    if (lo !== undefined && hi !== undefined) return Math.max(hi - lo, mean * 0.05)
    return mean
  })
  const total = widths.reduce((a, b) => a + b, 0)
  return zones.map((z, i) => ({ zone: z.zone, fraction: widths[i]! / total }))
}
