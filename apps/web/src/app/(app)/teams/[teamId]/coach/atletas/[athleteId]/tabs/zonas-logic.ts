// Lógica pura de Expediente · Zonas y de la vista de equipo de zonas (T1.5, V36–V41). Sin React.
// Solo da formato a lo que devuelve `zones.list`; no inventa zonas ni referencias.
import type { ZoneCount, ZoneLimit } from "@/components/coach-ui/logic"
import { formatClock } from "@atleta/endurance"

export type ZoneDisc = "swim" | "bike" | "run"
export const ZONE_DISCS: readonly ZoneDisc[] = ["swim", "bike", "run"]
export const ZONE_DISC_LABEL: Record<ZoneDisc, string> = { swim: "Natación", bike: "Ciclismo", run: "Carrera" }

export type ZoneItem = {
  zone: number
  hrMin?: number; hrMax?: number
  paceMin?: number; paceMax?: number
  powerMin?: number; powerMax?: number
}
export type ZoneRef = { hrMax?: number; hrThreshold?: number; ftp?: number; thresholdPaceSecondsPerKm?: number; cssSecondsPer100m?: number }
export type EffectiveZoneSet = { discipline: ZoneDisc; zones: ZoneItem[]; reference: ZoneRef | null; effectiveFrom: string }
export type ZoneVersion = { discipline: ZoneDisc; effectiveFrom: string }
export type ZonesList = { current: EffectiveZoneSet[]; history: ZoneVersion[] }

export type ZoneRowData = {
  discipline: ZoneDisc
  label: string
  count: number
  /** Referencia grande (FTP, ritmo umbral, CSS) o null si no se guardó. */
  reference: { name: string; value: string } | null
  limits: ZoneLimit[]
  unit: string
  /** Umbrales legibles por zona, p. ej. "Z1 · 120–150 lpm"; null si la zona no trae valores. */
  thresholds: { zone: number; text: string | null }[]
  effectiveFrom: string
  /** Nº de versión (1 = primera) según el historial de la disciplina. */
  version: number | null
  /** Nº de zonas del atleta ≠ el del modelo del equipo. */
  stale: boolean
  /** Semanas enteras desde `effectiveFrom`; null si no se pasó `today` o la fecha no es válida. */
  ageWeeks: number | null
  /** Más de 8 semanas desde la última versión (V39): conviene retestear. */
  old: boolean
}

/** Umbral de "zonas viejas" por antigüedad (V39). */
export const OLD_ZONES_WEEKS = 8
const WEEK_MS = 7 * 86_400_000

