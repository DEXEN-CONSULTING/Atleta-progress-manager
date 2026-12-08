// Lógica pura del Expediente · Semana (T1.3, V15/V16). Sin React.
// Los tipos reflejan `insights.athleteWeek` (apps/api/src/services/athlete-week.ts).

export type Disc = "swim" | "bike" | "run" | "strength"
export type SessionStatus = "completed" | "skipped" | "pending" | "missed" | "cancelled"
export type MarkStatus = "done" | "pending" | "skipped" | "missed"

export type WeekSession = {
  id: string
  date: string
  discipline: Disc
  name: string | null
  status: SessionStatus
  rpe: number | null
  /** ECS 0–5 derivada del RPE (API); opcional por compatibilidad. */
  ecs?: number | null
  comment: string | null
  estimate: { durationSeconds: number; distanceMeters: number; estimated: boolean } | null
}
export type WeekComment = { date: string; sessionId: string; name: string | null; discipline: Disc; rpe: number | null; ecs?: number | null; comment: string }
export type ZoneRow = { zone: number; plannedMinutes: number; plannedMeters: number; completedMinutes: number; completedMeters: number }
export type DisciplineWeek = {
  discipline: Disc
  sessions: { planned: number; completed: number; skipped: number; pending: number; overdue: number }
  compliancePct: number | null
  minutes: { planned: number; completed: number } | null
  meters: { planned: number; completed: number } | null
  byZone: ZoneRow[] | null
  rpe: { count: number; mean: number | null; ecs?: number | null }
  srpe: { sessions: number; total: number | null }
  estimated: boolean
}
export type AthleteWeek = {
  from: string
  to: string
  today: string
  disciplines: DisciplineWeek[]
  totals: {
    sessions: DisciplineWeek["sessions"]
    compliancePct: number | null
    minutes: { planned: number; completed: number }
    meters: { planned: number; completed: number }
    rpe: { count: number; mean: number | null; ecs?: number | null }
    srpe: { sessions: number; total: number | null }
    estimated: boolean
  }
  comments: WeekComment[]
  sessions: WeekSession[]
}

const DAY_MS = 86_400_000
const DAY_NAMES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]

/** Suma `n` días a una fecha ISO (UTC). */
export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
}

/** Rango L–D desplazado `offset` semanas desde la semana base (la que trae dashboard.home). */
export function weekRange(baseFrom: string, offset: number): { from: string; to: string } {
  const from = addDays(baseFrom, offset * 7)
  return { from, to: addDays(from, 6) }
}

export type DayColumn = { date: string; name: string; num: number; isToday: boolean; sessions: WeekSession[] }

/** Siete columnas L–D con sus sesiones (las canceladas por el coach no se muestran). */
export function weekDays(from: string, sessions: WeekSession[], today: string): DayColumn[] {
  return DAY_NAMES.map((name, i) => {
    const date = addDays(from, i)
    return {
      date,
      name,
      num: Number(date.slice(8)),
      isToday: date === today,
      sessions: sessions.filter((s) => s.date === date && s.status !== "cancelled"),
    }
  })
}

/** Estado de la sesión → forma (V: nunca solo color). */
export function markOf(status: SessionStatus): MarkStatus | null {
  switch (status) {
    case "completed": return "done"
    case "skipped": return "skipped"
    case "missed": return "missed"
    case "pending": return "pending"
    case "cancelled": return null
  }
}

export const STATUS_TEXT: Record<SessionStatus, string> = {
  completed: "Hecha", skipped: "Saltada", missed: "No hecha", pending: "Programada", cancelled: "Cancelada",
}

export const DISC_LABEL: Record<Disc, string> = { swim: "Natación", bike: "Ciclismo", run: "Carrera", strength: "Fuerza" }

/** "1 h 05 min" / "45 min"; null sin duración. */
export function durationText(seconds: number | null | undefined): string | null {
  if (seconds == null || seconds <= 0) return null
  const m = Math.round(seconds / 60)
  const h = Math.floor(m / 60)
  return h > 0 ? `${h} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`
}

/** "12,5 km"; metros < 1000 en m. null sin distancia. */
export function distanceText(meters: number | null | undefined): string | null {
  if (meters == null || meters <= 0) return null
  return meters >= 1000 ? `${(meters / 1000).toLocaleString("es-MX", { maximumFractionDigits: 1 })} km` : `${Math.round(meters)} m`
}

export type Heroes = {
  compliance: number | null
  rpe: number | null
  load: number | null
  loadLabel: string
  loadSub: string
}

/**
 * Tres números héroe (V15). Sin modelo de carga la carga es sRPE (no se inventan ECOs);
 * con ECO solo se usa si el llamador trae el valor (semana en curso, de `dashboard.home`).
 */
