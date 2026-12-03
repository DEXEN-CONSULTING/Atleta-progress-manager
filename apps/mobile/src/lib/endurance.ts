// Datos y cálculos puros de la vista de resistencia (natación, ciclismo y carrera): colores y nombres por
// disciplina, zonas, secciones de la sesión y rangos de zonas. Sin React ni API: solo funciones sobre lo que
// ya devuelve la API (`discipline`, `endurance`, `lines`, `estimate`); el texto de cada paso (`lines`) viene
// renderizado del servidor y aquí no se vuelve a calcular. Ver docs/multideporte/decisiones.md (D55).
import type { EnduranceContent, EnduranceNode, EnduranceStep } from "@atleta/db/schema"
import { formatClock, formatDistance, type EnduranceEstimate } from "@atleta/endurance"

export type Discipline = "strength" | "swim" | "bike" | "run"
export type EnduranceDisciplineKey = Exclude<Discipline, "strength">

export const isEnduranceDiscipline = (d: string | null | undefined): d is EnduranceDisciplineKey =>
  d === "swim" || d === "bike" || d === "run"

// Paleta de datos por disciplina (#0B8EA0, #D02F6B, #E0601E, #7B3FC4) aclarada para que el texto y los iconos
// pasen AA (≥ 4,5:1) sobre las tarjetas oscuras (#14181f).
export const DISCIPLINES: Record<EnduranceDisciplineKey, { name: string; color: string; base: string }> = {
  swim: { name: "Natación", color: "#3CC1D4", base: "#0B8EA0" },
  bike: { name: "Ciclismo", color: "#F0709F", base: "#D02F6B" },
  run: { name: "Carrera", color: "#F28A55", base: "#E0601E" },
}

/** Z1–Z8 de la paleta de intensidad; Z9 y Z10 (hasta 10 zonas) siguen la misma rampa. */
export const ZONE_COLORS = [
  "#C6DDF0", "#8EBFE3", "#E5D77E", "#F3B95F", "#EE8A48", "#DD5F37", "#BF3A2F", "#8A1C2B", "#6B1422", "#4F0F1A",
] as const
export const REST_COLOR = "#5a6576"
export const UNZONED_COLOR = "#9aa7b8"

export const zoneColor = (zone: number) => ZONE_COLORS[Math.min(Math.max(zone, 1), ZONE_COLORS.length) - 1]!

/** Texto legible (oscuro o blanco) sobre un fondo `#rrggbb`, el de mayor contraste. */
export function readableOn(bg: string): string {
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const l = lum(bg)
  const dark = "#08090c"
  const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  return contrast(l, lum(dark)) >= contrast(l, 1) ? dark : "#ffffff"
}

/* ---------- Duración, distancia y ambiente ---------- */

