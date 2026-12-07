// Lógica pura del calendario del equipo (coach/calendario): estado en la URL, semana, tamaño de filas, columnas del
// grid y cambios optimistas sobre los datos de `sessions.teamRange`. Sin React (probada con node:test).

import { addDays, mondayOf } from "@/lib/week"

export type CalDiscipline = "strength" | "swim" | "bike" | "run"
export type CalStatus = "completed" | "skipped" | "pending" | "missed"

export type CalSession = {
  id: string
  athleteId: string
  date: string
  scheduledTime: string | null
  discipline: CalDiscipline
  routineId: string | null
  routineName: string | null
  category: "evaluation" | "training" | null
  kind: string | null
  position: number
  status: CalStatus
  athleteCount: number
  rpe: number | null
}
export type CalAthlete = { athleteId: string; name: string }
export type CalData = { athletes: CalAthlete[]; sessions: CalSession[] }

export const DAY_LETTERS = ["L", "M", "X", "J", "V", "S", "D"] as const
export const DAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export const isDate = (s: string | null | undefined): s is string => {
  if (!s || !DATE_RE.test(s)) return false
  const t = Date.parse(`${s}T00:00:00Z`)
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s
}

/** Fecha local (YYYY-MM-DD) del dispositivo: es el "hoy" del coach. */
export function localToday(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

// ---------- URL ----------

export type CalState = { from: string; athleteIds: string[]; day: string | null }

export const weekDays = (from: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(from, i))

/** Lee `?semana=&atletas=&dia=`; valores inválidos se ignoran (semana = la de hoy, sin filtro, sin día). */
export function parseCalState(get: (key: string) => string | null, today: string): CalState {
  const raw = get("semana")
  const from = isDate(raw) ? mondayOf(raw) : mondayOf(today)
  const athleteIds = [...new Set((get("atletas") ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 200)
  const dia = get("dia")
  const day = isDate(dia) && weekDays(from).includes(dia) ? dia : null
  return { from, athleteIds, day }
}

/** Query string sin los valores por defecto ("" si todo es por defecto). */
export function calQuery(s: CalState, today: string): string {
  const q = new URLSearchParams()
  if (s.from !== mondayOf(today)) q.set("semana", s.from)
  if (s.athleteIds.length) q.set("atletas", s.athleteIds.join(","))
  if (s.day) q.set("dia", s.day)
  const out = q.toString().replace(/%2C/g, ",")
  return out ? `?${out}` : ""
}

/** "30 nov – 6 dic" o "7 – 13 dic". */
export function weekLabel(from: string): string {
  const to = addDays(from, 6)
  const [, m1, d1] = from.split("-").map(Number)
  const [, m2, d2] = to.split("-").map(Number)
  if (!m1 || !m2) return from
  return m1 === m2 ? `${d1} – ${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}`
}

/** "lunes 30 nov". */
export function dayTitle(date: string): string {
  const idx = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
  const [, m, d] = date.split("-").map(Number)
  return `${DAY_NAMES[idx]} ${d} ${MONTHS[(m ?? 1) - 1]}`
}

// ---------- Presentación ----------

export type RowSize = "xl" | "lg" | "md" | "sm"
/** Cuantos menos atletas se ven, más alta y rica la fila. */
export function rowSize(visibleAthletes: number): RowSize {
  return visibleAthletes <= 2 ? "xl" : visibleAthletes <= 5 ? "lg" : visibleAthletes <= 12 ? "md" : "sm"
}

/** Columnas del grid (solo las 7 de los días): con un día enfocado ese crece y los demás se compactan. */
export function dayColumns(days: string[], focus: string | null): string {
  return days.map((d) => (focus === null ? "minmax(0, 1fr)" : d === focus ? "minmax(0, 4.6fr)" : "minmax(0, 0.55fr)")).join(" ")
}

export const DISCIPLINE_NAME: Record<CalDiscipline, string> = { strength: "Fuerza", swim: "Natación", bike: "Ciclismo", run: "Carrera" }
export const STATUS_TEXT: Record<CalStatus, string> = { completed: "Hecha", pending: "Pendiente", skipped: "Saltada", missed: "No hecha" }

export const timeText = (t: string | null): string => (t ? `a las ${t}` : "")

/** Etiqueta accesible de una sesión: "Fuerza, Ana, lunes 30 nov, a las 07:30, Pendiente". */
export function sessionLabel(s: CalSession, athleteName: string): string {
  return [DISCIPLINE_NAME[s.discipline], athleteName, dayTitle(s.date), timeText(s.scheduledTime), STATUS_TEXT[s.status]].filter(Boolean).join(", ")
}

/** Se puede mover o editar: no hecha ni saltada (la API rechaza las completadas y las canceladas). */
/** Editar la copia: solo entrenamientos de fuerza planeados y de un único atleta (el servidor lo vuelve a validar). */
export const canEdit = (s: Pick<CalSession, "status" | "athleteCount" | "category" | "discipline" | "routineId">): boolean =>
  (s.status === "pending" || s.status === "missed") && s.athleteCount === 1 && s.category === "training" && s.discipline === "strength" && !!s.routineId

export const canMove = (s: Pick<CalSession, "status">): boolean => s.status === "pending" || s.status === "missed"

// ---------- Datos ----------

export function sortSessions(list: CalSession[]): CalSession[] {
  const t = (s: CalSession) => s.scheduledTime ?? "99:99"
  return [...list].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.position !== b.position ? a.position - b.position : t(a) < t(b) ? -1 : t(a) > t(b) ? 1 : 0))
}

/** Sesiones de un atleta en un día, ya ordenadas. */
export function cellSessions(sessions: readonly CalSession[], athleteId: string, date: string): CalSession[] {
  return sessions.filter((s) => s.athleteId === athleteId && s.date === date)
}

/** Atletas visibles según el filtro (vacío = todos), en el orden de la lista. */
export function visibleAthletes(athletes: readonly CalAthlete[], ids: readonly string[]): CalAthlete[] {
  if (ids.length === 0) return [...athletes]
  const set = new Set(ids)
  return athletes.filter((a) => set.has(a.athleteId))
}

/** Búsqueda de atletas sin acentos ni mayúsculas. */
export function filterAthletes(athletes: readonly CalAthlete[], query: string): CalAthlete[] {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  const q = norm(query.trim())
  return q ? athletes.filter((a) => norm(a.name).includes(q)) : [...athletes]
}

export function toggleId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
}