/** Semanas enteras entre `effectiveFrom` y `today` (YYYY-MM-DD, UTC); null si alguna fecha es inválida. */
export function zoneAgeWeeks(effectiveFrom: string, today: string): number | null {
  const a = Date.parse(`${effectiveFrom.slice(0, 10)}T00:00:00Z`)
  const b = Date.parse(`${today.slice(0, 10)}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  return Math.max(0, Math.floor((b - a) / WEEK_MS))
}

/** Estrictamente más de 8 semanas (8 semanas justas aún no es vieja). */
export function isOldZones(effectiveFrom: string, today: string): boolean {
  const a = Date.parse(`${effectiveFrom.slice(0, 10)}T00:00:00Z`)
  const b = Date.parse(`${today.slice(0, 10)}T00:00:00Z`)
  return Number.isFinite(a) && Number.isFinite(b) && b - a > OLD_ZONES_WEEKS * WEEK_MS
}

const range = (min: number | undefined, max: number | undefined, f: (n: number) => string, unit: string): string | null => {
  if (min === undefined && max === undefined) return null
  if (min !== undefined && max !== undefined) return `${f(min)}–${f(max)}${unit}`
  return min !== undefined ? `≥ ${f(min)}${unit}` : `≤ ${f(max!)}${unit}`
}
const int = (n: number) => String(Math.round(n))

/** Eje de la barra y texto por zona según disciplina: natación ritmo/100 m, ciclismo potencia, carrera FC (o ritmo). */
function metric(d: ZoneDisc, z: ZoneItem): { min?: number; max?: number; text: string | null } {
  const pace = () => range(z.paceMin, z.paceMax, formatClock, d === "swim" ? "/100 m" : "/km")
  const hr = () => range(z.hrMin, z.hrMax, int, " lpm")
  const power = () => range(z.powerMin, z.powerMax, int, " W")
  if (d === "swim") return z.paceMin !== undefined || z.paceMax !== undefined ? { min: z.paceMin, max: z.paceMax, text: pace() } : { min: z.hrMin, max: z.hrMax, text: hr() }
  if (d === "bike") return z.powerMin !== undefined || z.powerMax !== undefined ? { min: z.powerMin, max: z.powerMax, text: power() } : { min: z.hrMin, max: z.hrMax, text: hr() }
  return z.hrMin !== undefined || z.hrMax !== undefined ? { min: z.hrMin, max: z.hrMax, text: hr() } : { min: z.paceMin, max: z.paceMax, text: pace() }
}

const metricUnit = (d: ZoneDisc, zs: ZoneItem[]): string => {
  const usesFirst = zs.find((z) => metric(d, z).text !== null)
  if (!usesFirst) return ""
  const text = metric(d, usesFirst).text ?? ""
  return text.includes("/100 m") ? "/100 m" : text.includes("/km") ? "/km" : text.includes("lpm") ? "lpm" : text.includes("W") ? "W" : ""
}

export function zoneLimits(d: ZoneDisc, zones: ZoneItem[]): ZoneLimit[] {
  return zones.map((z) => {
    const m = metric(d, z)
    return { min: m.min, max: m.max }
  })
}

export function formatReference(d: ZoneDisc, ref: ZoneRef | null): { name: string; value: string } | null {
  if (!ref) return null
  if (d === "bike" && ref.ftp !== undefined) return { name: "FTP", value: `${int(ref.ftp)} W` }
  if (d === "run" && ref.thresholdPaceSecondsPerKm !== undefined) return { name: "Ritmo umbral", value: `${formatClock(ref.thresholdPaceSecondsPerKm)}/km` }
  if (d === "swim" && ref.cssSecondsPer100m !== undefined) return { name: "CSS", value: `${formatClock(ref.cssSecondsPer100m)}/100 m` }
  if (ref.hrThreshold !== undefined) return { name: "FC umbral", value: `${int(ref.hrThreshold)} lpm` }
  return null
}

export function isStaleZoneCount(athleteCount: number, modelCount: number | null): boolean {
  return modelCount !== null && athleteCount !== modelCount
}

/** Versión (1 = primera) de la vigente dentro del historial de su disciplina; null si no aparece. */
export function versionNumber(history: ZoneVersion[], d: ZoneDisc, effectiveFrom: string): number | null {
  const dates = [...new Set(history.filter((h) => h.discipline === d).map((h) => h.effectiveFrom))].sort()
  const i = dates.indexOf(effectiveFrom)
  return i < 0 ? null : i + 1
}

/** Una fila por disciplina con zonas (en el orden natación, ciclismo, carrera). Sin zonas guardadas no hay fila. */
export function buildZoneRows(list: ZonesList, modelCount: number | null, today?: string): ZoneRowData[] {
  const rows: ZoneRowData[] = []
  for (const d of ZONE_DISCS) {
    const set = list.current.find((c) => c.discipline === d)
    if (!set || set.zones.length === 0) continue
    rows.push({
      discipline: d,
      label: ZONE_DISC_LABEL[d],
      count: set.zones.length,
      reference: formatReference(d, set.reference),
      limits: zoneLimits(d, set.zones),
      unit: metricUnit(d, set.zones),
      thresholds: set.zones.map((z) => ({ zone: z.zone, text: metric(d, z).text })),
      effectiveFrom: set.effectiveFrom,
      version: versionNumber(list.history, d, set.effectiveFrom),
      stale: isStaleZoneCount(set.zones.length, modelCount),
      ageWeeks: today ? zoneAgeWeeks(set.effectiveFrom, today) : null,
      old: today ? isOldZones(set.effectiveFrom, today) : false,
    })
  }
  return rows
}

export function asZoneCount(n: number): ZoneCount | null {
  return n === 5 || n === 7 || n === 8 || n === 10 ? n : null
}

export function staleMessage(rows: ZoneRowData[], modelCount: number | null): string | null {
  const stale = rows.filter((r) => r.stale)
  if (stale.length === 0 || modelCount === null) return null
  const names = stale.map((r) => `${r.label} (${r.count})`).join(", ")
  return `Zonas viejas: el equipo usa ${modelCount} zonas y estas tienen otro número: ${names}. Recalcúlalas para que la carga sea comparable.`
}

/** Aviso por antigüedad (V39): disciplinas con zonas de hace más de 8 semanas; null si ninguna. */
export function oldZonesMessage(rows: ZoneRowData[]): string | null {
  const old = rows.filter((r) => r.old)
  if (old.length === 0) return null
  const names = old.map((r) => `${r.label} (${r.ageWeeks ?? "8+"} sem)`).join(", ")
  return `Zonas viejas: llevan más de ${OLD_ZONES_WEEKS} semanas sin actualizarse: ${names}. Conviene testear antes de que la carga estimada pierda sentido.`
}

/** Fecha de hoy en UTC (YYYY-MM-DD) para el aviso cuando la vista no trae `today` del API. */
export const todayIso = (now: Date = new Date()): string => now.toISOString().slice(0, 10)

// ── Vista de equipo ──────────────────────────────────────────────────────────

export type TeamZoneAthlete = { athleteId: string; name: string }

/** Atletas "por actualizar" primero (A–Z dentro de cada grupo). */
export function sortTeamZones(athletes: TeamZoneAthlete[], staleIds: ReadonlySet<string>): TeamZoneAthlete[] {
  return [...athletes].sort((a, b) => Number(staleIds.has(b.athleteId)) - Number(staleIds.has(a.athleteId)) || a.name.localeCompare(b.name, "es"))
}

export function teamZonesSummary(total: number, stale: number, old = 0): string {
  if (total === 0) return "Aún no hay atletas en el equipo."
  const parts: string[] = []
  if (stale > 0) parts.push(`${stale} de ${total} ${total === 1 ? "atleta" : "atletas"} por actualizar`)
  if (old > 0) parts.push(`${old} con zonas viejas (más de ${OLD_ZONES_WEEKS} semanas)`)
  if (parts.length === 0) return "Todas las zonas están al día con el modelo del equipo."
  return `${parts.join("; ")}.`
}

// ── Vista de equipo por antigüedad (V39): la vejez depende solo de la fecha de la última versión ──

export type ZoneFilter = "all" | "old" | "none"

/** "Actualizado hace 3 sem" / "Actualizado esta semana"; sin edad calculable, no inventa nada. */
export function ageText(weeks: number | null): string {
  if (weeks === null) return "Sin fecha de actualización"
  return weeks < 1 ? "Actualizado esta semana" : `Actualizado hace ${weeks} sem`
}

/** Atleta con zonas viejas = alguna disciplina con la última versión de hace más de 8 semanas. */
export const hasOldZones = (rows: ZoneRowData[]): boolean => rows.some((r) => r.old)

export function matchesZoneFilter(rows: ZoneRowData[], f: ZoneFilter): boolean {
  return f === "all" || (f === "old" ? hasOldZones(rows) : rows.length === 0)
}

/** Primero con zonas viejas, luego sin zonas, luego el resto (A–Z dentro de cada grupo). */
export function sortByZoneUrgency<T extends { name: string; rows: ZoneRowData[] }>(items: T[]): T[] {
  const rank = (x: T) => (hasOldZones(x.rows) ? 0 : x.rows.length === 0 ? 1 : 2)
  return [...items].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "es"))
}

export function teamAgeSummary(total: number, old: number, none: number): string {
  if (total === 0) return "Aún no hay atletas en el equipo."
  const parts: string[] = []
  if (old > 0) parts.push(`${old} con zonas viejas (más de ${OLD_ZONES_WEEKS} semanas sin actualizar)`)
  if (none > 0) parts.push(`${none} sin zonas guardadas`)
  return parts.length === 0 ? `Las zonas de los ${total} atletas están al día (actualizadas en las últimas ${OLD_ZONES_WEEKS} semanas).` : `${parts.join("; ")}.`
}

// ── Tests → zonas (T4.3, V27/V51/V61) ────────────────────────────────────────

export type TestKind = "ftp" | "threshold_pace" | "css" | "hr_max" | "other"
export const TEST_KIND_LABEL: Record<TestKind, string> = { ftp: "FTP", threshold_pace: "Ritmo de umbral", css: "CSS", hr_max: "FC máxima", other: "Otro" }
export type TestLike = {
  id: string
  discipline: string
  kind: TestKind
  testDate: string
  status: "planned" | "done" | "cancelled"
  result: ZoneRef | null
  zoneSetId: string | null
}
export type TestRowData = {
  id: string
  discipline: ZoneDisc
  disciplineLabel: string
  kindLabel: string
  testDate: string
  /** Dato del test legible ("260 W"); null si no trae. */
  value: string | null
  confirmed: boolean
  canPropose: boolean
}

const isZoneDisc = (d: string): d is ZoneDisc => d === "swim" || d === "bike" || d === "run"

function testValue(t: TestLike): string | null {
  const r = t.result
  if (!r) return null
  if (t.kind === "ftp" && r.ftp !== undefined) return `${int(r.ftp)} W`
  if (t.kind === "threshold_pace" && r.thresholdPaceSecondsPerKm !== undefined) return `${formatClock(r.thresholdPaceSecondsPerKm)}/km`
  if (t.kind === "css" && r.cssSecondsPer100m !== undefined) return `${formatClock(r.cssSecondsPer100m)}/100 m`
  if (t.kind === "hr_max" && r.hrMax !== undefined) return `${int(r.hrMax)} lpm`
  return null
}

/** Tests hechos de disciplinas con zonas, del más reciente al más antiguo. Solo los de tipo con dato proponen zonas. */
export function buildTestRows(tests: TestLike[]): TestRowData[] {
  return tests
    .filter((t) => t.status === "done" && isZoneDisc(t.discipline))
    .sort((a, b) => (a.testDate < b.testDate ? 1 : a.testDate > b.testDate ? -1 : 0))
    .map((t) => {
      const discipline = t.discipline as ZoneDisc
      const value = testValue(t)
      return {
        id: t.id,
        discipline,
        disciplineLabel: ZONE_DISC_LABEL[discipline],
        kindLabel: TEST_KIND_LABEL[t.kind],
        testDate: t.testDate,
        value,
        confirmed: t.zoneSetId !== null,
        canPropose: t.kind !== "other" && value !== null && t.zoneSetId === null,
      }
    })
}

export type ProposalZone = ZoneItem & { label?: string }
export type ProposalLike = { discipline: ZoneDisc; current: { zones: ZoneItem[] } | null; proposed: ProposalZone[] }
export type ProposalRow = { zone: number; label: string; current: string | null; next: string | null }

/** Una fila por zona nueva: rango actual (misma zona, si hay) contra el nuevo. */
export function buildProposalRows(p: ProposalLike): ProposalRow[] {
  return p.proposed.map((z) => {
    const cur = p.current?.zones.find((c) => c.zone === z.zone)
    return { zone: z.zone, label: z.label ?? `Z${z.zone}`, current: cur ? metric(p.discipline, cur).text : null, next: metric(p.discipline, z).text }
  })
}

type Key = "hrMin" | "hrMax" | "paceMin" | "paceMax" | "powerMin" | "powerMax"
/** Par de claves editable de la zona: el mismo eje que muestra `metric`. */
export function primaryKeys(d: ZoneDisc, z: ZoneItem): { min: Key; max: Key; pace: boolean } {
  const hasPace = z.paceMin !== undefined || z.paceMax !== undefined
  const hasPower = z.powerMin !== undefined || z.powerMax !== undefined
  const hasHr = z.hrMin !== undefined || z.hrMax !== undefined
  if (d === "swim" && hasPace) return { min: "paceMin", max: "paceMax", pace: true }
  if (d === "bike" && hasPower) return { min: "powerMin", max: "powerMax", pace: false }
  if (d === "run" && hasHr) return { min: "hrMin", max: "hrMax", pace: false }
  if (hasPace) return { min: "paceMin", max: "paceMax", pace: true }
  if (hasPower) return { min: "powerMin", max: "powerMax", pace: false }
  return { min: "hrMin", max: "hrMax", pace: false }
}

/** "4:30" → 270; "270" → 270; vacío o inválido → null. */
export function parseEditValue(raw: string, pace: boolean): number | null {
  const s = raw.trim()
  if (!s) return null
  const m = /^(\d+):([0-5]\d)$/.exec(s)
  if (m && pace) return Number(m[1]) * 60 + Number(m[2])
  return /^\d+$/.test(s) ? Number(s) : null
}

export const formatEditValue = (v: number | undefined, pace: boolean): string => (v === undefined ? "" : pace ? formatClock(v) : String(Math.round(v)))

/** Cambia el mínimo o el máximo del eje principal de una zona; no muta la entrada. Valor inválido deja la zona igual. */
export function editZone(d: ZoneDisc, zones: ProposalZone[], zone: number, side: "min" | "max", raw: string): ProposalZone[] {
  return zones.map((z) => {
    if (z.zone !== zone) return z
    const k = primaryKeys(d, z)
    const v = parseEditValue(raw, k.pace)
    return v === null ? z : { ...z, [side === "min" ? k.min : k.max]: v }
  })
}

/** Mensaje si alguna zona tiene el mínimo por encima del máximo en su eje principal; null si todo cuadra. */
export function zonesEditError(d: ZoneDisc, zones: ProposalZone[]): string | null {
  for (const z of zones) {
    const k = primaryKeys(d, z)
    const lo = z[k.min]
    const hi = z[k.max]
    if (lo !== undefined && hi !== undefined && lo > hi) return `Zona ${z.zone}: el mínimo no puede superar al máximo`
  }
  return null
}

/** ¿El coach cambió algo respecto a la propuesta? Solo entonces se envían las zonas ajustadas. */
export const zonesChanged = (a: ProposalZone[], b: ProposalZone[]): boolean => JSON.stringify(a) !== JSON.stringify(b)

export function describeZonesError(e: unknown): string {
  const code = (e as { data?: { code?: string } } | null)?.data?.code
  const msg = e instanceof Error ? e.message : ""
  if (code === "CONFLICT") return "Las zonas de este test ya se confirmaron."
  if (code === "FORBIDDEN") return "Solo los coaches del equipo pueden confirmar zonas."
  return msg || "No se pudo completar la acción. Intenta de nuevo."
}
