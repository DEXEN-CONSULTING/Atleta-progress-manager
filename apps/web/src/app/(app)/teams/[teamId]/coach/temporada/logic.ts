// Lógica pura de la Línea de temporada (T4.4, V25–V30). Sin React.
// Los tipos reflejan `seasons.list/get` y `events.list` (apps/api/src/routers/seasons.ts y events.ts).
// La carga programada vs hecha sale de `insights.athleteHistory` (misma que el Expediente · Historial).
import { type Disc } from "../atletas/[athleteId]/atleta-logic"
import { loadMetric, type AthleteHistory, type LoadMetric } from "../atletas/[athleteId]/tabs/historial-logic"

export type PhaseKind = "transition" | "base" | "build" | "specific" | "competition"
export type Priority = "A" | "B" | "C"
export type SeasonStatus = "draft" | "active" | "archived"
export type EventModality = "triathlon" | "duathlon" | "aquathlon" | "swim" | "bike" | "run" | "other" | "hyrox"
export type TestKind = "ftp" | "threshold_pace" | "css" | "hr_max" | "other"

export type SeasonSummary = { id: string; teamId: string; athleteId: string; name: string; startDate: string; endDate: string; status: SeasonStatus }
export type SeasonPhase = { id: string; seasonId: string; kind: PhaseKind; startDate: string; endDate: string }
export type SeasonEvent = {
  eventId: string
  priority: Priority
  name: string
  eventDate: string
  modality: EventModality
  distanceLabel: string
  location: string | null
  notes: string | null
}
export type SeasonTest = {
  id: string
  seasonId: string | null
  discipline: Exclude<Disc, "strength">
  kind: TestKind
  testDate: string
  status: "planned" | "done" | "cancelled"
}
export type SeasonDetail = SeasonSummary & { phases: SeasonPhase[]; events: SeasonEvent[]; tests: SeasonTest[] }
export type TeamEventRow = {
  id: string
  name: string
  eventDate: string
  modality: EventModality
  distanceLabel: string
  location: string | null
  athleteCount: number
  athletes: { seasonId: string; athleteId: string; priority: Priority }[]
}

// ---------- Etiquetas ----------

export const PHASE_ORDER: PhaseKind[] = ["transition", "base", "build", "specific", "competition"]
export const PHASE_LABEL: Record<PhaseKind, string> = {
  transition: "Transición", base: "Base", build: "Construcción", specific: "Específico", competition: "Competición",
}
/** Rampa de grises (V29): más oscuro = más cerca de competir. */
export const PHASE_VAR: Record<PhaseKind, string> = {
  transition: "var(--cu-phase-1)", base: "var(--cu-phase-2)", build: "var(--cu-phase-3)", specific: "var(--cu-phase-4)", competition: "var(--cu-phase-5)",
}
/** Rótulo claro sobre las fases oscuras (contraste AA). */
export function phaseInkIsLight(kind: PhaseKind): boolean {
  return kind === "build" || kind === "specific" || kind === "competition"
}
export const PRIORITY_LABEL: Record<Priority, string> = { A: "Objetivo", B: "Importante", C: "Preparación" }
export const MODALITY_LABEL: Record<EventModality, string> = {
  triathlon: "Triatlón", duathlon: "Duatlón", aquathlon: "Acuatlón", swim: "Natación", bike: "Ciclismo", run: "Carrera", other: "Otro", hyrox: "Hyrox",
}
export const TEST_KIND_LABEL: Record<TestKind, string> = {
  ftp: "FTP", threshold_pace: "Ritmo de umbral", css: "CSS", hr_max: "FC máxima", other: "Test",
}
export const TEST_DISC_LABEL: Record<SeasonTest["discipline"], string> = { swim: "Natación", bike: "Ciclismo", run: "Carrera" }
export const TEST_STATUS_LABEL: Record<SeasonTest["status"], string> = { planned: "Programado", done: "Hecho", cancelled: "Cancelado" }

// ---------- Fechas ----------

const DAY_MS = 86_400_000
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
}
/** Días de `a` a `b` (negativo si b es anterior). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS)
}
export function mondayOf(iso: string): string {
  return addDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7))
}
/** "3 dic" */
export function dayLabel(iso: string): string {
  const [, m, d] = iso.split("-").map(Number)
  return m && d ? `${d} ${MONTHS[m - 1]}` : iso
}
/** "3 dic 2026" */
export function fullDayLabel(iso: string): string {
  return `${dayLabel(iso)} ${iso.slice(0, 4)}`
}
export function rangeLabel(from: string, to: string): string {
  return `${fullDayLabel(from)} – ${fullDayLabel(to)}`
}
/** Semanas que faltan para `date` (redondeo hacia arriba); null si ya pasó. 0 = esta semana o hoy. */
export function weeksUntil(date: string, today: string): number | null {
  const d = daysBetween(today, date)
  return d < 0 ? null : Math.ceil(d / 7)
}