/**
 * Mueve una sesión (todas las filas con ese id: una sesión compartida aparece una vez por atleta) a `date`/`time`.
 * Si la fecha cae fuera del rango la quita; si cae dentro la agrega con el estado recalculado (vencida ↔ pendiente).
 * `source` son las filas originales (de cualquier semana en caché).
 */
export function applyMove(data: CalData, source: readonly CalSession[], id: string, date: string, time: string | null | undefined, range: { from: string; to: string }, today: string): CalData {
  const rest = data.sessions.filter((s) => s.id !== id)
  if (date < range.from || date > range.to) return { ...data, sessions: rest }
  const moved = source.filter((s) => s.id === id).map((s): CalSession => ({
    ...s,
    date,
    scheduledTime: time === undefined ? s.scheduledTime : time,
    status: s.status === "pending" || s.status === "missed" ? (date < today ? "missed" : "pending") : s.status,
    // Queda al final del día destino
    position: Math.max(-1, ...rest.filter((x) => x.date === date && x.athleteId === s.athleteId).map((x) => x.position)) + 1,
  }))
  return { ...data, sessions: sortSessions([...rest, ...moved]) }
}

export const applyRemove = (data: CalData, id: string): CalData => ({ ...data, sessions: data.sessions.filter((s) => s.id !== id) })

/** Semanas (lunes) cuyo caché puede tener que cambiar con un movimiento: la actual, las vecinas y la del destino. */
export function weeksToPatch(from: string, targetDate: string | null): string[] {
  const set = new Set([addDays(from, -7), from, addDays(from, 7)])
  if (targetDate) set.add(mondayOf(targetDate))
  return [...set]
}
