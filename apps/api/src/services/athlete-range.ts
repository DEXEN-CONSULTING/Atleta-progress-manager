// Calendario por atleta del coach ("zoom"): sesiones de un atleta en un rango (`sessions.athleteRange`) y línea de
// tiempo continua por semanas (`sessions.athleteTimeline`). Puro, sin BD: el router lee las filas y las temporadas.
// Funciona con y sin los flags `endurance` y `seasons` (sin ellos: sin minutos y sin temporadas).

import type { Discipline } from "@atleta/db/schema"
import { weekSessionStatus, type WeekSessionStatus } from "./athlete-week"
import { addDays, mondayOf } from "./plan-calendar"
import { calendarDate } from "./session-calendar"

/** Rango máximo de `sessions.athleteRange` (el mismo que `myCalendar`). */
export const MAX_ATHLETE_RANGE_DAYS = 62
/** Rango máximo de `sessions.athleteTimeline`: 54 semanas (un año y un poco más). */
export const MAX_TIMELINE_DAYS = 54 * 7

export type AthleteRangeRow = {
  sessionId: string
  athleteId: string
  routineId: string | null
  routineName: string | null
  category: "evaluation" | "training" | null
  kind: string | null
  discipline: Discipline
  scheduledDate: string | null
  scheduledTime: string | null
  startedAt: Date
  position: number
  sessionStatus: "scheduled" | "active" | "completed" | "cancelled"
  athleteStatus: "scheduled" | "active" | "completed" | "cancelled"
  /** `athlete_session.started_at`: el atleta ya la empezó. */
  athleteStartedAt: Date | null
  athleteCount: number
  rpe: number | null
  hasComment: boolean
  /** Duración estimada en segundos (resistencia con el flag `endurance`); null si no hay. */
  durationSeconds: number | null
}

export type AthleteRangeSession = {
  id: string
  date: string
  scheduledTime: string | null
  discipline: Discipline
  routineId: string | null
  routineName: string | null
  category: "evaluation" | "training" | null
  kind: string | null
  position: number
  status: Exclude<WeekSessionStatus, "cancelled">
  /** "A medias": la empezó y no la ha terminado (el estado sigue siendo `pending`, o `missed` si es de un día pasado). */
  partial: boolean
  athleteCount: number
  rpe: number | null
  hasComment: boolean
  /** Minutos estimados (resistencia con `endurance`); fuerza o sin flag: null. */
  durationMinutes: number | null
}

/** Días inclusivos entre `from` y `to` (0 si `to < from`). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
}

/** Fecha efectiva y estado de cada fila; descarta las canceladas por el coach y las fuera del rango. */
function resolveRows(rows: AthleteRangeRow[], range: { from: string; to: string; today: string }) {
  const out: { r: AthleteRangeRow; date: string; status: Exclude<WeekSessionStatus, "cancelled"> }[] = []
  for (const r of rows) {
    const cancelledByCoach = r.sessionStatus === "cancelled" && r.athleteStatus !== "cancelled" && r.athleteStatus !== "completed"
    if (cancelledByCoach) continue
    const date = calendarDate({ scheduledDate: r.scheduledDate, startedAt: r.startedAt, athleteStatus: r.sessionStatus === "cancelled" ? "cancelled" : r.athleteStatus, today: range.today })
    if (date < range.from || date > range.to) continue
    const status = weekSessionStatus({ athleteStatus: r.athleteStatus, cancelledByCoach: false, date }, range.today)
    if (status === "cancelled") continue
    out.push({ r, date, status })
  }
  return out
}

const minutesOf = (seconds: number | null): number | null => (seconds === null ? null : Math.round(seconds / 60))
const round1 = (n: number) => Math.round(n * 10) / 10