// ---------- Eje de tiempo ----------

export type TimeAxis = { from: string; to: string; days: number }

export function timeAxis(from: string, to: string): TimeAxis {
  const days = Math.max(1, daysBetween(from, to) + 1)
  return { from, to, days }
}
/** Posición (0–1) del inicio de un día; se recorta al eje. */
export function dayFraction(date: string, axis: TimeAxis): number {
  return Math.min(1, Math.max(0, daysBetween(axis.from, date) / axis.days))
}
/** Posición (0–1) del centro del día de un evento o test; null si cae fuera del eje. */
export function markFraction(date: string, axis: TimeAxis): number | null {
  const d = daysBetween(axis.from, date)
  return d < 0 || d >= axis.days ? null : (d + 0.5) / axis.days
}
/** Tramo (inicio y ancho en fracción del eje) de un rango inclusivo; null si queda fuera. */
export function spanOf(start: string, end: string, axis: TimeAxis): { left: number; width: number } | null {
  const s = daysBetween(axis.from, start)
  const e = daysBetween(axis.from, end) + 1
  if (e <= 0 || s >= axis.days || e <= s) return null
  const left = Math.max(0, s) / axis.days
  const right = Math.min(axis.days, e) / axis.days
  return { left, width: right - left }
}
export type MonthTick = { date: string; label: string; left: number }
/** Marcas de mes (el día 1 de cada mes dentro del eje; el primer tick es el inicio del eje si no es día 1). */
export function monthTicks(axis: TimeAxis): MonthTick[] {
  const ticks: MonthTick[] = []
  for (let i = 0; i < axis.days; i++) {
    const date = addDays(axis.from, i)
    if (date.endsWith("-01") || i === 0) {
      const m = Number(date.slice(5, 7))
      ticks.push({ date, label: m === 1 || i === 0 ? `${MONTHS[m - 1]} ${date.slice(2, 4)}` : MONTHS[m - 1]!, left: i / axis.days })
    }
  }
  return ticks
}

// ---------- Fases, eventos y tests ----------

export type PhaseSpan = SeasonPhase & { left: number; width: number }
export function phaseSpans(phases: SeasonPhase[], axis: TimeAxis): PhaseSpan[] {
  return [...phases]
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .flatMap((p) => {
      const s = spanOf(p.startDate, p.endDate, axis)
      return s ? [{ ...p, ...s }] : []
    })
}
export function phaseOn(phases: SeasonPhase[], date: string): SeasonPhase | null {
  return phases.find((p) => p.startDate <= date && date <= p.endDate) ?? null
}

export const PRIORITY_RANK: Record<Priority, number> = { A: 0, B: 1, C: 2 }
/** Orden por prioridad (A, B, C), luego fecha y nombre. */
export function sortByPriority<T extends { priority: Priority; eventDate: string; name: string }>(events: T[]): T[] {
  return [...events].sort(
    (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.eventDate.localeCompare(b.eventDate) || a.name.localeCompare(b.name, "es"),
  )
}
export function sortByDate<T extends { eventDate: string; name: string }>(events: T[]): T[] {
  return [...events].sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.name.localeCompare(b.name, "es"))
}
/** La competencia A que ancla la temporada (a lo más una, V26). */
export function anchorEvent(events: SeasonEvent[]): SeasonEvent | null {
  return events.find((e) => e.priority === "A") ?? null
}
/** Próxima competencia (a partir de hoy), con prioridad más alta primero si coinciden en fecha. */
export function nextEvent(events: SeasonEvent[], today: string): SeasonEvent | null {
  const up = sortByDate(events.map((e) => ({ ...e }))).filter((e) => e.eventDate >= today)
  return up[0] ?? null
}

