// Lógica pura de Expediente · Historial (T1.7, V42). Sin React.
// Los tipos reflejan `insights.athleteHistory` (apps/api/src/services/athlete-history.ts).
import type { BarDatum } from "@/components/coach-ui/logic"
import { addDays, type Disc, type SessionStatus, type ZoneRow } from "../atleta-logic"

export type HistoryLoad = { method: "eco" | "srpe"; planned: number | null; completed: number | null; estimated: boolean }
export type Counts = { planned: number; completed: number; skipped: number; pending: number; overdue: number }
export type HistorySession = {
  id: string
  date: string
  discipline: Disc
  name: string | null
  status: SessionStatus
  rpe: number | null
  ecs?: number | null
  comment: string | null
  estimate: { durationSeconds: number; distanceMeters: number; estimated: boolean } | null
  load: { planned: number | null; completed: number | null } | null
}
export type HistoryDiscipline = {
  discipline: Disc
  sessions: Counts
  compliancePct: number | null
  minutes: { planned: number; completed: number } | null
  byZone: ZoneRow[] | null
}
export type HistoryPeriod = {
  from: string
  to: string
  current: boolean
  sessions: Counts
  compliancePct: number | null
  load: HistoryLoad
  minutes: { planned: number; completed: number }
  rpe: { count: number; mean: number | null; ecs?: number | null }
  disciplines: HistoryDiscipline[]
  sessionList: HistorySession[]
}
export type AthleteHistory = { from: string; to: string; today: string; granularity: "week" | "month"; periods: HistoryPeriod[] }

export type RangeKey = "8" | "12" | "26" | "52"
export const RANGES: { key: RangeKey; label: string }[] = [
  { key: "8", label: "8 semanas" },
  { key: "12", label: "12 semanas" },
  { key: "26", label: "26 semanas" },
  { key: "52", label: "1 año" },
]
export const DEFAULT_RANGE: RangeKey = "12"

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

/** Lunes de la semana de `iso` (UTC). */
export function mondayOf(iso: string): string {
  const dow = (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7
  return addDays(iso, -dow)
}

/** Rango del selector: las últimas `n` semanas L–D hasta la semana de hoy (1 año = 52 semanas, agrupadas por mes). */
export function historyRange(today: string, key: RangeKey): { from: string; to: string } {
  const n = Number(key)
  const monday = mondayOf(today)
  return { from: addDays(monday, -(n - 1) * 7), to: addDays(monday, 6) }
}

/** "30 nov" (semana) o "nov 26" (mes); único por periodo dentro de un rango. */
export function periodLabel(p: Pick<HistoryPeriod, "from">, granularity: "week" | "month"): string {
  const [y, m, d] = p.from.split("-").map(Number)
  if (!y || !m || !d) return p.from
  return granularity === "week" ? `${d} ${MONTHS[m - 1]}` : `${MONTHS[m - 1]} ${String(y).slice(2)}`
}

/** "30 nov – 6 dic" o "nov 2026" con el rango completo del periodo. */
export function periodTitle(p: Pick<HistoryPeriod, "from" | "to">, granularity: "week" | "month"): string {
  const [y, m1, d1] = p.from.split("-").map(Number)
  const [, m2, d2] = p.to.split("-").map(Number)
  if (!y || !m1 || !m2) return `${p.from} – ${p.to}`
  if (granularity === "month") return `${MONTHS[m1 - 1]} ${y}`
  return m1 === m2 ? `${d1}–${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}`
}

export type LoadMetric = "eco" | "minutes"

/** Barras de carga en ECOs solo si todos los periodos con sesiones traen ECOs; si no (sRPE o mezcla), minutos. */
export function loadMetric(periods: HistoryPeriod[]): LoadMetric {
  const withSessions = periods.filter((p) => p.sessions.planned > 0)
  return withSessions.length > 0 && withSessions.every((p) => p.load.method === "eco") ? "eco" : "minutes"
}

export function chartBars(h: AthleteHistory, metric: LoadMetric): BarDatum[] {
  return h.periods.map((p) => ({
    label: periodLabel(p, h.granularity),
    planned: metric === "eco" ? (p.load.planned ?? 0) : p.minutes.planned,
    done: metric === "eco" ? (p.load.completed ?? 0) : p.minutes.completed,
    current: p.current,
  }))
}

export function complianceSeries(h: AthleteHistory): (number | null)[] {
  return h.periods.map((p) => p.compliancePct)
}

/** No hay ninguna sesión (ni de otro estado) en todo el rango. */
export function isEmptyHistory(h: AthleteHistory): boolean {
  return h.periods.every((p) => p.sessions.planned === 0 && p.sessionList.length === 0)
}

export type Summary = { compliance: number | null; rpe: number | null; completed: number; planned: number; minutes: number }

/** Resumen del rango: cumplimiento = hechas / (hechas + saltadas + vencidas), igual que cada periodo. */
export function summarize(h: AthleteHistory): Summary {
  let completed = 0, skipped = 0, overdue = 0, planned = 0, minutes = 0, rpeSum = 0, rpeCount = 0
  for (const p of h.periods) {
    completed += p.sessions.completed
    skipped += p.sessions.skipped
    overdue += p.sessions.overdue
    planned += p.sessions.planned
    minutes += p.minutes.completed
    if (p.rpe.mean !== null) {
      rpeSum += p.rpe.mean * p.rpe.count
      rpeCount += p.rpe.count
    }
  }
  const due = completed + skipped + overdue
  return {
    compliance: due > 0 ? Math.round((completed / due) * 100) : null,
    rpe: rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : null,
    completed,
    planned,
    minutes: Math.round(minutes),
  }
}

/** Periodos con actividad para la lista expandible, el más reciente primero. */
export function detailPeriods(h: AthleteHistory): HistoryPeriod[] {
  return h.periods.filter((p) => p.sessionList.length > 0).reverse()
}

const num = (n: number) => Math.round(n).toLocaleString("es-MX")

/** "1 240 ECOs" / "980 sRPE" / "—". */
export function loadText(l: HistoryLoad | HistorySession["load"], method: "eco" | "srpe"): string {
  const v = l?.completed
  if (v === null || v === undefined) return "—"
  return `${num(v)} ${method === "eco" ? "ECOs" : "sRPE"}`
}

/** "120 de 150 min". */
export function minutesOf(m: { planned: number; completed: number }): string {
  return `${num(m.completed)} de ${num(m.planned)} min`
}

/** Zonas con minutos hechos de una disciplina: "Z1 20 · Z2 60 min". */
export function zonesText(rows: ZoneRow[] | null): string | null {
  const done = (rows ?? []).filter((z) => z.completedMinutes > 0).sort((a, b) => a.zone - b.zone)
  return done.length === 0 ? null : `${done.map((z) => `Z${z.zone} ${num(z.completedMinutes)}`).join(" · ")} min`
}

/** Cualquier dato del periodo salió de ritmos por defecto o zonas fuera de la tabla. */
export function hasEstimated(p: HistoryPeriod): boolean {
  return p.load.estimated || p.sessionList.some((s) => s.estimate?.estimated)
}
