// Calendario del equipo (sessions.teamRange): sesiones de varios atletas en un rango, en una sola pasada. Puro, sin BD.
// Funciona con y sin el flag `endurance` (sin él solo se listan las de fuerza; ver el router).

import type { Discipline } from "@atleta/db/schema"
import { weekSessionStatus, type WeekSessionStatus } from "./athlete-week"
import { calendarDate } from "./session-calendar"

export const MAX_TEAM_RANGE_DAYS = 42

/** Días inclusivos entre `from` y `to` (0 si `to < from`). */
export function rangeDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
}

export type TeamRangeRow = {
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
  /** Atletas asignados a la sesión (mover o eliminar la afecta a todos). */
  athleteCount: number
  rpe: number | null
}

export type TeamRangeSession = {
  id: string
  athleteId: string
  date: string
  /** "HH:MM" o null. */
  scheduledTime: string | null
  discipline: Discipline
  routineId: string | null
  routineName: string | null
  category: "evaluation" | "training" | null
  kind: string | null
  position: number
  status: Exclude<WeekSessionStatus, "cancelled">
  athleteCount: number
  rpe: number | null
}

/** Descarta las canceladas por el coach, calcula la fecha y el estado de cada fila y ordena por fecha, orden del día y hora. */
export function buildTeamRange(rows: TeamRangeRow[], range: { from: string; to: string; today: string }): TeamRangeSession[] {
  const out: TeamRangeSession[] = []
  for (const r of rows) {
    const cancelledByCoach = r.sessionStatus === "cancelled" && r.athleteStatus !== "cancelled" && r.athleteStatus !== "completed"
    if (cancelledByCoach) continue
    const date = calendarDate({ scheduledDate: r.scheduledDate, startedAt: r.startedAt, athleteStatus: r.sessionStatus === "cancelled" ? "cancelled" : r.athleteStatus, today: range.today })
    if (date < range.from || date > range.to) continue
    const status = weekSessionStatus({ athleteStatus: r.athleteStatus, cancelledByCoach: false, date }, range.today)
    if (status === "cancelled") continue
    out.push({
      id: r.sessionId, athleteId: r.athleteId, date, scheduledTime: r.scheduledTime, discipline: r.discipline,
      routineId: r.routineId, routineName: r.routineName, category: r.category, kind: r.kind, position: r.position,
      status, athleteCount: r.athleteCount, rpe: r.rpe,
    })
  }
  return out.sort((a, b) =>
    a.date !== b.date ? (a.date < b.date ? -1 : 1)
      : a.position !== b.position ? a.position - b.position
        : (a.scheduledTime ?? "99:99") < (b.scheduledTime ?? "99:99") ? -1 : (a.scheduledTime ?? "99:99") > (b.scheduledTime ?? "99:99") ? 1 : 0)
}
