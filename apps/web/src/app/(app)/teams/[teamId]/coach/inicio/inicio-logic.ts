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
  /** Mesociclo asignado que empieza la semana próxima (aún no arranca), opcional. */
  upcomingMesocycle?: { planId: string; planName: string; startDate: string; totalWeeks: number } | null
  attention: boolean
  /** Sesiones de la semana (sin canceladas), opcional. */
  weekSessions?: HomeWeekSession[]
  /** Próxima competencia A/B, opcional. */
  nextEvent?: HomeNextEvent | null
}
export type HomeDiscipline = "strength" | "swim" | "bike" | "run"
export type HomeWeekSession = { id: string; date: string; discipline: HomeDiscipline; name: string | null; status: "completed" | "skipped" | "pending" | "missed" | "cancelled" }
export type HomeNextEvent = { name: string; date: string; priority: "A" | "B" }
export type HomePreviousWeek = { completed: number; due: number; compliance: number | null }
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
  previousWeek?: HomePreviousWeek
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

export function mesoText(m: HomeAthlete["mesocycle"], upcoming?: HomeAthlete["upcomingMesocycle"]): string {
  if (m) return `Sem ${m.week}/${m.totalWeeks} · ${m.planName}`
  return upcoming ? `Próximamente · ${upcoming.planName}` : "Sin mesociclo"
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

// ── Rediseño del Inicio: atención vs configuración, semana, agenda de hoy ───────────────────────────

const SETUP_KINDS: PendingKind[] = ["no_plan_next_week", "no_zones"]
/** true si el pendiente es de configuración (sin plan, sin zonas) y no de atención. */
export const isSetupKind = (k: PendingKind): boolean => SETUP_KINDS.includes(k)

/** Separa lo que salió mal (atención) de lo pendiente de configurar; ambos ya ordenados por urgencia. */
export function splitPendings(pendings: HomePending[]): { attention: HomePending[]; setup: HomePending[] } {
  const sorted = sortPendings(pendings)
  return { attention: sorted.filter((p) => !isSetupKind(p.kind)), setup: sorted.filter((p) => isSetupKind(p.kind)) }
}

/** Contadores por tipo de atención (para los chips que filtran). Solo tipos con al menos uno. */
export function attentionCounts(attention: HomePending[]): { kind: PendingKind; count: number }[] {
  const order: PendingKind[] = ["missed_session", "high_rpe", "new_comment"]
  return order.map((kind) => ({ kind, count: attention.filter((p) => p.kind === kind).length })).filter((c) => c.count > 0)
}

/** "2 sin hacer", "1 RPE alto", "3 comentarios". */
export function chipLabel(kind: PendingKind, count: number): string {
  switch (kind) {
    case "missed_session": return `${count} sin hacer`
    case "high_rpe": return `${count} RPE alto`
    case "new_comment": return count === 1 ? "1 comentario" : `${count} comentarios`
    case "no_plan_next_week": return `${count} sin plan`
    case "no_zones": return `${count} sin zonas`
  }
}

/** "3 atletas sin plan la próxima semana · 1 sin zonas". */
export function setupSummary(setup: HomePending[]): string {
  const plan = setup.filter((p) => p.kind === "no_plan_next_week").length
  const zones = setup.filter((p) => p.kind === "no_zones").length
  const parts: string[] = []
  if (plan) parts.push(`${plan} ${plan === 1 ? "atleta sin plan" : "atletas sin plan"} la próxima semana`)
  if (zones) parts.push(`${zones} ${zones === 1 ? "atleta sin zonas" : "atletas sin zonas"}`)
  return parts.join(" · ")
}

export type AthleteState = "attention" | "setup" | "ok"

/** Estado del atleta: atención si tiene algo que salió mal; configurar si solo falta plan/zonas. */
export function athleteStates(pendings: HomePending[]): Map<string, AthleteState> {
  const m = new Map<string, AthleteState>()
  for (const p of pendings) {
    if (!isSetupKind(p.kind)) m.set(p.athleteId, "attention")
    else if (m.get(p.athleteId) !== "attention") m.set(p.athleteId, "setup")
  }
  return m
}

const STATE_RANK: Record<AthleteState, number> = { attention: 0, setup: 1, ok: 2 }
export function sortByState(athletes: HomeAthlete[], states: Map<string, AthleteState>): HomeAthlete[] {
  const st = (a: HomeAthlete) => states.get(a.athleteId) ?? "ok"
  return [...athletes].sort(
    (a, b) =>
      STATE_RANK[st(a)] - STATE_RANK[st(b)] ||
      (a.compliance ?? Infinity) - (b.compliance ?? Infinity) ||
      a.name.localeCompare(b.name, "es"),
  )
}

export const STATE_LABEL: Record<AthleteState, string> = { attention: "Atención", setup: "Por configurar", ok: "Al día" }

/** Atletas distintos con algo de atención (no cuenta configuración). */
export function attentionAthletes(pendings: HomePending[]): number {
  return new Set(pendings.filter((p) => !isSetupKind(p.kind)).map((p) => p.athleteId)).size
}

export const DAY_LETTERS = ["L", "M", "X", "J", "V", "S", "D"] as const

export function addDaysIso(iso: string, n: number): string {
  const t = Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000
  return new Date(t).toISOString().slice(0, 10)
}

/** Los 7 días (lunes a domingo) de la semana que empieza en `from`. */
export function weekDays(from: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysIso(from, i))
}

