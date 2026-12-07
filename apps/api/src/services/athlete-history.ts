// Historial del atleta (T1.7, V42/V52): serie por semana (o por mes si el rango es largo) derivada de las sesiones, sin
// tablas nuevas. Función pura: reutiliza `buildAthleteWeek` por periodo (mismas reglas D38–D43) y calcula la carga con la
// versión de `team_load_model` vigente en la fecha de cada sesión (`pickLoadModel`); sin modelo ECO cae a sRPE (V12).
import type { Discipline } from "@atleta/db/schema"
import { eco, pickLoadModel, type LoadModel } from "@atleta/endurance"
import { buildAthleteWeek, type DisciplineWeek, type WeekSession, type WeekSessionCounts, type WeekSessionInput, type WeekVolume, type WeekZoneRow } from "./athlete-week"
import { addDays, mondayOf } from "./plan-calendar"

/** Rango máximo del Historial (un año); más de `MAX_WEEKLY_DAYS` se agrupa por mes. */
export const MAX_HISTORY_DAYS = 366
/** V52: hasta 26 semanas se muestran por semana. */
export const MAX_WEEKLY_DAYS = 26 * 7

export type HistoryGranularity = "week" | "month"

export type HistoryLoad = {
  /** `eco` si todas las sesiones de resistencia del periodo tienen modelo ECO vigente; si no, `srpe`. */
  method: "eco" | "srpe"
  /** ECOs programados (null en sRPE: necesita el RPE, que solo existe al completar). */
  planned: number | null
  /** ECOs hechos, o sRPE total (null si no hay RPE). */
  completed: number | null
  /** true si algún dato salió de ritmos por defecto o de zonas fuera de la tabla del modelo. */
  estimated: boolean
}

export type HistorySession = WeekSession & {
  /** Carga de esta sesión en el método del periodo: ECOs (programado/hecho) o sRPE (hecho). Fuerza: null. */
  load: { planned: number | null; completed: number | null } | null
}

export type HistoryDiscipline = {
  discipline: Discipline
  sessions: WeekSessionCounts
  compliancePct: number | null
  minutes: WeekVolume | null
  byZone: WeekZoneRow[] | null
}

export type HistoryPeriod = {
  /** Inicio del periodo dentro del rango (YYYY-MM-DD); también la clave. */
  from: string
  to: string
  /** Es el periodo que contiene a hoy. */
  current: boolean
  sessions: WeekSessionCounts
  compliancePct: number | null
  load: HistoryLoad
  minutes: WeekVolume
  rpe: { count: number; mean: number | null; ecs: number | null }
  /** Solo las disciplinas con sesiones en el periodo. */
  disciplines: HistoryDiscipline[]
  /** Desglose (opción B): todas las sesiones del periodo, por fecha. */
  sessionList: HistorySession[]
}

export type AthleteHistory = {
  from: string
  to: string
  today: string
  granularity: HistoryGranularity
  periods: HistoryPeriod[]
}

export function historyGranularity(from: string, to: string): HistoryGranularity {
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1
  return days > MAX_WEEKLY_DAYS ? "month" : "week"
}

function monthEnd(date: string): string {
  const [y, m] = date.split("-").map(Number) as [number, number]
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/** Periodos consecutivos que cubren `from..to`; el primero y el último se recortan al rango. */
export function historyPeriods(from: string, to: string, granularity: HistoryGranularity): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = []
  let start = from
  while (start <= to) {
    const naturalEnd = granularity === "week" ? addDays(mondayOf(start), 6) : monthEnd(start)
    const end = naturalEnd < to ? naturalEnd : to
    out.push({ from: start, to: end })
    start = addDays(end, 1)
  }
  return out
}

const round1 = (n: number) => Math.round(n * 10) / 10

type Row = WeekSessionInput & { athleteId?: string }

/** Carga de una sesión con el modelo de su fecha: ECOs, o null si no hay ECO para ella (fuerza, sin modelo o método sRPE). */
function sessionEco(r: Row, versions: readonly LoadModel[]): { value: number; estimated: boolean } | null {
  if (!r.estimate) return null
  const result = eco(r.estimate, pickLoadModel(versions, r.date))
  return result ? { value: result.total, estimated: result.estimated } : null
}

export function buildAthleteHistory(rows: Row[], opts: { from: string; to: string; today: string; versions: readonly LoadModel[] }): AthleteHistory {
  const { from, to, today, versions } = opts
  const granularity = historyGranularity(from, to)
  const periods = historyPeriods(from, to, granularity).map((p): HistoryPeriod => {
    const mine = rows.filter((r) => r.date >= p.from && r.date <= p.to)
    const week = buildAthleteWeek(mine, { from: p.from, to: p.to, today })
    const counted = mine.filter((r) => !r.cancelledByCoach)

    const endurance = counted.filter((r) => r.estimate)
    const ecos = new Map(endurance.map((r) => [r.sessionId, sessionEco(r, versions)] as const))
    const method: "eco" | "srpe" =
      endurance.length > 0 ? (endurance.every((r) => ecos.get(r.sessionId)) ? "eco" : "srpe") : pickLoadModel(versions, p.to)?.method === "eco" ? "eco" : "srpe"

    let planned = 0
    let completed = 0
    let estimated = week.totals.estimated
    if (method === "eco") {
      for (const r of endurance) {
        const e = ecos.get(r.sessionId)!
        planned += e.value
        if (r.athleteStatus === "completed") completed += e.value
        if (e.estimated) estimated = true
      }
    }
    const load: HistoryLoad =
      method === "eco"
        ? { method, planned: Math.round(planned), completed: Math.round(completed), estimated }
        : { method, planned: null, completed: week.totals.srpe.total, estimated }

    const byId = new Map(mine.map((r) => [r.sessionId, r]))
    const sessionList = week.sessions.map((s): HistorySession => {
      const r = byId.get(s.id)
      let sl: HistorySession["load"] = null
      if (r && r.estimate && !r.cancelledByCoach) {
        const done = r.athleteStatus === "completed"
        if (method === "eco") {
          const e = ecos.get(r.sessionId)!
          sl = { planned: Math.round(e.value), completed: done ? Math.round(e.value) : 0 }
        } else {
          sl = { planned: null, completed: done && r.rpe !== null ? Math.round((r.rpe * r.estimate.durationSeconds) / 60) : null }
        }
      }
      return { ...s, load: sl }
    })

    const disciplines = week.disciplines
      .filter((d: DisciplineWeek) => d.sessions.planned > 0)
      .map((d): HistoryDiscipline => ({ discipline: d.discipline, sessions: d.sessions, compliancePct: d.compliancePct, minutes: d.minutes, byZone: d.byZone }))

    return {
      from: p.from,
      to: p.to,
      current: today >= p.from && today <= p.to,
      sessions: week.totals.sessions,
      compliancePct: week.totals.compliancePct,
      load,
      minutes: { planned: round1(week.totals.minutes.planned), completed: round1(week.totals.minutes.completed) },
      rpe: week.totals.rpe,
      disciplines,
      sessionList,
    }
  })
  return { from, to, today, granularity, periods }
}