export type EventMark = SeasonEvent & { x: number }
export function eventMarks(events: SeasonEvent[], axis: TimeAxis): EventMark[] {
  return sortByDate(events).flatMap((e) => {
    const x = markFraction(e.eventDate, axis)
    return x === null ? [] : [{ ...e, x }]
  })
}
export type TestMark = SeasonTest & { x: number }
/** Tests como marcas (V29); los cancelados no se dibujan. */
export function testMarks(tests: SeasonTest[], axis: TimeAxis): TestMark[] {
  return [...tests]
    .filter((t) => t.status !== "cancelled")
    .sort((a, b) => a.testDate.localeCompare(b.testDate))
    .flatMap((t) => {
      const x = markFraction(t.testDate, axis)
      return x === null ? [] : [{ ...t, x }]
    })
}
export function testTitle(t: SeasonTest): string {
  return `${TEST_KIND_LABEL[t.kind]} · ${TEST_DISC_LABEL[t.discipline]}`
}

/** De la lista de temporadas de un atleta, la que se muestra: la activa que contiene hoy, la activa más reciente, el borrador más reciente. */
export function pickSeason(list: SeasonSummary[], today: string): SeasonSummary | null {
  const byStart = (a: SeasonSummary, b: SeasonSummary) => b.startDate.localeCompare(a.startDate)
  const active = list.filter((s) => s.status === "active").sort(byStart)
  return active.find((s) => s.startDate <= today && today <= s.endDate) ?? active[0] ?? list.filter((s) => s.status === "draft").sort(byStart)[0] ?? null
}

// ---------- Carga semanal programada vs hecha (V28) ----------

export type LoadBar = {
  from: string
  to: string
  /** Semanas que cubre el periodo (1 por semana; ~4 si el historial viene agrupado por mes). */
  weeks: number
  /** Carga por semana: en periodos mensuales es el promedio semanal. */
  planned: number
  done: number
  plannedTotal: number
  doneTotal: number
  current: boolean
  future: boolean
}

/** Rango de `insights.athleteHistory` para una temporada (el contrato admite hasta 366 días). */
export function seasonHistoryRange(season: Pick<SeasonSummary, "startDate" | "endDate">): { from: string; to: string } {
  const last = addDays(season.startDate, 365)
  return { from: season.startDate, to: season.endDate < last ? season.endDate : last }
}

/** Barras de carga por periodo del historial (semana, o mes si el rango pasa de 26 semanas). ECOs si todo trae ECOs; si no, minutos. */
export function loadBars(history: AthleteHistory): { bars: LoadBar[]; metric: LoadMetric } {
  const metric = loadMetric(history.periods)
  const bars = history.periods.map((p) => {
    const plannedTotal = (metric === "eco" ? p.load.planned : p.minutes.planned) ?? 0
    const doneTotal = (metric === "eco" ? p.load.completed : p.minutes.completed) ?? 0
    const weeks = Math.max(1, Math.round((daysBetween(p.from, p.to) + 1) / 7))
    return {
      from: p.from,
      to: p.to,
      weeks,
      planned: Math.round(plannedTotal / weeks),
      done: Math.round(doneTotal / weeks),
      plannedTotal,
      doneTotal,
      current: p.current,
      future: p.from > history.today,
    }
  })
  return { bars, metric }
}

/** Posición y ancho (fracción del eje) de una barra; null si queda fuera. */
export function barSpan(bar: Pick<LoadBar, "from" | "to">, axis: TimeAxis): { left: number; width: number } | null {
  return spanOf(bar.from, bar.to, axis)
}

/** Programado y hecho de los periodos ya terminados (la semana en curso y las futuras no cuentan); pct = hecho / programado. */
export function loadSummary(bars: LoadBar[]): { planned: number; done: number; pct: number | null } {
  const past = bars.filter((b) => !b.current && !b.future)
  const planned = past.reduce((s, b) => s + b.plannedTotal, 0)
  const done = past.reduce((s, b) => s + b.doneTotal, 0)
  return { planned, done, pct: planned > 0 ? Math.round((done / planned) * 100) : null }
}
export function hasLoad(bars: LoadBar[]): boolean {
  return bars.some((b) => b.plannedTotal > 0 || b.doneTotal > 0)
}

// ---------- Vista de equipo ----------

export type Lane = { season: SeasonDetail; name: string; spans: PhaseSpan[]; marks: EventMark[]; current: SeasonPhase | null; anchor: SeasonEvent | null; weeksToAnchor: number | null }

/** Eje común: de la primera fecha de inicio a la última de fin de las temporadas activas. */
export function teamAxis(seasons: Pick<SeasonSummary, "startDate" | "endDate">[]): TimeAxis | null {
  if (seasons.length === 0) return null
  const from = seasons.reduce((m, s) => (s.startDate < m ? s.startDate : m), seasons[0]!.startDate)
  const to = seasons.reduce((m, s) => (s.endDate > m ? s.endDate : m), seasons[0]!.endDate)
  return timeAxis(from, to)
}

