// Lógica pura de la pestaña Semana del expediente del atleta (P6b): navegación de semanas, deltas, sesiones por día
// y filas de las tablas. Sin React ni tRPC: los tipos de entrada son estructurales (solo los campos que se leen).
import { addDays, weekDays, weekOf } from "./week"
import type { Discipline } from "./endurance-format"

// ─── Semana ──────────────────────────────────────────────────────────────────

/** Semana lunes–domingo `offset` semanas después (o antes, si es negativo) de la que contiene `date`. */
export function shiftWeek(date: string, offset: number) {
  return weekOf(addDays(date, offset * 7))
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
const WEEKDAYS_SHORT = ["L", "M", "X", "J", "V", "S", "D"]

export function weekdayLetter(index: number): string {
  return WEEKDAYS_SHORT[index] ?? ""
}

/** "1–7 dic 2026" o "28 dic 2026 – 3 ene 2027" para una semana lunes–domingo. */
export function formatWeekRange(from: string, to: string): string {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number]
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number]
  const fMonth = MONTHS[fm - 1]
  const tMonth = MONTHS[tm - 1]
  if (fy === ty && fm === tm) return `${fd}–${td} ${tMonth} ${ty}`
  if (fy === ty) return `${fd} ${fMonth} – ${td} ${tMonth} ${ty}`
  return `${fd} ${fMonth} ${fy} – ${td} ${tMonth} ${ty}`
}

/** "3 dic" de un YYYY-MM-DD. */
export function formatDayShort(date: string): string {
  const [, m, d] = date.split("-").map(Number) as [number, number, number]
  return `${d} ${MONTHS[m - 1]}`
}

// ─── Números héroe ───────────────────────────────────────────────────────────

/** Diferencia contra la semana previa; null si falta cualquiera de los dos valores. Un decimal. */
export function deltaOf(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (current == null || previous == null) return null
  return Math.round((current - previous) * 10) / 10
}

/** "+3,2", "−1" o "0" (signo menos tipográfico, coma decimal); "" si no hay delta. */
export function formatDelta(delta: number | null, unit = ""): string {
  if (delta === null) return ""
  if (delta === 0) return `0${unit}`
  const abs = String(Math.abs(delta)).replace(".", ",")
  return `${delta > 0 ? "+" : "−"}${abs}${unit}`
}

export function formatPct(value: number | null | undefined): string {
  return value == null ? "—" : `${String(value).replace(".", ",")} %`
}

export function formatDecimal(value: number | null | undefined): string {
  return value == null ? "—" : String(value).replace(".", ",")
}

// ─── Sesiones por día ────────────────────────────────────────────────────────

export type SessionState = "done" | "pending" | "skipped" | "missed" | "cancelled"

export const SESSION_STATE_LABELS: Record<SessionState, string> = {
  done: "Hecha",
  pending: "Pendiente",
  skipped: "Saltada",
  missed: "No hecha",
  cancelled: "Cancelada",
}

/** Estado efectivo que calcula la API en `insights.athleteWeek.sessions[].status` (D57). */
export type ApiSessionStatus = "completed" | "skipped" | "pending" | "missed" | "cancelled"

const STATE_OF: Record<ApiSessionStatus, SessionState> = {
  completed: "done",
  skipped: "skipped",
  pending: "pending",
  missed: "missed",
  cancelled: "cancelled",
}

/** Elemento de `insights.athleteWeek.sessions` con los campos que usa el expediente (ya vienen en orden del día). */
export type WeekSessionLike = {
  id: string
  date: string
  discipline: string
  name: string | null
  status: ApiSessionStatus
  rpe: number | null
  estimate: { durationSeconds?: number | null; distanceMeters?: number | null; estimated?: boolean | null } | null
}

export type DaySession = {
  id: string
  name: string
  discipline: Discipline
  state: SessionState
  rpe: number | null
  estimate: WeekSessionLike["estimate"]
}

function asDiscipline(d: string): Discipline {
  return d === "swim" || d === "bike" || d === "run" ? d : "strength"
}

/** Las 7 fechas de la semana con sus sesiones (en el orden recibido); las de fuera de la semana se descartan. */
export function groupSessionsByDay(sessions: WeekSessionLike[], from: string): { date: string; sessions: DaySession[] }[] {
  const days = weekDays(from)
  const byDay = new Map<string, DaySession[]>(days.map((d) => [d, []]))
  for (const s of sessions) {
    byDay.get(s.date)?.push({
      id: s.id,
      name: s.name ?? "Entrenamiento",
      discipline: asDiscipline(s.discipline),
      state: STATE_OF[s.status],
      rpe: s.rpe,
      estimate: s.estimate,
    })
  }
  return days.map((date) => ({ date, sessions: byDay.get(date)! }))
}

// ─── Programado contra terminado ─────────────────────────────────────────────

type Volume = { planned: number; completed: number }
export type WeekDisciplineLike = {
  discipline: Discipline
  sessions: { planned: number; completed: number }
  minutes: Volume | null
  meters: Volume | null
  byZone: { zone: number; plannedMinutes: number; plannedMeters: number; completedMinutes: number; completedMeters: number }[] | null
}

export type DisciplineRow = {
  discipline: Discipline
  sessionsPlanned: number
  sessionsCompleted: number
  minutesPlanned: number | null
  minutesCompleted: number | null
  kmPlanned: number | null
  kmCompleted: number | null
}

const km = (m: number) => Math.round(m / 10) / 100

/** Filas de la tabla por disciplina: solo las que tienen sesiones programadas; fuerza sin minutos ni km. */
export function disciplineRows(disciplines: WeekDisciplineLike[]): DisciplineRow[] {
  return disciplines
    .filter((d) => d.sessions.planned > 0)
    .map((d) => ({
      discipline: d.discipline,
      sessionsPlanned: d.sessions.planned,
      sessionsCompleted: d.sessions.completed,
      minutesPlanned: d.minutes ? Math.round(d.minutes.planned) : null,
      minutesCompleted: d.minutes ? Math.round(d.minutes.completed) : null,
      kmPlanned: d.meters ? km(d.meters.planned) : null,
      kmCompleted: d.meters ? km(d.meters.completed) : null,
    }))
}

export type ZoneStackSegment = { zone: number; minutes: number; fraction: number }
export type ZoneStack = { planned: ZoneStackSegment[]; completed: ZoneStackSegment[]; plannedTotal: number; completedTotal: number }

/** Barras apiladas por zona de una disciplina; `fraction` es la parte del mayor de los dos totales (misma escala). */
export function zoneStack(byZone: NonNullable<WeekDisciplineLike["byZone"]>): ZoneStack | null {
  const plannedTotal = byZone.reduce((s, z) => s + z.plannedMinutes, 0)
  const completedTotal = byZone.reduce((s, z) => s + z.completedMinutes, 0)
  const scale = Math.max(plannedTotal, completedTotal)
  if (scale <= 0) return null
  const seg = (pick: (z: (typeof byZone)[number]) => number): ZoneStackSegment[] =>
    byZone.filter((z) => pick(z) > 0).map((z) => ({ zone: z.zone, minutes: pick(z), fraction: pick(z) / scale }))
  return {
    planned: seg((z) => z.plannedMinutes),
    completed: seg((z) => z.completedMinutes),
    plannedTotal: Math.round(plannedTotal),
    completedTotal: Math.round(completedTotal),
  }
}
