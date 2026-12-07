// Formato de resistencia para la web: ritmos, potencia, FC, zonas, disciplinas y paleta del rediseño del coach.
// Reutiliza los formateadores de @atleta/endurance (redondean al segundo: 59,6 s sale "1:00", no "0:60").
import { formatClock, formatDistance, formatDuration, type AthleteZone, type EnduranceEstimate, type ZoneVolume } from "@atleta/endurance"

export { formatClock, formatDistance, formatDuration }

export type EnduranceDiscipline = "swim" | "bike" | "run"
export type Discipline = "strength" | EnduranceDiscipline

// ─── Paleta ───────────────────────────────────────────────────────────────────

export const DISCIPLINE_COLORS: Record<Discipline, string> = {
  strength: "#7B3FC4",
  swim: "#0B8EA0",
  bike: "#D02F6B",
  run: "#E0601E",
}

/** Z1–Z10 (índice 0 = Z1). */
export const ZONE_COLORS = ["#C6DDF0", "#8EBFE3", "#E5D77E", "#F3B95F", "#EE8A48", "#DD5F37", "#BF3A2F", "#8A1C2B", "#6B1422", "#4F0F1A"] as const

/** Color de una zona (1..); las zonas fuera de 1–10 usan la más cercana. */
export function zoneColor(zone: number): string {
  const i = Math.min(ZONE_COLORS.length, Math.max(1, Math.round(zone))) - 1
  return ZONE_COLORS[i]!
}

// ─── Disciplina ───────────────────────────────────────────────────────────────

export const DISCIPLINE_LABELS: Record<Discipline, string> = {
  strength: "Fuerza",
  swim: "Natación",
  bike: "Ciclismo",
  run: "Carrera",
}

/** Etiqueta de la disciplina; sin valor es fuerza y una desconocida cae en "Resistencia". */
export function disciplineLabel(discipline: string | null | undefined): string {
  return DISCIPLINE_LABELS[(discipline ?? "strength") as Discipline] ?? "Resistencia"
}

// ─── Valores ──────────────────────────────────────────────────────────────────

/** Ritmo por km: `5:30/km`. */
export function formatPacePerKm(secondsPerKm: number): string {
  return `${formatClock(secondsPerKm)}/km`
}

/** Ritmo por 100 m: `1:45/100 m`. */
export function formatPacePer100m(secondsPer100m: number): string {
  return `${formatClock(secondsPer100m)}/100 m`
}

export function formatPower(watts: number): string {
  return `${Math.round(watts)} W`
}

export function formatHeartRate(bpm: number): string {
  return `${Math.round(bpm)} lpm`
}

/** Antepone "≈" cuando el valor es una estimación con rangos genéricos. */
export function approx(text: string, estimated: boolean | undefined): string {
  return estimated ? `≈${text}` : text
}

// ─── Zonas ────────────────────────────────────────────────────────────────────

const rounded = (n: number) => Math.round(n)

function numRange(min: number | undefined, max: number | undefined, unit: string): string | null {
  const a = min === undefined ? undefined : rounded(min)
  const b = max === undefined ? undefined : rounded(max)
  if (a === undefined && b === undefined) return null
  if (b === undefined) return `≥ ${a} ${unit}`
  if (a === undefined) return `≤ ${b} ${unit}`
  return a === b ? `${a} ${unit}` : `${a}–${b} ${unit}`
}

// `paceMin` es el ritmo más rápido (menos segundos); `paceMax`, el más lento
function paceRange(z: AthleteZone, unit: string): string | null {
  const { paceMin: fast, paceMax: slow } = z
  if (fast === undefined && slow === undefined) return null
  if (slow === undefined) return `${formatClock(fast!)}${unit} o más lento`
  if (fast === undefined) return `${formatClock(slow)}${unit} o más rápido`
  const a = formatClock(fast)
  const b = formatClock(slow)
  return a === b ? `${a}${unit}` : `${a}–${b}${unit}`
}

/**
 * Rango legible de una zona: natación ritmo /100 m, ciclismo potencia, carrera FC, con respaldo en FC (o ritmo
 * en carrera), como la notación de la API. Las zonas abiertas salen con `≥`/`≤` o "o más lento/rápido".
 * `null` si la zona no trae ningún valor para esa disciplina.
 */