/** Un carril por atleta con temporada activa, ordenado por la fecha de su competencia A (la más cercana primero) y luego por nombre. */
export function buildLanes(seasons: SeasonDetail[], names: Record<string, string>, axis: TimeAxis, today: string): Lane[] {
  const lanes = seasons.map((season) => {
    const anchor = anchorEvent(season.events)
    return {
      season,
      name: names[season.athleteId] ?? "Atleta",
      spans: phaseSpans(season.phases, axis),
      marks: eventMarks(season.events, axis),
      current: phaseOn(season.phases, today),
      anchor,
      weeksToAnchor: anchor ? weeksUntil(anchor.eventDate, today) : null,
    }
  })
  const key = (l: Lane) => (l.anchor && l.anchor.eventDate >= today ? l.anchor.eventDate : "9999-12-31")
  return lanes.sort((a, b) => key(a).localeCompare(key(b)) || a.name.localeCompare(b.name, "es"))
}

/** Fila de competencias del equipo: eventos del equipo con cuántos atletas van, ordenados por fecha. */
export function teamEventMarks(events: TeamEventRow[], axis: TimeAxis, activeSeasonIds: Set<string>): (TeamEventRow & { x: number; count: number; hasA: boolean })[] {
  return [...events]
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.name.localeCompare(b.name, "es"))
    .flatMap((e) => {
      const x = markFraction(e.eventDate, axis)
      if (x === null) return []
      const going = e.athletes.filter((a) => activeSeasonIds.has(a.seasonId))
      return [{ ...e, x, count: going.length, hasA: going.some((a) => a.priority === "A") }]
    })
}

export function teamSummary(lanes: Lane[], events: { count: number; hasA: boolean; eventDate: string; name: string }[], today: string) {
  const next = events.find((e) => e.eventDate >= today && e.count > 0) ?? null
  return { athletes: lanes.length, anchors: lanes.filter((l) => l.anchor).length, next }
}

// ---------- Vista del atleta ----------

/** Vertical (C): un bloque por mes con sus fases, competencias, tests y la carga del mes. */
export type MonthBlock = {
  key: string
  label: string
  year: string
  from: string
  to: string
  current: boolean
  phases: { kind: PhaseKind; start: string; end: string }[]
  events: SeasonEvent[]
  tests: SeasonTest[]
  planned: number
  done: number
}

export function monthBlocks(season: SeasonDetail, bars: LoadBar[], today: string): MonthBlock[] {
  const blocks: MonthBlock[] = []
  let cursor = `${season.startDate.slice(0, 7)}-01`
  while (cursor <= season.endDate) {
    const key = cursor.slice(0, 7)
    const [y, m] = key.split("-").map(Number) as [number, number]
    const nextMonth = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`
    const from = cursor < season.startDate ? season.startDate : cursor
    const lastDay = addDays(nextMonth, -1)
    const to = lastDay > season.endDate ? season.endDate : lastDay
    // Una semana cuenta en el mes donde cae su mitad (jueves), como en el calendario ISO
    const mine = bars.filter((b) => addDays(b.from, Math.floor(daysBetween(b.from, b.to) / 2)).slice(0, 7) === key)
    blocks.push({
      key,
      label: MONTHS[m - 1]!,
      year: String(y),
      from,
      to,
      current: today >= from && today <= to,
      phases: season.phases
        .filter((p) => p.startDate <= to && p.endDate >= from)
        .sort((a, b) => a.startDate.localeCompare(b.startDate))
        .map((p) => ({ kind: p.kind, start: p.startDate < from ? from : p.startDate, end: p.endDate > to ? to : p.endDate })),
      events: sortByPriority(season.events.filter((e) => e.eventDate >= from && e.eventDate <= to)),
      tests: season.tests.filter((t) => t.status !== "cancelled" && t.testDate >= from && t.testDate <= to).sort((a, b) => a.testDate.localeCompare(b.testDate)),
      planned: mine.reduce((s, b) => s + b.plannedTotal, 0),
      done: mine.reduce((s, b) => s + b.doneTotal, 0),
    })
    cursor = nextMonth
  }
  return blocks
}

/** Texto de accesibilidad de una barra de carga. */
export function barText(b: LoadBar, unit: string): string {
  const per = b.weeks > 1 ? " por semana (promedio)" : ""
  return `${dayLabel(b.from)}: programado ${b.planned} ${unit}${per}, hecho ${b.future ? "—" : `${b.done} ${unit}`}`
}