/** Sesiones del atleta ordenadas por fecha, orden del día y hora (sin hora al final). */
export function buildAthleteRange(rows: AthleteRangeRow[], range: { from: string; to: string; today: string }): AthleteRangeSession[] {
  return resolveRows(rows, range)
    .map(({ r, date, status }): AthleteRangeSession => ({
      id: r.sessionId, date, scheduledTime: r.scheduledTime, discipline: r.discipline, routineId: r.routineId, routineName: r.routineName,
      category: r.category, kind: r.kind, position: r.position, status,
      partial: (status === "pending" || status === "missed") && r.athleteStatus === "active" && r.athleteStartedAt !== null,
      athleteCount: r.athleteCount, rpe: r.rpe, hasComment: r.hasComment, durationMinutes: minutesOf(r.durationSeconds),
    }))
    .sort((a, b) =>
      a.date !== b.date ? (a.date < b.date ? -1 : 1)
        : a.position !== b.position ? a.position - b.position
          : (a.scheduledTime ?? "99:99") < (b.scheduledTime ?? "99:99") ? -1 : (a.scheduledTime ?? "99:99") > (b.scheduledTime ?? "99:99") ? 1 : 0)
}

// ---------- Línea de tiempo ----------

export type TimelineWeek = {
  /** Lunes de la semana. */
  weekStart: string
  /** Sesiones programadas (sin las canceladas por el coach). */
  planned: number
  completed: number
  skipped: number
  /** Pendientes de un día anterior a hoy. */
  missed: number
  /** Pendientes de hoy o futuras. */
  pending: number
  /** Exigibles: hechas + saltadas + no hechas. */
  due: number
  /** hechas / exigibles × 100 (un decimal); null si todavía no hay nada exigible. */
  compliancePct: number | null
  /** Minutos estimados de lo programado / de lo hecho (solo resistencia con `endurance`); sin duraciones, null. */
  plannedMinutes: number | null
  doneMinutes: number | null
  /** Sesiones completadas con comentario del atleta. */
  commentsCount: number
  /** RPE medio de las completadas (un decimal); null si ninguna lo trae. */
  rpeMean: number | null
}

/** Una fila por semana (lunes a domingo) de `from` a `to`, también las vacías: la línea de tiempo es continua. */
export function buildTimelineWeeks(rows: AthleteRangeRow[], range: { from: string; to: string; today: string }): TimelineWeek[] {
  const first = mondayOf(range.from)
  const last = mondayOf(range.to)
  const weeks = new Map<string, TimelineWeek & { rpeSum: number; rpeCount: number; minutesSeen: boolean }>()
  for (let w = first; w <= last; w = addDays(w, 7)) {
    weeks.set(w, { weekStart: w, planned: 0, completed: 0, skipped: 0, missed: 0, pending: 0, due: 0, compliancePct: null, plannedMinutes: null, doneMinutes: null, commentsCount: 0, rpeMean: null, rpeSum: 0, rpeCount: 0, minutesSeen: false })
  }
  for (const { r, date, status } of resolveRows(rows, range)) {
    const w = weeks.get(mondayOf(date))
    if (!w) continue
    w.planned++
    if (status === "completed") w.completed++
    else if (status === "skipped") w.skipped++
    else if (status === "missed") w.missed++
    else w.pending++
    if (r.durationSeconds !== null) {
      w.minutesSeen = true
      w.plannedMinutes = (w.plannedMinutes ?? 0) + r.durationSeconds / 60
      if (status === "completed") w.doneMinutes = (w.doneMinutes ?? 0) + r.durationSeconds / 60
    }
    if (status === "completed") {
      if (r.hasComment) w.commentsCount++
      if (r.rpe !== null) { w.rpeSum += r.rpe; w.rpeCount++ }
    }
  }
  return [...weeks.values()].map(({ rpeSum, rpeCount, minutesSeen, ...w }) => {
    const due = w.completed + w.skipped + w.missed
    return {
      ...w, due,
      compliancePct: due > 0 ? round1((w.completed / due) * 100) : null,
      plannedMinutes: minutesSeen ? Math.round(w.plannedMinutes ?? 0) : null,
      doneMinutes: minutesSeen ? Math.round(w.doneMinutes ?? 0) : null,
      rpeMean: rpeCount > 0 ? round1(rpeSum / rpeCount) : null,
    }
  })
}

/** Último día de un mesociclo asignado el `startDate` con `weeks` semanas. */
export const mesoEndDate = (startDate: string, weeks: number): string => addDays(startDate, weeks * 7 - 1)
