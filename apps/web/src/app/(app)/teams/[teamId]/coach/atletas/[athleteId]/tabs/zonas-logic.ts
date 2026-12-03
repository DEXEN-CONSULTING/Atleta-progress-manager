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
export function buildZoneRows(list: ZonesList, modelCount: number | null): ZoneRowData[] {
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
    })
  }
  return rows
}

export function asZoneCount(n: number): ZoneCount | null {
  return n === 5 || n === 7 || n === 8 ? n : null
}

export function staleMessage(rows: ZoneRowData[], modelCount: number | null): string | null {
  const stale = rows.filter((r) => r.stale)
  if (stale.length === 0 || modelCount === null) return null
  const names = stale.map((r) => `${r.label} (${r.count})`).join(", ")
  return `Zonas viejas: el equipo usa ${modelCount} zonas y estas tienen otro número: ${names}. Recalcúlalas para que la carga sea comparable.`
}

// ── Vista de equipo ──────────────────────────────────────────────────────────

export type TeamZoneAthlete = { athleteId: string; name: string }

/** Atletas "por actualizar" primero (A–Z dentro de cada grupo). */
export function sortTeamZones(athletes: TeamZoneAthlete[], staleIds: ReadonlySet<string>): TeamZoneAthlete[] {
  return [...athletes].sort((a, b) => Number(staleIds.has(b.athleteId)) - Number(staleIds.has(a.athleteId)) || a.name.localeCompare(b.name, "es"))
}

export function teamZonesSummary(total: number, stale: number): string {
  if (total === 0) return "Aún no hay atletas en el equipo."
  if (stale === 0) return "Todas las zonas están al día con el modelo del equipo."
  return `${stale} de ${total} ${total === 1 ? "atleta" : "atletas"} por actualizar.`
}
