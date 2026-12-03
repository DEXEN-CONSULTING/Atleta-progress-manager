// Lógica pura del Inicio del coach (T1.2, V14): resúmenes del equipo, pendientes y filas de la tabla.
// Sin React. Los tipos reflejan la respuesta de `dashboard.home` (apps/api/src/routers/dashboard.ts).

export type HomeLoad = {
  method: "eco" | "srpe"
  planned: number | null
  completed: number | null
  plannedMinutes: number
  completedMinutes: number
  estimated: boolean
}
export type HomeSessions = { planned: number; completed: number; skipped: number; pending: number; overdue: number }
export type HomeAthlete = {
  athleteId: string
  name: string
  sessions: HomeSessions
  compliance: number | null
  load: HomeLoad
  mesocycle: { planId: string; planName: string; week: number; totalWeeks: number } | null
  attention: boolean
}
export type PendingKind = "missed_session" | "high_rpe" | "new_comment" | "no_plan_next_week" | "no_zones"
export type HomePending = {
  kind: PendingKind
  athleteId: string
  athleteName: string
  sessionId?: string
  sessionName?: string | null
  date?: string
  rpe?: number | null
  comment?: string
}
export type DashboardHome = {
  today: string
  week: { from: string; to: string }
  loadMethod: "eco" | "srpe"
  pendings: HomePending[]
  athletes: HomeAthlete[]
}

export type TeamSummary = {
  /** Cumplimiento del equipo (0–100, entero), ponderado por sesiones exigibles; null si aún no hay nada exigible. */
  compliance: number | null
  method: "eco" | "srpe"
  /** ECOs hechos o sRPE total; null si ningún atleta tiene dato. */
  loadDone: number | null
  /** ECOs programados; null en sRPE (no se inventan ECOs). */
  loadPlanned: number | null
  plannedMinutes: number
  completedMinutes: number
  attentionCount: number
  athleteCount: number
}

export function teamSummary(home: Pick<DashboardHome, "athletes" | "loadMethod">): TeamSummary {
  let done = 0
  let due = 0
  let loadDone = 0
  let loadPlanned = 0
  let hasDone = false
  let hasPlanned = false
  let plannedMinutes = 0
  let completedMinutes = 0
  for (const a of home.athletes) {
    done += a.sessions.completed
    due += a.sessions.completed + a.sessions.skipped + a.sessions.overdue
    plannedMinutes += a.load.plannedMinutes
    completedMinutes += a.load.completedMinutes
    if (a.load.completed !== null) {
      loadDone += a.load.completed
      hasDone = true
    }
    if (a.load.planned !== null) {
      loadPlanned += a.load.planned
      hasPlanned = true
    }
  }
  const eco = home.loadMethod === "eco"
  return {
    compliance: due > 0 ? Math.round((done / due) * 100) : null,
    method: home.loadMethod,
    loadDone: hasDone ? Math.round(loadDone) : null,
    loadPlanned: eco && hasPlanned ? Math.round(loadPlanned) : null,
    plannedMinutes: Math.round(plannedMinutes),
    completedMinutes: Math.round(completedMinutes),
    attentionCount: home.athletes.filter((a) => a.attention).length,
    athleteCount: home.athletes.length,
  }
}

const PRIORITY: Record<PendingKind, number> = { missed_session: 0, high_rpe: 1, new_comment: 2, no_plan_next_week: 3, no_zones: 4 }

/** Ordena por urgencia (V14), luego por fecha más reciente y nombre; no muta la entrada. */
export function sortPendings(pendings: HomePending[]): HomePending[] {
  return [...pendings].sort(
    (a, b) =>
      PRIORITY[a.kind] - PRIORITY[b.kind] ||
      (b.date ?? "").localeCompare(a.date ?? "") ||
      a.athleteName.localeCompare(b.athleteName, "es"),
  )
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

/** "2026-12-03" → "3 dic" (sin zona horaria). */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number)
  if (!m || !d) return iso
  return `${d} ${MONTHS[m - 1]}`
}

