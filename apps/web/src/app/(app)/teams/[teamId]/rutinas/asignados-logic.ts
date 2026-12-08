// Lógica pura del Historial (coach, antes "Asignados"): una fila por atleta y sesión, estado, filtros y agrupación
// por día, de lo más reciente a lo más antiguo. Sin React.
import type { HomeDiscipline } from "../coach/inicio/inicio-logic"

/** Sesiones por página que pide la vista (la API admite hasta 100). */
export const PAGE_LIMIT = 50
/** Ventana por defecto: los últimos 30 días hasta hoy (la API pagina por cursor, de lo más reciente hacia atrás). */
export const DEFAULT_PAST_DAYS = 30
export const DEFAULT_FUTURE_DAYS = 0

export type AsStatus = "pending" | "today" | "done" | "missed"
export const AS_STATUS_LABEL: Record<AsStatus, string> = { pending: "Pendiente", today: "Hoy", done: "Hecho", missed: "No hecho" }
export const AS_STATUSES: AsStatus[] = ["pending", "today", "done", "missed"]

export type SessionLike = {
  id: string
  status: string
  startedAt: string | Date
  scheduledDate: string | null
  scheduledTime?: string | null
  durationMin?: number | null
  routineName: string
  discipline?: string | null
  athletes?: { userId: string; name: string | null; status: string; rpe?: number | null }[]
}

export type AsRow = {
  key: string
  sessionId: string
  athleteId: string | null
  athleteName: string
  title: string
  discipline: HomeDiscipline
  /** YYYY-MM-DD */
  date: string
  time: string | null
  durationMin: number | null
  status: AsStatus
  rpe: number | null
  /** Solo se puede cancelar lo que aún no se hizo. */
  cancellable: boolean
}

export type Filters = { status: AsStatus | null; athleteId: string | null; discipline: HomeDiscipline | null; from: string; to: string }

const isoDay = (d: Date): string => d.toISOString().slice(0, 10)

/** Fecha local (YYYY-MM-DD) del navegador. */
export function localToday(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return isoDay(d)
}

export const defaultFilters = (today: string): Filters => ({
  status: null, athleteId: null, discipline: null,
  from: addDays(today, -DEFAULT_PAST_DAYS), to: addDays(today, DEFAULT_FUTURE_DAYS),
})

const asDiscipline = (d: string | null | undefined): HomeDiscipline => (d === "swim" || d === "bike" || d === "run" ? d : "strength")

export function statusOf(date: string, done: boolean, today: string): AsStatus {
  if (done) return "done"
  if (date < today) return "missed"
  return date === today ? "today" : "pending"
}

const sessionDay = (s: SessionLike): string => s.scheduledDate ?? new Date(s.startedAt).toISOString().slice(0, 10)

export function buildRows(sessions: SessionLike[], today: string): AsRow[] {
  const rows: AsRow[] = []
  for (const s of sessions) {
    if (s.status === "cancelled") continue
    const date = sessionDay(s)
    const base = { sessionId: s.id, title: s.routineName?.trim() || "Entrenamiento", discipline: asDiscipline(s.discipline), date, time: s.scheduledTime ?? null, durationMin: s.durationMin ?? null }
    const athletes = s.athletes ?? []
    if (athletes.length === 0) {
      const done = s.status === "completed"
      rows.push({ ...base, key: s.id, athleteId: null, athleteName: "Sin atleta asignado", status: statusOf(date, done, today), rpe: null, cancellable: !done })
      continue
    }
    for (const a of athletes) {
      const done = a.status === "completed"
      rows.push({ ...base, key: `${s.id}:${a.userId}`, athleteId: a.userId, athleteName: a.name?.trim() || "Atleta", status: statusOf(date, done, today), rpe: a.rpe ?? null, cancellable: !done })
    }
  }
  return rows
}

export function filterRows(rows: AsRow[], f: Filters): AsRow[] {
  return rows.filter((r) =>
    (!f.status || r.status === f.status) &&
    (!f.athleteId || r.athleteId === f.athleteId) &&
    (!f.discipline || r.discipline === f.discipline),
  )
}

export type DayGroup = { date: string; rows: AsRow[] }

/** Agrupa por día (por defecto, de lo más reciente a lo más antiguo); dentro del día, por hora sugerida y luego por atleta. */
export function groupByDay(rows: AsRow[], order: "asc" | "desc" = "desc"): DayGroup[] {
  const byDay = new Map<string, AsRow[]>()
  for (const r of rows) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r])
  const dir = order === "desc" ? -1 : 1
  return [...byDay.entries()]
    .sort(([a], [b]) => dir * a.localeCompare(b))
    .map(([date, rs]) => ({ date, rows: [...rs].sort((x, y) => dir * (x.time ?? "99").localeCompare(y.time ?? "99") || x.athleteName.localeCompare(y.athleteName, "es")) }))
}

/** "Hoy · jue 5 dic", "Mañana · …", "Ayer · …" o "lun 1 dic". */
export function dayLabel(date: string, today: string): string {
  const d = new Date(`${date}T12:00:00`)
  const text = d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "")
  if (date === today) return `Hoy · ${text}`
  if (date === addDays(today, 1)) return `Mañana · ${text}`
  if (date === addDays(today, -1)) return `Ayer · ${text}`
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const statusMark = (s: AsStatus): "done" | "pending" | "missed" => (s === "done" ? "done" : s === "missed" ? "missed" : "pending")

export const rowsLabel = (n: number): string => (n === 1 ? "1 sesión" : `${n} sesiones`)

/** Filtros que viajan al servidor (`sessions.page`): atleta, disciplina y fechas. El estado de la fila (hecho / hoy / pendiente /
 *  no hecho) depende del atleta, así que se afina en el cliente; aquí solo se estrecha el rango de fechas cuando es seguro. */
export function serverFilters(f: Filters, today: string): { athleteId?: string; discipline?: HomeDiscipline; from?: string; to?: string } {
  let from = f.from || undefined
  let to = f.to || undefined
  const max = (a: string | undefined, b: string) => (a && a > b ? a : b)
  const min = (a: string | undefined, b: string) => (a && a < b ? a : b)
  if (f.status === "today") { from = max(from, today); to = min(to, today) }
  else if (f.status === "pending") from = max(from, today)
  else if (f.status === "missed") to = min(to, addDays(today, -1))
  return { athleteId: f.athleteId ?? undefined, discipline: f.discipline ?? undefined, from, to }
}

/** Duración en minutos como "2 h 30", "45 min" o "3 h". Entradas no válidas dan "". */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return ""
  const total = Math.round(minutes)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m}`
}