/** Número de día del mes de "2026-12-03" → 3. */
export const dayNumber = (iso: string): number => Number(iso.slice(8, 10))

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  return ((parts[0]![0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]![0] ?? "") : "")).toUpperCase()
}

/** Disciplinas distintas de la semana del atleta, en orden de aparición. */
export function athleteDisciplines(a: HomeAthlete): HomeDiscipline[] {
  return [...new Set((a.weekSessions ?? []).map((s) => s.discipline))]
}

export const DISCIPLINE_NAME: Record<HomeDiscipline, string> = { strength: "Fuerza", swim: "Natación", bike: "Ciclismo", run: "Carrera" }

/** Título de la sesión en la matriz: nombre de la rutina o, sin él, la disciplina. */
export const sessionTitle = (s: HomeWeekSession): string => s.name?.trim() || DISCIPLINE_NAME[s.discipline]

export function markOf(status: HomeWeekSession["status"]): MarkStatus {
  return status === "completed" ? "done" : status === "skipped" ? "skipped" : status === "missed" ? "missed" : "pending"
}

export type AgendaItem = { athleteId: string; athleteName: string; session: HomeWeekSession }

/** Sesiones del equipo en un día de la semana, por nombre de atleta. */
export function agendaFor(athletes: HomeAthlete[], date: string): AgendaItem[] {
  const out: AgendaItem[] = []
  for (const a of athletes) for (const s of a.weekSessions ?? []) if (s.date === date) out.push({ athleteId: a.athleteId, athleteName: a.name, session: s })
  return out.sort((x, y) => x.athleteName.localeCompare(y.athleteName, "es"))
}

/** Sesiones por día y disciplinas (para los puntos de la tira semanal). */
export function dayDots(athletes: HomeAthlete[], days: string[]): Map<string, { count: number; disciplines: HomeDiscipline[] }> {
  const m = new Map(days.map((d) => [d, { count: 0, disciplines: [] as HomeDiscipline[] }]))
  for (const a of athletes) {
    for (const s of a.weekSessions ?? []) {
      const e = m.get(s.date)
      if (!e) continue
      e.count++
      if (!e.disciplines.includes(s.discipline)) e.disciplines.push(s.discipline)
    }
  }
  return m
}

/** Agenda por defecto: hoy; si no hay sesiones hoy, mañana (con etiqueta). */
export function defaultAgendaDate(athletes: HomeAthlete[], today: string, days: string[]): { date: string; isTomorrow: boolean } {
  if (agendaFor(athletes, today).length > 0) return { date: today, isTomorrow: false }
  const tomorrow = addDaysIso(today, 1)
  if (days.includes(tomorrow) && agendaFor(athletes, tomorrow).length > 0) return { date: tomorrow, isTomorrow: true }
  return { date: today, isTomorrow: false }
}

/** Variación en puntos o unidades respecto a la semana anterior; null si falta alguno. */
export const deltaOf = (cur: number | null, prev: number | null | undefined): number | null =>
  cur === null || prev === null || prev === undefined ? null : cur - prev

/** "Ironman 70.3 · 12 ene (en 38 d)" con prioridad A/B delante. */
export function nextEventText(e: HomeNextEvent | null | undefined, today: string): string | null {
  if (!e) return null
  const days = Math.round((Date.parse(`${e.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  const when = days <= 0 ? "hoy" : days === 1 ? "mañana" : `en ${days} d`
  return `${e.priority} · ${e.name} · ${shortDate(e.date)} (${when})`
}
