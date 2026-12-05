// Lógica pura de "Semana del equipo" (Planificación): matriz atletas × L–D con las sesiones de cada semana. Sin React.
import { addDays, mondayOf } from "./logic"
import { type Status } from "@/components/coach-ui/status-mark"

export type WeekDiscipline = "strength" | "swim" | "bike" | "run"
export type WeekSessionRow = {
  id: string
  date: string
  discipline: WeekDiscipline
  name: string | null
  status: "completed" | "skipped" | "pending" | "missed" | "cancelled"
  estimate: { durationSeconds: number } | null
}

export const DAY_LETTERS = ["L", "M", "X", "J", "V", "S", "D"] as const
export const DISCIPLINE_NAME: Record<WeekDiscipline, string> = { strength: "Fuerza", swim: "Natación", bike: "Ciclismo", run: "Carrera" }

/** Lunes de la semana `offset` semanas desde hoy (negativo = pasadas). */
export const weekStart = (today: string, offset: number): string => addDays(mondayOf(today), offset * 7)

export const weekDaysOf = (from: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(from, i))

/** "2 – 8 dic" o "30 nov – 6 dic". */
export function weekLabel(from: string): string {
  const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
  const to = addDays(from, 6)
  const [, m1, d1] = from.split("-").map(Number)
  const [, m2, d2] = to.split("-").map(Number)
  if (!m1 || !m2) return from
  return m1 === m2 ? `${d1} – ${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}`
}

/** "1 h 20", "45 min" o "" sin estimado. */
export function durationText(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return ""
  const min = Math.round(seconds / 60)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const r = min % 60
  return r === 0 ? `${h} h` : `${h} h ${r}`
}

export const sessionName = (s: Pick<WeekSessionRow, "name" | "discipline">): string => s.name?.trim() || DISCIPLINE_NAME[s.discipline]

export function markOfStatus(status: WeekSessionRow["status"]): Status {
  return status === "completed" ? "done" : status === "skipped" ? "skipped" : status === "missed" ? "missed" : "pending"
}

/** Sesiones del día sin las canceladas, en el orden recibido. */
export function sessionsOn(sessions: readonly WeekSessionRow[], date: string): WeekSessionRow[] {
  return sessions.filter((s) => s.date === date && s.status !== "cancelled")
}

/** Resumen de la semana de un atleta: sesiones y minutos estimados. */
export function weekTotals(sessions: readonly WeekSessionRow[]): { count: number; minutes: number } {
  const live = sessions.filter((s) => s.status !== "cancelled")
  return { count: live.length, minutes: Math.round(live.reduce((a, s) => a + (s.estimate?.durationSeconds ?? 0), 0) / 60) }
}
