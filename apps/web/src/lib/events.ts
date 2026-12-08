// Eventos globales (lógica pura de la web, sin React): catálogo de etiquetas, portada por deporte y fechas.
// Las claves predefinidas son las mismas de la API (`apps/api/src/services/global-event-rules.ts`).

export type EventSport = "swim" | "bike" | "run"
export type EventVisibility = "public" | "team" | "athlete"

export type TagPreset = { key: string; label: string; sports: EventSport[]; emoji: string }

/** Deporte y sus combinaciones, en el orden en que se ofrecen. */
export const TAG_PRESETS: TagPreset[] = [
  { key: "swim", label: "Natación", sports: ["swim"], emoji: "🏊" },
  { key: "bike", label: "Ciclismo", sports: ["bike"], emoji: "🚴" },
  { key: "run", label: "Carrera", sports: ["run"], emoji: "🏃" },
  { key: "triathlon", label: "Triatlón", sports: ["swim", "bike", "run"], emoji: "🏊🚴🏃" },
  { key: "bike_run", label: "Duatlón", sports: ["run", "bike"], emoji: "🏃🚴" },
  { key: "swim_run", label: "Acuatlón", sports: ["swim", "run"], emoji: "🏊🏃" },
  { key: "swim_bike", label: "Natación + ciclismo", sports: ["swim", "bike"], emoji: "🏊🚴" },
]
const PRESET_BY_KEY = new Map(TAG_PRESETS.map((p) => [p.key, p]))

export const VISIBILITIES: { key: EventVisibility; label: string; hint: string }[] = [
  { key: "public", label: "Pública", hint: "La ven todos los coaches. Para eventos importantes." },
  { key: "team", label: "Mi equipo", hint: "Solo tu equipo: p. ej. una evaluación grupal." },
  { key: "athlete", label: "Un atleta", hint: "Solo tu equipo y un atleta, que queda inscrito." },
]
export const visibilityLabel = (v: string): string => VISIBILITIES.find((x) => x.key === v)?.label ?? v

export const MAX_TAGS = 6

/** Nombre visible de una etiqueta: las predefinidas con su nombre; las libres, tal cual. */
export const tagLabel = (tag: string): string => PRESET_BY_KEY.get(tag)?.label ?? tag
export const isPresetTag = (tag: string): boolean => PRESET_BY_KEY.has(tag)

/** Misma normalización que la API: sin espacios sobrantes ni repetidas (sin distinguir mayúsculas); las predefinidas pasan a clave. */
export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of tags) {
    const t = raw.replace(/\s+/g, " ").trim()
    if (!t) continue
    const value = PRESET_BY_KEY.has(t.toLowerCase()) ? t.toLowerCase() : t
    const k = value.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(value)
  }
  return out
}

/** Quita la etiqueta si está; si no, la agrega (respetando el tope). */
export function toggleTag(tags: readonly string[], tag: string): string[] {
  const k = tag.toLowerCase()
  if (tags.some((t) => t.toLowerCase() === k)) return tags.filter((t) => t.toLowerCase() !== k)
  return tags.length >= MAX_TAGS ? [...tags] : normalizeTags([...tags, tag])
}

// ─── Portada: deporte → emojis y color ──────────────────────────────────────────

export type Cover = { emojis: string; from: string; to: string; label: string }

/** Colores de combinaciones (el triatlón y sus parientes), nuevos respecto de los de disciplina. */
const COMBO_COLOR: Record<string, string> = {
  triathlon: "#3f4fc8",
  bike_run: "#b07a12",
  swim_run: "#1c8a68",
  swim_bike: "#7a54c4",
}
const SPORT_VAR: Record<EventSport, string> = { swim: "var(--cu-swim)", bike: "var(--cu-bike)", run: "var(--cu-run)" }
const NEUTRAL = "#56564f"

const grad = (c: string) => ({ from: c, to: `color-mix(in srgb, ${c} 55%, #111)` })

/**
 * Portada para un evento sin imagen: según su primera etiqueta predefinida (los emojis del deporte y su color).
 * Sin etiqueta de deporte: una bandera de meta sobre gris.
 */
