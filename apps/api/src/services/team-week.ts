// Semana del equipo en una sola pasada (coach): por atleta, resumen + sesiones de la semana. Sin consultas por atleta.
import { buildAthleteWeek, type WeekSession, type WeekSessionInput } from "./athlete-week"

export type TeamWeekAthlete = {
  athleteId: string
  name: string
  sessionsPlanned: number
  sessionsCompleted: number
  /** completadas / (completadas + saltadas + vencidas) × 100; null si todavía no hay nada exigible. */
  compliance: number | null
  rpeAvg: number | null
  sRPE: number | null
  /** Sesiones de la semana (sin las canceladas por el coach): id, fecha, disciplina, nombre, estado, RPE y duración/distancia estimadas. */
  sessions: WeekSession[]
}

export type TeamWeekRow = WeekSessionInput & { athleteId: string }

/** Fin de semana por defecto: `from` + 6 días. */
export function weekEnd(from: string): string {
  return new Date(Date.parse(`${from}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10)
}

export function buildTeamWeek(
  athletes: { athleteId: string; name: string | null; email: string }[],
  rows: TeamWeekRow[],
  range: { from: string; to: string; today: string },
): TeamWeekAthlete[] {
  const byAthlete = new Map<string, WeekSessionInput[]>()
  for (const { athleteId, ...row } of rows) {
    if (row.cancelledByCoach) continue
    const list = byAthlete.get(athleteId) ?? []
    list.push(row)
    byAthlete.set(athleteId, list)
  }
  return athletes
    .map((a) => {
      const week = buildAthleteWeek(byAthlete.get(a.athleteId) ?? [], range)
      const { totals } = week
      return {
        athleteId: a.athleteId,
        name: a.name || a.email,
        sessionsPlanned: totals.sessions.planned,
        sessionsCompleted: totals.sessions.completed,
        compliance: totals.compliancePct,
        rpeAvg: totals.rpe.mean,
        sRPE: totals.srpe.total,
        sessions: week.sessions,
      }
    })
    .sort((x, y) => x.name.localeCompare(y.name, "es"))
}