export function heroes(week: AthleteWeek, eco?: { completed: number | null; planned: number | null } | null): Heroes {
  const useEco = !!eco && eco.completed !== null
  const load = useEco ? Math.round(eco!.completed!) : week.totals.srpe.total
  const nothingPlanned = week.totals.sessions.planned === 0 && week.totals.minutes.planned <= 0
  return {
    compliance: week.totals.compliancePct === null ? null : Math.round(week.totals.compliancePct),
    rpe: week.totals.rpe.mean,
    // Sin nada planificado ni hecho, un "0" gigante no dice nada: la tarjeta muestra su frase vacía
    load: load === 0 && nothingPlanned ? null : load,
    loadLabel: useEco ? "Carga hecha (ECOs)" : "Carga hecha (sRPE)",
    loadSub: useEco && eco!.planned !== null ? `de ${Math.round(eco!.planned).toLocaleString("es-MX")} programados` : minutesText(week.totals.minutes),
  }
}

/** "95 / 180 min" o "Sin minutos programados". */
export function minutesText(m: { planned: number; completed: number }): string {
  if (m.planned <= 0 && m.completed <= 0) return "Sin minutos programados"
  const n = (v: number) => Math.round(v).toLocaleString("es-MX")
  return `${n(m.completed)} de ${n(m.planned)} min`
}

export type ZoneBarRow = { zone: number; minutes: number; planned: number; pct: number }
export type ZoneBlock = { discipline: Disc; rows: ZoneBarRow[]; count: 5 | 7 | 8; totalMinutes: number }

/** Zonas hechas por disciplina de resistencia con minutos; omite disciplinas sin zonas o sin minutos. */
export function zoneBlocks(disciplines: DisciplineWeek[]): ZoneBlock[] {
  const out: ZoneBlock[] = []
  for (const d of disciplines) {
    if (!d.byZone || d.byZone.length === 0) continue
    const total = d.byZone.reduce((a, z) => a + z.completedMinutes, 0)
    const plannedTotal = d.byZone.reduce((a, z) => a + z.plannedMinutes, 0)
    if (total <= 0 && plannedTotal <= 0) continue
    const top = Math.max(...d.byZone.map((z) => z.zone))
    const count = top > 7 ? 8 : top > 5 ? 7 : 5
    const rows = d.byZone
      .map((z) => ({ zone: z.zone, minutes: Math.round(z.completedMinutes), planned: Math.round(z.plannedMinutes), pct: total > 0 ? Math.round((z.completedMinutes / total) * 100) : 0 }))
      .sort((a, b) => a.zone - b.zone)
    out.push({ discipline: d.discipline, rows, count, totalMinutes: Math.round(total) })
  }
  return out
}

/** Disciplinas con sesiones en la semana, para totales por disciplina. */
export function activeDisciplines(disciplines: DisciplineWeek[]): DisciplineWeek[] {
  return disciplines.filter((d) => d.sessions.planned > 0 || d.sessions.completed > 0)
}

/** Comentarios o RPE de la semana, más recientes primero; conserva los que tienen texto. */
export function voiceEntries(comments: WeekComment[]): WeekComment[] {
  return [...comments].filter((c) => c.comment.trim() !== "").sort((a, b) => b.date.localeCompare(a.date))
}

/** La semana no tiene ninguna sesión (ni siquiera canceladas visibles). */
export function isEmptyWeek(week: AthleteWeek): boolean {
  return week.sessions.filter((s) => s.status !== "cancelled").length === 0
}

export type AthleteOption = { athleteId: string; name: string; compliance: number | null; attention: boolean }

/** Selector (V16): atención primero, luego menor cumplimiento (null al final) y nombre. */
export function sortSelector<T extends AthleteOption>(list: T[]): T[] {
  return [...list].sort(
    (a, b) => Number(b.attention) - Number(a.attention) || (a.compliance ?? Infinity) - (b.compliance ?? Infinity) || a.name.localeCompare(b.name, "es"),
  )
}

/** Iniciales (máx. 2) para el avatar. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  return (parts.length === 1 ? parts[0]!.slice(0, 2) : parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase()
}

/** "5–11 dic" para el rango de la semana. */
export function rangeLabel(from: string, to: string): string {
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
  const [, m1, d1] = from.split("-").map(Number)
  const [, m2, d2] = to.split("-").map(Number)
  if (!m1 || !m2) return `${from} – ${to}`
  return m1 === m2 ? `${d1}–${d2} ${months[m2 - 1]}` : `${d1} ${months[m1 - 1]} – ${d2} ${months[m2 - 1]}`
}