export function coverFor(tags: readonly string[]): Cover {
  const preset = tags.map((t) => PRESET_BY_KEY.get(t)).find((p): p is TagPreset => !!p)
  if (!preset) return { emojis: "🏁", label: "Evento", ...grad(NEUTRAL) }
  const color = preset.sports.length === 1 ? SPORT_VAR[preset.sports[0]!] : COMBO_COLOR[preset.key]!
  return { emojis: preset.emoji, label: preset.label, ...grad(color) }
}
export const coverBackground = (c: Cover): string => `linear-gradient(135deg, ${c.from} 0%, ${c.to} 100%)`

/** Color sólido para la marca del evento en el calendario. */
export const eventColor = (tags: readonly string[]): string => coverFor(tags).from

// ─── Fechas ────────────────────────────────────────────────────────────────────

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"] as const
const parts = (d: string) => ({ y: Number(d.slice(0, 4)), m: Number(d.slice(5, 7)), d: Number(d.slice(8, 10)) })

/** "12 dic 2026", "12 – 14 dic 2026" o "30 nov – 2 dic 2026" (sin año si es el actual). */
export function dateRangeLabel(start: string, end: string, today: string): string {
  const s = parts(start), e = parts(end), t = parts(today)
  const yearOf = (y: number) => (y === t.y ? "" : ` ${y}`)
  if (start === end) return `${s.d} ${MONTHS[s.m - 1]}${yearOf(s.y)}`
  if (s.y === e.y && s.m === e.m) return `${s.d} – ${e.d} ${MONTHS[e.m - 1]}${yearOf(e.y)}`
  if (s.y === e.y) return `${s.d} ${MONTHS[s.m - 1]} – ${e.d} ${MONTHS[e.m - 1]}${yearOf(e.y)}`
  return `${s.d} ${MONTHS[s.m - 1]} ${s.y} – ${e.d} ${MONTHS[e.m - 1]} ${e.y}`
}

const DAY_MS = 86_400_000
const dayNum = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS)

/** Días que dura (inclusivo). */
export const eventLength = (start: string, end: string): number => dayNum(end) - dayNum(start) + 1

/** "En 12 días", "Hoy", "En curso · día 2 de 3", "Terminó hace 4 días". */
export function eventTiming(start: string, end: string, today: string): string {
  if (today < start) {
    const n = dayNum(start) - dayNum(today)
    return n === 1 ? "Mañana" : `En ${n} días`
  }
  if (today <= end) {
    if (start === end) return "Hoy"
    return `En curso · día ${dayNum(today) - dayNum(start) + 1} de ${eventLength(start, end)}`
  }
  const n = dayNum(today) - dayNum(end)
  return n === 1 ? "Terminó ayer" : `Terminó hace ${n} días`
}

/** El evento cubre el día `d`. */
export const coversDay = (e: { startDate: string; endDate: string }, d: string): boolean => e.startDate <= d && d <= e.endDate

// ─── Imagen: reducción en el navegador ─────────────────────────────────────────

/** Tamaños de la imagen guardada (el servidor limita el data URL: ver `MAX_*_CHARS` en la API). */
export const IMAGE_SIZES = { full: { w: 1280, h: 720 }, thumb: { w: 480, h: 270 } } as const

/** Recorte "cover" centrado: cuánto escalar el origen y dónde empezar a dibujarlo en un destino `w × h`. */
export function coverFit(srcW: number, srcH: number, w: number, h: number): { sx: number; sy: number; sw: number; sh: number } {
  const scale = Math.max(w / srcW, h / srcH)
  const sw = w / scale, sh = h / scale
  return { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh }
}

// ─── Errores ───────────────────────────────────────────────────────────────────

/** Mensaje para mostrar de un error de la API (los de validación de zod llegan como un arreglo JSON). */
export function describeEventError(e: unknown): string {
  const code = (e as { data?: { code?: string } } | null)?.data?.code
  const msg = e instanceof Error ? e.message : ""
  if (msg.startsWith("[")) {
    try {
      const first = (JSON.parse(msg) as { message?: unknown }[])[0]?.message
      if (typeof first === "string" && first) return first
    } catch { /* texto que no era JSON: se muestra tal cual */ }
  }
  if (code === "FORBIDDEN") return "Solo el equipo que creó el evento puede cambiarlo."
  if (code === "NOT_FOUND") return "El evento ya no existe o no tienes acceso a él."
  return msg || "No se pudo completar la acción. Intenta de nuevo."
}