export function formatZoneRange(discipline: EnduranceDiscipline, z: AthleteZone): string | null {
  const hr = () => numRange(z.hrMin, z.hrMax, "lpm")
  const power = () => numRange(z.powerMin, z.powerMax, "W")
  const pace = () => paceRange(z, discipline === "swim" ? "/100 m" : "/km")
  if (discipline === "swim") return pace() ?? hr()
  if (discipline === "bike") return power() ?? hr()
  return hr() ?? pace()
}

/** "Z3" o, con `zoneTo`, "Z3–Z5". */
export function zoneLabel(zone: number, zoneTo?: number): string {
  return zoneTo !== undefined && zoneTo !== zone ? `Z${zone}–Z${zoneTo}` : `Z${zone}`
}

export type ZoneBreakdownRow = { zone: number; seconds: number; meters: number; minutes: number; km: number }

/**
 * Minutos y km por zona a partir de `estimate.byZone` (las claves pueden llegar como texto), de la zona menor
 * a la mayor, sin las zonas vacías. `minutes` va redondeado al minuto y `km` a 2 decimales; `seconds` y `meters`
 * conservan el valor exacto (para dibujar proporciones).
 */
export function zoneBreakdown(byZone: EnduranceEstimate["byZone"] | Record<string, ZoneVolume> | null | undefined): ZoneBreakdownRow[] {
  if (!byZone) return []
  return Object.entries(byZone)
    .map(([k, v]) => ({ zone: Number(k), seconds: v.seconds, meters: v.meters }))
    .filter((r) => Number.isFinite(r.zone) && (r.seconds > 0 || r.meters > 0))
    .sort((a, b) => a.zone - b.zone)
    .map((r) => ({ ...r, minutes: Math.round(r.seconds / 60), km: Math.round(r.meters / 10) / 100 }))
}

/** `45 min` de una duración en segundos (minutos enteros; 59,6 s sale "1 min"). */
export function formatMinutes(seconds: number): string {
  return `${Math.round(seconds / 60)} min`
}

/** `12,5 km`/`800 m` con coma decimal: usa la distancia de @atleta/endurance (punto) y la pasa a coma. */
export function formatKm(meters: number): string {
  return formatDistance(meters).replace(".", ",")
}

// ─── Ambiente e intensidad ────────────────────────────────────────────────────

// Español de México, igual que la app (docs/terminologia-ui.md). Ambientes reales: ENDURANCE_ENVIRONMENTS de la API.
const ENVIRONMENT_LABELS: Record<string, string> = {
  pool_25: "Alberca 25 m",
  pool_50: "Alberca 50 m",
  open_water: "Aguas abiertas",
  outdoor: "Exterior",
  track: "Pista",
  trail: "Sendero",
}

/** Etiqueta del ambiente del entrenamiento; null si no hay ambiente. "Bajo techo" depende de la disciplina (rodillo o caminadora). Uno desconocido se muestra tal cual. */
export function environmentLabel(environment: string | null | undefined, discipline?: string | null): string | null {
  if (!environment) return null
  if (environment === "indoor") return discipline === "bike" ? "Rodillo" : discipline === "run" ? "Caminadora" : "Interior"
  return ENVIRONMENT_LABELS[environment] ?? environment
}

export type IntensitySegment = { zone: number; seconds: number; fraction: number }

/**
 * Segmentos de la barra de intensidad de una sesión: tiempo por zona (`estimate.byZone`) como fracción del trabajo
 * por zona. Vacío si no hay tiempo en zonas.
 */
export function intensitySegments(byZone: EnduranceEstimate["byZone"] | Record<string, ZoneVolume> | null | undefined): IntensitySegment[] {
  const rows = zoneBreakdown(byZone).filter((r) => r.seconds > 0)
  const total = rows.reduce((s, r) => s + r.seconds, 0)
  if (total <= 0) return []
  return rows.map((r) => ({ zone: r.zone, seconds: r.seconds, fraction: r.seconds / total }))
}

/** Duración y distancia en una línea ("≈45 min · 8,5 km"); vacío si la estimación no trae datos. */
export function formatEstimateInline(
  e: { durationSeconds?: number | null; distanceMeters?: number | null; estimated?: boolean | null } | null | undefined,
): string {
  if (!e) return ""
  const parts: string[] = []
  if ((e.durationSeconds ?? 0) > 0) parts.push(formatDuration(e.durationSeconds!))
  if ((e.distanceMeters ?? 0) > 0) parts.push(formatKm(e.distanceMeters!))
  return parts.length === 0 ? "" : approx(parts.join(" · "), e.estimated ?? undefined)
}