/** "2026-12-03" → "Jueves 3 de diciembre". */
export function longDate(iso: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`)
  if (!Number.isFinite(t)) return iso
  const s = new Date(t).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
  return s.replace(",", "").replace(/^./, (c) => c.toUpperCase())
}

/** Texto del pendiente: qué pasó, sin repetir el nombre del atleta. */
export function pendingText(p: HomePending): string {
  const ses = p.sessionName ? `“${p.sessionName}”` : "una sesión"
  const when = p.date ? ` (${shortDate(p.date)})` : ""
  switch (p.kind) {
    case "missed_session":
      return `No hizo ${ses}${when}`
    case "high_rpe":
      return `Esfuerzo muy alto en ${ses}${p.rpe != null ? `: RPE ${p.rpe}` : ""}${when}`
    case "new_comment":
      return `Comentó ${ses}${when}${p.comment ? `: ${p.comment}` : ""}`
    case "no_plan_next_week":
      return "Sin sesiones la próxima semana"
    case "no_zones":
      return "Sin zonas configuradas"
  }
}

/** Etiqueta corta del tipo de pendiente. */
export const PENDING_LABEL: Record<PendingKind, string> = {
  missed_session: "No hecha",
  high_rpe: "RPE alto",
  new_comment: "Comentario",
  no_plan_next_week: "Sin plan",
  no_zones: "Sin zonas",
}

/** Atletas con atención primero, luego menor cumplimiento (null al final) y nombre. */
export function sortAthletes(athletes: HomeAthlete[]): HomeAthlete[] {
  return [...athletes].sort(
    (a, b) =>
      Number(b.attention) - Number(a.attention) ||
      (a.compliance ?? Infinity) - (b.compliance ?? Infinity) ||
      a.name.localeCompare(b.name, "es"),
  )
}

export function filterAthletes(athletes: HomeAthlete[], onlyAttention: boolean): HomeAthlete[] {
  return onlyAttention ? athletes.filter((a) => a.attention) : athletes
}

const n0 = (v: number) => v.toLocaleString("es-MX", { maximumFractionDigits: 0 })

/** "120 / 200 ECOs" en ECO; en sRPE "340 sRPE" (sin programado: no se inventan ECOs) o "—" sin RPE. */
export function loadText(load: HomeLoad): string {
  if (load.method === "eco") {
    if (load.completed === null || load.planned === null) return "—"
    return `${n0(load.completed)} / ${n0(load.planned)} ECOs`
  }
  return load.completed === null ? "—" : `${n0(load.completed)} sRPE`
}

/** Minutos hechos / programados ("95 / 180 min"); "—" si no hay nada programado. */
export function minutesText(load: Pick<HomeLoad, "plannedMinutes" | "completedMinutes">): string {
  if (load.plannedMinutes <= 0 && load.completedMinutes <= 0) return "—"
  return `${n0(load.completedMinutes)} / ${n0(load.plannedMinutes)} min`
}

export function mesoText(m: HomeAthlete["mesocycle"]): string {
  return m ? `Sem ${m.week}/${m.totalWeeks} · ${m.planName}` : "Sin mesociclo"
}

export type MarkStatus = "done" | "pending" | "skipped" | "missed"

/** Una marca por sesión de la semana, con estado por forma: hechas, saltadas, vencidas y por venir. */
export function sessionMarks(s: HomeSessions): MarkStatus[] {
  const upcoming = Math.max(0, s.pending - s.overdue)
  return [
    ...Array<MarkStatus>(s.completed).fill("done"),
    ...Array<MarkStatus>(s.skipped).fill("skipped"),
    ...Array<MarkStatus>(s.overdue).fill("missed"),
    ...Array<MarkStatus>(upcoming).fill("pending"),
  ]
}

/** "3 de 5 hechas" para lectores de pantalla y tooltip. */
export function sessionsText(s: HomeSessions): string {
  return `${s.completed} de ${s.planned} hechas`
}

// ── Acciones rápidas móviles (V9, T1.8) ──────────────────────────────────────

export type QuickAction = { key: string; label: string; href: string }

/**
 * Acciones rápidas de un pendiente, solo con rutas que ya existen: ver la sesión (y sus comentarios),
 * asignar una sesión cuando falta plan y abrir el expediente. La primera es la principal.
 */
export function quickActions(p: HomePending, teamId: string): QuickAction[] {
  const expediente: QuickAction = { key: "expediente", label: "Expediente", href: `/teams/${teamId}/coach/atletas/${p.athleteId}` }
  const session: QuickAction | null = p.sessionId
    ? { key: "sesion", label: p.kind === "new_comment" ? "Ver comentario" : "Ver sesión", href: `/teams/${teamId}/sesiones/${p.sessionId}` }
    : null
  if (p.kind === "no_plan_next_week") {
    return [{ key: "asignar", label: "Asignar sesión", href: `/teams/${teamId}/sesiones/new?category=training` }, expediente]
  }
  return session ? [session, expediente] : [expediente]
}

/** Aria-label de una acción rápida: incluye el atleta para lectores de pantalla. */
export const quickActionLabel = (a: QuickAction, athleteName: string): string => `${a.label}: ${athleteName}`