/** `52 min`, `1 h 15 min`. Redondea a minutos (mínimo 1 si hay algo). */
export function formatMinutes(totalSeconds: number): string {
  const min = Math.max(1, Math.round(totalSeconds / 60))
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 0) return `${min} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

/** `≈52 min · 7.6 km` (≈ si la estimación usó ritmos por defecto). Sin medida: `Sin medida`. */
export function summaryText(e: Pick<EnduranceEstimate, "durationSeconds" | "distanceMeters" | "estimated">): string {
  const parts: string[] = []
  if (e.durationSeconds > 0) parts.push(formatMinutes(e.durationSeconds))
  if (e.distanceMeters > 0) parts.push(formatDistance(e.distanceMeters))
  if (parts.length === 0) return "Sin medida"
  return `${e.estimated ? "≈" : ""}${parts.join(" · ")}`
}

/** Español de México, igual que la web (docs/terminologia-ui.md); ambientes reales: ENDURANCE_ENVIRONMENTS de la API. */
export function environmentLabel(env: EnduranceContent["environment"], discipline: EnduranceDisciplineKey): string | null {
  switch (env) {
    case "pool_25": return "Alberca 25 m"
    case "pool_50": return "Alberca 50 m"
    case "open_water": return "Aguas abiertas"
    case "indoor": return discipline === "bike" ? "Rodillo" : discipline === "run" ? "Caminadora" : "Interior"
    case "outdoor": return "Exterior"
    case "track": return "Pista"
    case "trail": return "Sendero"
    default: return null
  }
}

/* ---------- Zonas del estimate ---------- */

export type ZoneShare = { zone: number; seconds: number }

/** Zonas con trabajo, de la menor a la mayor. `byZone` llega por JSON (claves de texto). */
export function zoneShares(estimate: Pick<EnduranceEstimate, "byZone">): ZoneShare[] {
  return Object.entries(estimate.byZone ?? {})
    .map(([zone, v]) => ({ zone: Number(zone), seconds: v.seconds }))
    .filter((z) => Number.isFinite(z.zone) && z.seconds > 0)
    .sort((a, b) => a.zone - b.zone)
}

/** La zona con más minutos (a igualdad, la menor). `null` si no hay trabajo por zona. */
export function primaryZone(shares: ZoneShare[]): number | null {
  let best: ZoneShare | null = null
  for (const s of shares) if (best === null || s.seconds > best.seconds) best = s
  return best?.zone ?? null
}

export type BarSegment = { key: string; label: string; color: string; seconds: number; fraction: number; zone: number | null }

/** Segmentos de la barra de intensidad: una por zona, más trabajo sin zona y descansos (gris). */
export function intensitySegments(estimate: Pick<EnduranceEstimate, "byZone" | "unzoned" | "restSeconds">): BarSegment[] {
  const raw: Omit<BarSegment, "fraction">[] = zoneShares(estimate).map((z) => ({
    key: `z${z.zone}`, label: `Z${z.zone}`, color: zoneColor(z.zone), seconds: z.seconds, zone: z.zone,
  }))
  if (estimate.unzoned.seconds > 0) raw.push({ key: "unzoned", label: "Sin zona", color: UNZONED_COLOR, seconds: estimate.unzoned.seconds, zone: null })
  if (estimate.restSeconds > 0) raw.push({ key: "rest", label: "Descanso", color: REST_COLOR, seconds: estimate.restSeconds, zone: null })
  const total = raw.reduce((s, r) => s + r.seconds, 0)
  return raw.map((r) => ({ ...r, fraction: total > 0 ? r.seconds / total : 0 }))
}

/* ---------- Secciones de la sesión ---------- */

export type SectionKey = "warmup" | "drills" | "main" | "cooldown"
export const SECTION_TITLES: Record<SectionKey, string> = {
  warmup: "Calentamiento",
  drills: "Técnica",
  main: "Principal",
  cooldown: "Vuelta a la calma",
}

export type ZoneSpan = { from: number; to: number }
export type SectionItem = { line: string; zone: ZoneSpan | null; notes: string[] }
export type Section = { key: SectionKey | null; title: string | null; items: SectionItem[] }

const sectionOfPhase = (p: EnduranceStep["phase"]): SectionKey =>
  p === "warmup" ? "warmup" : p === "drills" ? "drills" : p === "main" ? "main" : "cooldown"

function stepsOf(node: EnduranceNode): EnduranceStep[] {
  return node.type === "step" ? [node] : node.steps.flatMap(stepsOf)
}

/** Rango de zonas que toca un paso o bloque (`null` si ningún paso trae zona). */
export function zoneSpan(node: EnduranceNode): ZoneSpan | null {
  const zs = stepsOf(node).flatMap((s) => [s.target?.zone, s.target?.zoneTo]).filter((z): z is number => typeof z === "number")
  return zs.length ? { from: Math.min(...zs), to: Math.max(...zs) } : null
}

/**
 * Agrupa los pasos de primer nivel en secciones (Calentamiento / Principal / Vuelta a la calma; Técnica si hay
 * `drills`) por su `phase`, en el orden en que vienen. `lines` trae un texto por cada nodo de primer nivel
 * (`render` de @atleta/endurance), así que `lines[i]` es el de `steps[i]`; si no coinciden (no debería pasar),
 * se muestran todas las líneas en una sola lista sin secciones.
 *
 * Limitación: un `repeat` con fases mixtas (p. ej. un bloque cuyos pasos son de calentamiento y principal) cae
 * entero en la sección de la fase de su primer paso (`stepsOf(node)[0]`); no se parte en dos secciones.
 */
export function sectionsFor(endurance: Pick<EnduranceContent, "steps">, lines: string[]): Section[] {
  const steps = endurance.steps
  if (steps.length !== lines.length) {
    return lines.length ? [{ key: null, title: null, items: lines.map((line) => ({ line, zone: null, notes: [] })) }] : []
  }
  const out: Section[] = []
  steps.forEach((node, i) => {
    const first = stepsOf(node)[0]
    const key = first ? sectionOfPhase(first.phase) : "main"
    const item: SectionItem = {
      line: lines[i]!,
      zone: zoneSpan(node),
      notes: stepsOf(node).map((s) => s.notes?.trim()).filter((n): n is string => !!n),
    }
    const last = out[out.length - 1]
    if (last && last.key === key) last.items.push(item)
    else out.push({ key, title: SECTION_TITLES[key], items: [item] })
  })
  return out
}

export const zoneSpanLabel = (z: ZoneSpan) => (z.from === z.to ? `Z${z.from}` : `Z${z.from}–Z${z.to}`)

/* ---------- RPE ---------- */

export const RPE_LABELS: Record<number, string> = {
  1: "Muy fácil", 2: "Fácil", 3: "Suave", 4: "Cómodo", 5: "Moderado",
  6: "Algo duro", 7: "Duro", 8: "Muy duro", 9: "Casi máximo", 10: "Máximo",
}

/* ---------- Mis zonas ---------- */

export type ZoneRow = { zone: number; label: string | null; main: string | null; hr: string | null }

const span = (a?: number, b?: number): string | null => {
  if (a === undefined && b === undefined) return null
  if (a === undefined || b === undefined || a === b) return String(a ?? b)
  return `${a}–${b}`
}

type ZoneJson = { zone: number; label?: string; hrMin?: number; hrMax?: number; paceMin?: number; paceMax?: number; powerMin?: number; powerMax?: number }

/** Ritmo `m:ss` con la unidad; `paceMin` es el más rápido (el primero del rango). Una sola cota se muestra sola. */
export function formatPaceRange(discipline: EnduranceDisciplineKey, min?: number, max?: number): string | null {
  if (min === undefined && max === undefined) return null
  const unit = discipline === "swim" ? "/100 m" : "/km"
  const fast = min ?? max!
  const slow = max ?? min!
  return fast === slow ? `${formatClock(fast)} ${unit}` : `${formatClock(fast)}–${formatClock(slow)} ${unit}`
}

/** Filas de la tabla de zonas: natación y carrera por ritmo, ciclismo por potencia (W); la FC siempre aparte. */
export function zoneRows(discipline: EnduranceDisciplineKey, zones: ZoneJson[]): ZoneRow[] {
  return [...zones].sort((a, b) => a.zone - b.zone).map((z) => {
    const hr = span(z.hrMin, z.hrMax)
    const power = span(z.powerMin, z.powerMax)
    const pace = formatPaceRange(discipline, z.paceMin, z.paceMax)
    const main = discipline === "bike" ? (power ? `${power} W` : null) : pace
    return { zone: z.zone, label: z.label ?? null, main, hr: hr ? `${hr} lpm` : null }
  })
}

type ReferenceJson = { hrMax?: number; hrThreshold?: number; ftp?: number; thresholdPaceSecondsPerKm?: number; cssSecondsPer100m?: number }

/** Datos de origen de las zonas que aplican a la disciplina (FTP, ritmo umbral, CSS, FC máx.). */
export function referenceItems(discipline: EnduranceDisciplineKey, ref: ReferenceJson | null | undefined): { label: string; value: string }[] {
  if (!ref) return []
  const out: { label: string; value: string }[] = []
  if (discipline === "bike" && ref.ftp) out.push({ label: "FTP", value: `${ref.ftp} W` })
  if (discipline === "run" && ref.thresholdPaceSecondsPerKm) out.push({ label: "Ritmo umbral", value: `${formatClock(ref.thresholdPaceSecondsPerKm)} /km` })
  if (discipline === "swim" && ref.cssSecondsPer100m) out.push({ label: "CSS", value: `${formatClock(ref.cssSecondsPer100m)} /100 m` })
  if (ref.hrThreshold) out.push({ label: "FC umbral", value: `${ref.hrThreshold} lpm` })
  if (ref.hrMax) out.push({ label: "FC máx.", value: `${ref.hrMax} lpm` })
  return out
}

/** Orden de las pestañas de "Mis zonas". */
export const ZONE_TAB_ORDER: EnduranceDisciplineKey[] = ["run", "bike", "swim"]
