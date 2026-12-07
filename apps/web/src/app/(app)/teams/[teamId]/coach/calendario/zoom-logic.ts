// Lógica pura del calendario "zoom" del coach (un atleta): estado en la URL, semanas, resumen del día, segmentos del
// anillo, cumplimiento, temporada → semanas y navegación entre vecinos. Sin React (probada con node:test).
// Datos: `sessions.athleteRange` (sesiones) y `sessions.athleteTimeline` (semanas + temporadas). Las temporadas son
// opcionales: la línea de tiempo es continua y no depende de ellas.

import { addDays, mondayOf } from "@/lib/week"
import { DISCIPLINE_COLORS } from "@/lib/endurance-format"
import { DISCIPLINE_NAME, dayTitle, isDate, weekDays, weekLabel, type CalAthlete, type CalDiscipline, type CalSession, type CalStatus } from "./logic"

// ---------- Tipos de la API ----------

/** Una sesión de `sessions.athleteRange` (el atleta va aparte, en la URL). */
export type ZoomSession = Omit<CalSession, "athleteId"> & {
  /** Empezada y sin terminar. El estado sigue siendo `pending` (o `missed` si es de un día pasado). */
  partial: boolean
  hasComment: boolean
  /** Minutos estimados (resistencia con el flag `endurance`); fuerza o sin flag: null. */
  durationMinutes: number | null
}

/** Una semana de `sessions.athleteTimeline`. */
export type TimelineWeek = {
  weekStart: string
  planned: number
  completed: number
  skipped: number
  missed: number
  pending: number
  due: number
  compliancePct: number | null
  plannedMinutes: number | null
  doneMinutes: number | null
  commentsCount: number
  rpeMean: number | null
}

export type PhaseKind = "transition" | "base" | "build" | "specific" | "competition"
export type EventPriority = "A" | "B" | "C"
export type ZoomSeason = {
  id: string
  name: string
  startDate: string
  endDate: string
  status: "draft" | "active" | "archived"
  phases: { id: string; kind: PhaseKind; startDate: string; endDate: string }[]
  events: { eventId: string; name: string; eventDate: string; modality: string; priority: EventPriority }[]
  mesocycles: { assignmentId: string; planId: string; name: string; startDate: string; endDate: string; phase: PhaseKind | null }[]
}

export const PHASE_LABEL: Record<PhaseKind, string> = { transition: "Transición", base: "Base", build: "Construcción", specific: "Específica", competition: "Competencia" }

// ---------- Estado en la URL ----------

/** Niveles bajo la línea de tiempo (siempre visible). Las rutinas del día se ven dentro del nivel `dia`. */
export type ZoomLevel = "meso" | "semana" | "dia"
export const ZOOM_LEVELS: readonly ZoomLevel[] = ["meso", "semana", "dia"]

export type ZoomState = { athleteId: string | null; level: ZoomLevel; week: string; day: string | null }

/**
 * Lee `?atleta=&nivel=&semana=&dia=`. Valores inválidos se ignoran: semana = la de hoy, nivel `semana`. Un `dia` dentro de
 * la semana fuerza el nivel `dia`; `nivel=dia` sin día válido baja a `semana`; en `meso` no hay día.
 */
export function parseZoomState(get: (key: string) => string | null, today: string): ZoomState {
  const raw = get("semana")
  const week = isDate(raw) ? mondayOf(raw) : mondayOf(today)
  const athleteId = get("atleta")?.trim() || null
  const lvl = get("nivel")
  const dia = get("dia")
  const day = isDate(dia) && weekDays(week).includes(dia) ? dia : null
  if (lvl === "meso") return { athleteId, level: "meso", week, day: null }
  if (day) return { athleteId, level: "dia", week, day }
  return { athleteId, level: "semana", week, day: null }
}

/** Query string sin los valores por defecto (nivel `semana`, semana de hoy); "" si todo es por defecto. */
export function zoomQuery(s: ZoomState, today: string): string {
  const q = new URLSearchParams()
  if (s.athleteId) q.set("atleta", s.athleteId)
  if (s.level === "meso") q.set("nivel", "meso")
  if (s.week !== mondayOf(today)) q.set("semana", s.week)
  if (s.level === "dia" && s.day) q.set("dia", s.day)
  const out = q.toString()
  return out ? `?${out}` : ""
}

/** Calendario de un atleta (modo zoom) desde la vista del equipo, en la misma semana: `/coach/calendario?atleta=…`. */
export function athleteCalendarHref(teamId: string, athleteId: string, week: string, today: string): string {
  return `/teams/${teamId}/coach/calendario${zoomQuery({ athleteId, level: "semana", week: mondayOf(week), day: null }, today)}`
}

/** Cambia de nivel conservando lo posible: al bajar a `dia` sin día elige hoy si cae en la semana, si no el lunes. */
export function withLevel(s: ZoomState, level: ZoomLevel, today: string): ZoomState {
  if (level === "dia") {
    const days = weekDays(s.week)
    return { ...s, level, day: s.day && days.includes(s.day) ? s.day : days.includes(today) ? today : s.week }
  }
  return { ...s, level, day: null }
}

// ---------- Semanas ----------

export const isMonday = (date: string): boolean => isDate(date) && mondayOf(date) === date
export const addWeeks = (week: string, n: number): string => addDays(week, n * 7)

/** Semanas (lunes) de `from` a `to` inclusive, ambas normalizadas al lunes. */
export function weekRange(from: string, to: string): string[] {
  const out: string[] = []
  for (let w = mondayOf(from); w <= mondayOf(to); w = addDays(w, 7)) out.push(w)
  return out
}

/** Rango de fechas (lunes a domingo) que cubre `before` semanas antes y `after` después de la semana dada. */
export function timelineRange(week: string, before: number, after: number): { from: string; to: string } {
  return { from: addWeeks(mondayOf(week), -before), to: addDays(addWeeks(mondayOf(week), after), 6) }
}

/** Vecinos de una semana. */
export const siblingWeek = (week: string, dir: -1 | 1): string => addWeeks(week, dir)

/** Día vecino cruzando el límite de semana: devuelve el día y la semana (lunes) a la que pertenece. */
export function siblingDay(day: string, dir: -1 | 1): { day: string; week: string } {
  const next = addDays(day, dir)
  return { day: next, week: mondayOf(next) }
}

/** Mueve el estado a su vecino anterior/siguiente según el nivel (en `meso`, a la semana inicial del meso vecino). */
export function stepState(s: ZoomState, dir: -1 | 1, bands: readonly TimelineBand[] = []): ZoomState {
  if (s.level === "dia" && s.day) {
    const n = siblingDay(s.day, dir)
    return { ...s, week: n.week, day: n.day }
  }
  if (s.level === "meso") {
    const n = siblingMeso(s.week, bands, dir)
    return n ? { ...s, week: n } : s
  }
  return { ...s, week: siblingWeek(s.week, dir) }
}

// ---------- Día ----------

export type DayTone = "neutral" | "done" | "warn"
export type DaySummary = {
  count: number
  done: number
  /** `done`: todo hecho (día pasado o hoy); `warn`: algo no hecho, saltado o a medias; `neutral`: futuro, vacío o pendiente de hoy. */
  tone: DayTone
  /** RPE más alto de las hechas; null si ninguna lo trae. */
  rpe: number | null
  hasComment: boolean
  /** Minutos estimados sumados; 0 si no hay estimaciones. */
  minutes: number
  past: boolean
  today: boolean
}

/** Sesiones de un día (ya ordenadas por la API) de una lista cualquiera. */
export const daySessions = (sessions: readonly ZoomSession[], date: string): ZoomSession[] => sessions.filter((s) => s.date === date)

export function daySummary(sessions: readonly ZoomSession[], date: string, today: string): DaySummary {
  const list = daySessions(sessions, date)
  const past = date < today
  const isToday = date === today
  const done = list.filter((s) => s.status === "completed").length
  const undone = list.some((s) => s.partial || s.status === "skipped" || s.status === "missed")
  let tone: DayTone = "neutral"
  if (list.length > 0 && (past || isToday)) {
    if (done === list.length) tone = "done"
    else if (undone) tone = "warn"
  }
  const rpe = list.reduce((m, s) => Math.max(m, s.rpe ?? 0), 0)
  return {
    count: list.length, done, tone, rpe: rpe || null, hasComment: list.some((s) => s.hasComment),
    minutes: list.reduce((a, s) => a + (s.durationMinutes ?? 0), 0), past, today: isToday,
  }
}

// ---------- Anillo ----------

/** Cómo se rellena un segmento: `done` lleno, `partial` medio, `pending` contorno, `missed`/`skipped` marcados. */
export type SegmentFill = "done" | "partial" | "pending" | "missed" | "skipped"
export type RingSegment = {
  sessionId: string
  discipline: CalDiscipline
  color: string
  fill: SegmentFill
  /** Ángulos en radianes, desde las 12 en punto en sentido horario (-π/2 es arriba). */
  start: number
  end: number
  /** Un solo segmento: círculo completo. */
  full: boolean
  /** Fracción rellena (done 1, partial .5, otros 0), para el trazo interior. */
  filled: number
}

export function segmentFill(s: Pick<ZoomSession, "status" | "partial">): SegmentFill {
  if (s.status === "completed") return "done"
  if (s.partial) return "partial"
  return s.status
}

/** Un segmento por sesión, repartidos en partes iguales, con un hueco que depende del grosor y del radio. */
export function ringSegments(sessions: readonly ZoomSession[], radius: number, strokeWidth: number): RingSegment[] {
  const n = sessions.length
  if (n === 0) return []
  const step = (2 * Math.PI) / n
  const gap = n > 1 ? strokeWidth / radius + 0.22 : 0
  return sessions.map((s, i) => {
    const fill = segmentFill(s)
    return {
      sessionId: s.id, discipline: s.discipline, color: DISCIPLINE_COLORS[s.discipline], fill,
      start: -Math.PI / 2 + i * step + gap / 2, end: -Math.PI / 2 + (i + 1) * step - gap / 2, full: n === 1,
      filled: fill === "done" ? 1 : fill === "partial" ? 0.5 : 0,
    }
  })
}

/** Comando `d` de un arco SVG de `a0` a `a1` (radianes). Para un círculo completo usa un `<circle>`. */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p = (a: number) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`
  return `M ${p(a0)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}`
}

// ---------- Cumplimiento y volumen ----------

export type RangeStats = {
  planned: number
  /** Exigibles: pasadas, o de hoy ya no pendientes. */
  due: number
  /** 0..100 redondeado; las sesiones a medias cuentan la mitad. Null si no hay exigibles. */
  pct: number | null
  plannedMinutes: number
  /** Minutos hechos: las hechas completas y la mitad de las a medias. */
  doneMinutes: number
  rpe: number | null
  comments: number
}

export function sessionStats(sessions: readonly ZoomSession[], today: string): RangeStats {
  let due = 0, score = 0, plannedMinutes = 0, doneMinutes = 0, rpeSum = 0, rpeN = 0, comments = 0
  for (const s of sessions) {
    const m = s.durationMinutes ?? 0
    plannedMinutes += m
    if (s.status === "completed") doneMinutes += m
    else if (s.partial) doneMinutes += m / 2
    if (s.date < today || (s.date === today && s.status !== "pending") || s.status === "completed") {
      due++
      score += s.status === "completed" ? 1 : s.partial ? 0.5 : 0
    }
    if (s.rpe) { rpeSum += s.rpe; rpeN++ }
    if (s.hasComment) comments++
  }
  return {
    planned: sessions.length, due, pct: due > 0 ? Math.round((score / due) * 100) : null, plannedMinutes, doneMinutes: Math.round(doneMinutes),
    rpe: rpeN > 0 ? Math.round((rpeSum / rpeN) * 10) / 10 : null, comments,
  }
}

/** Cumplimiento de una semana de la línea de tiempo: hechas / exigibles, 0..100; null si nada es exigible. */
export function weekCompliance(w: Pick<TimelineWeek, "completed" | "due">): number | null {
  return w.due > 0 ? Math.round((w.completed / w.due) * 100) : null
}

export type CompTone = "good" | "mid" | "low" | "none"
/** Tono del cumplimiento: ≥ 80 bueno, ≥ 50 medio, menos bajo; sin dato, ninguno. */
export const complianceTone = (pct: number | null): CompTone => (pct === null ? "none" : pct >= 80 ? "good" : pct >= 50 ? "mid" : "low")

/** Alturas (0..1) de las barras programado y hecho de cada semana contra el máximo programado del conjunto. */
export function timelineBars(weeks: readonly TimelineWeek[]): { weekStart: string; planned: number; done: number }[] {
  const max = Math.max(0, ...weeks.map((w) => w.plannedMinutes ?? w.planned))
  return weeks.map((w) => {
    const plan = w.plannedMinutes ?? w.planned
    const done = w.plannedMinutes !== null ? (w.doneMinutes ?? 0) : w.completed
    return { weekStart: w.weekStart, planned: max > 0 ? plan / max : 0, done: max > 0 ? done / max : 0 }
  })
}

// ---------- Temporadas → semanas ----------

const overlapDays = (aFrom: string, aTo: string, bFrom: string, bTo: string): number => {
  const from = aFrom > bFrom ? aFrom : bFrom
  const to = aTo < bTo ? aTo : bTo
  return from > to ? 0 : Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
}

export type WeekFlag = { priority: EventPriority; name: string; date: string }
export type WeekSeasonInfo = {
  seasonId: string | null
  seasonName: string | null
  /** Fase que cubre más días de la semana (en empate, la primera). */
  phase: PhaseKind | null
  mesocycle: { assignmentId: string; name: string } | null
  /** Competencias de la semana, por fecha. */
  flags: WeekFlag[]
}

/** Qué temporada, fase, mesociclo y competencias tocan una semana; sin temporada todo es null / vacío (semana "suelta"). */
export function weekSeasonInfo(weekStart: string, seasons: readonly ZoomSeason[]): WeekSeasonInfo {
  const weekEnd = addDays(weekStart, 6)
  const season = seasons.find((s) => s.status !== "archived" && overlapDays(weekStart, weekEnd, s.startDate, s.endDate) > 0)
  if (!season) return { seasonId: null, seasonName: null, phase: null, mesocycle: null, flags: [] }
  const best = <T extends { startDate: string; endDate: string }>(list: readonly T[]): T | null => {
    let top: T | null = null
    let topDays = 0
    for (const x of list) {
      const d = overlapDays(weekStart, weekEnd, x.startDate, x.endDate)
      if (d > topDays) { top = x; topDays = d }
    }
    return top
  }
  const meso = best(season.mesocycles)
  return {
    seasonId: season.id,
    seasonName: season.name,
    phase: best(season.phases)?.kind ?? meso?.phase ?? null,
    mesocycle: meso ? { assignmentId: meso.assignmentId, name: meso.name } : null,
    flags: season.events.filter((e) => e.eventDate >= weekStart && e.eventDate <= weekEnd).map((e) => ({ priority: e.priority, name: e.name, date: e.eventDate })).sort((a, b) => (a.date < b.date ? -1 : 1)),
  }
}

const PRIORITY_RANK: Record<EventPriority, number> = { A: 0, B: 1, C: 2 }
/** La competencia de mayor prioridad (A > B > C) entre las banderas de una semana. */
export const topFlag = (flags: readonly WeekFlag[]): WeekFlag | null => [...flags].sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])[0] ?? null

export type TimelineBand = {
  /** `m:<assignmentId>` de un mesociclo, `p:<fase>` de una fase sin mesociclo, `s:<id>` de una temporada sin ambos; null = semanas sueltas. */
  key: string | null
  label: string | null
  phase: PhaseKind | null
  assignmentId: string | null
  /** Índice de la primera semana en la lista y cuántas abarca. */
  startIndex: number
  span: number
  weeks: string[]
}

/** Agrupa semanas contiguas con el mismo mesociclo (o fase) en bandas; las semanas sin temporada forman bandas sueltas (`key: null`). */
export function timelineBands(weekStarts: readonly string[], seasons: readonly ZoomSeason[]): TimelineBand[] {
  const bands: TimelineBand[] = []
  weekStarts.forEach((w, i) => {
    const info = weekSeasonInfo(w, seasons)
    const key = info.mesocycle ? `m:${info.mesocycle.assignmentId}` : info.phase ? `p:${info.phase}` : info.seasonId ? `s:${info.seasonId}` : null
    const last = bands[bands.length - 1]
    if (last && last.key === key) {
      last.span++
      last.weeks.push(w)
      return
    }
    bands.push({
      key, label: info.mesocycle?.name ?? (info.phase ? PHASE_LABEL[info.phase] : info.seasonName), phase: info.phase,
      assignmentId: info.mesocycle?.assignmentId ?? null, startIndex: i, span: 1, weeks: [w],
    })
  })
  return bands
}

/** Semana inicial del mesociclo (banda con `assignmentId`) anterior/siguiente a la banda de `week`; null si no hay. */
export function siblingMeso(week: string, bands: readonly TimelineBand[], dir: -1 | 1): string | null {
  const meso = bands.filter((b) => b.assignmentId !== null)
  const cur = meso.findIndex((b) => b.weeks.includes(week))
  if (cur === -1) {
    // Fuera de un mesociclo: el más cercano en esa dirección
    const cand = dir === 1 ? meso.find((b) => b.weeks[0]! > week) : [...meso].reverse().find((b) => b.weeks[b.weeks.length - 1]! < week)
    return cand?.weeks[0] ?? null
  }
  return meso[cur + dir]?.weeks[0] ?? null
}

/** Semanas de una banda (nivel `meso`): las de la banda que contiene `week`, o null si es una semana suelta. */
export const bandOf = (week: string, bands: readonly TimelineBand[]): TimelineBand | null => bands.find((b) => b.weeks.includes(week)) ?? null

// ---------- Presentación ----------

export const SEGMENT_STATUS_TEXT: Record<SegmentFill, string> = { done: "Hecha", partial: "A medias", pending: "Pendiente", missed: "No hecha", skipped: "Saltada" }
/**
 * Qué significa cada estado para el coach. "Saltada" y "No hecha" cuentan igual en el cumplimiento, pero no son lo mismo:
 * saltada = el atleta la saltó o la abandonó desde la app (decisión registrada, `athlete_session` cancelada);
 * no hecha = pasó el día sin ningún registro (silencio: es la que hay que perseguir).
 */
export const SEGMENT_STATUS_HINT: Record<SegmentFill, string> = {
  done: "Terminada", partial: "Empezada sin terminar", pending: "Por hacer", skipped: "El atleta la saltó o abandonó en la app", missed: "Pasó el día sin registro",
}

/** Porcentaje entero para mostrar (la API manda un decimal: 85.7 → 86). */
export const roundPct = (pct: number | null | undefined): number | null => (pct == null ? null : Math.round(pct))

/** Texto accesible del día: "lunes 30 nov: 2 entrenamientos, 1 hecho". Sin entrenamientos: "sin entrenamientos". */
export function daySummaryText(sum: DaySummary): string {
  if (sum.count === 0) return "sin entrenamientos"
  return `${sum.count} ${sum.count === 1 ? "entrenamiento" : "entrenamientos"}, ${sum.done} ${sum.done === 1 ? "hecho" : "hechos"}`
}


// ---------- Ventana de la línea de tiempo (carga por bloques de semanas) ----------

/** Semanas por consulta de `athleteTimeline` (la API admite hasta 54). */
export const CHUNK_WEEKS = 26
const WEEK_MS = 7 * 86_400_000
const EPOCH_MONDAY = "1970-01-05"

/** Índice absoluto de una semana (lunes); consecutivo entre semanas. */
export const weekIndex = (week: string): number => Math.round((Date.parse(`${week}T00:00:00Z`) - Date.parse(`${EPOCH_MONDAY}T00:00:00Z`)) / WEEK_MS)
export const weekFromIndex = (i: number): string => addDays(EPOCH_MONDAY, i * 7)
/** Bloque (de `CHUNK_WEEKS` semanas, alineado a una rejilla fija) al que pertenece una semana. */
export const chunkOf = (week: string): number => Math.floor(weekIndex(week) / CHUNK_WEEKS)
export const chunkRange = (c: number): { from: string; to: string } => ({ from: weekFromIndex(c * CHUNK_WEEKS), to: addDays(weekFromIndex(c * CHUNK_WEEKS + CHUNK_WEEKS - 1), 6) })

export type ChunkWindow = { lo: number; hi: number }
export const MAX_CHUNKS = 8

/** Ventana de bloques cargados que incluye la semana: se conserva si ya la cubre, se amplía si queda cerca, se reinicia si salta lejos. */
export function windowFor(prev: ChunkWindow | null, week: string): ChunkWindow {
  const c = chunkOf(week)
  if (!prev) return { lo: c - 1, hi: c + 1 }
  if (c >= prev.lo && c <= prev.hi) return prev
  if (c < prev.lo - 2 || c > prev.hi + 2) return { lo: c - 1, hi: c + 1 }
  const next = { lo: Math.min(prev.lo, c - 1), hi: Math.max(prev.hi, c + 1) }
  return next.hi - next.lo + 1 > MAX_CHUNKS ? { lo: c - 1, hi: c + 1 } : next
}

/** Un bloque más hacia atrás (-1) o adelante (1); sin cambio si ya hay `MAX_CHUNKS`. */
export function extendWindow(w: ChunkWindow, dir: -1 | 1): ChunkWindow {
  if (w.hi - w.lo + 1 >= MAX_CHUNKS) return w
  return dir === -1 ? { lo: w.lo - 1, hi: w.hi } : { lo: w.lo, hi: w.hi + 1 }
}

export const windowChunks = (w: ChunkWindow): number[] => Array.from({ length: w.hi - w.lo + 1 }, (_, i) => w.lo + i)
export const windowWeeks = (w: ChunkWindow): string[] => weekRange(chunkRange(w.lo).from, chunkRange(w.hi).to)

/** Une las temporadas de varias consultas sin repetir (gana la primera). */
export function mergeSeasons(lists: readonly (readonly ZoomSeason[])[]): ZoomSeason[] {
  const seen = new Map<string, ZoomSeason>()
  for (const l of lists) for (const s of l) if (!seen.has(s.id)) seen.set(s.id, s)
  return [...seen.values()]
}

// ---------- Bloque del nivel meso ----------

export const LOOSE_BLOCK_WEEKS = 4
export const MAX_BLOCK_WEEKS = 12

export type MesoBlock = {
  key: string
  label: string
  phase: PhaseKind | null
  /** `true` si no es un mesociclo (semanas sueltas o solo fase): las semanas se rotulan por fecha. */
  loose: boolean
  weeks: string[]
}

/**
 * Semanas del nivel `meso` para una semana: el mesociclo que la contiene (máx. 12 semanas, centradas si es más largo) o,
 * fuera de un mesociclo, un bloque estable de 4 semanas (rotulado con la fase o "Sin temporada").
 */
export function mesoBlock(week: string, seasons: readonly ZoomSeason[]): MesoBlock {
  const info = weekSeasonInfo(week, seasons)
  const season = seasons.find((s) => s.id === info.seasonId)
  const meso = info.mesocycle ? season?.mesocycles.find((m) => m.assignmentId === info.mesocycle!.assignmentId) : undefined
  if (meso) {
    let weeks = weekRange(meso.startDate, meso.endDate)
    if (weeks.length > MAX_BLOCK_WEEKS) {
      const at = Math.max(0, Math.min(weeks.indexOf(week), weeks.length - 1))
      const start = Math.max(0, Math.min(at - Math.floor(MAX_BLOCK_WEEKS / 2), weeks.length - MAX_BLOCK_WEEKS))
      weeks = weeks.slice(start, start + MAX_BLOCK_WEEKS)
    }
    return { key: `m:${meso.assignmentId}`, label: meso.name, phase: info.phase ?? meso.phase, loose: false, weeks }
  }
  const idx = weekIndex(week)
  const start = idx - (((idx % LOOSE_BLOCK_WEEKS) + LOOSE_BLOCK_WEEKS) % LOOSE_BLOCK_WEEKS)
  const weeks = Array.from({ length: LOOSE_BLOCK_WEEKS }, (_, i) => weekFromIndex(start + i))
  return { key: `l:${start}`, label: info.phase ? PHASE_LABEL[info.phase] : "Sin temporada", phase: info.phase, loose: true, weeks }
}

export type BlockSegment = {
  /** Mesociclo + fase de la semana; cambia donde termina uno y empieza el siguiente. */
  key: string
  label: string
  phase: PhaseKind | null
  /** `true` en la primera semana de un tramo que no es el primero del bloque. */
  starts: boolean
}

/**
 * Tramos de un bloque de semanas (nivel `meso`): una entrada por semana con el mesociclo y la fase que le tocan. Si todo el
 * bloque cae en un solo tramo, ninguna semana lleva `starts` (no hay frontera que mostrar).
 */
export function blockSegments(weeks: readonly string[], seasons: readonly ZoomSeason[]): BlockSegment[] {
  let prev: string | null = null
  return weeks.map((w, i) => {
    const info = weekSeasonInfo(w, seasons)
    const key = `${info.mesocycle?.assignmentId ?? info.seasonId ?? "-"}|${info.phase ?? "-"}`
    const parts = [info.mesocycle?.name, info.phase ? PHASE_LABEL[info.phase] : null].filter((x, j, a): x is string => !!x && a.indexOf(x) === j)
    const label = parts.length > 0 ? parts.join(" · ") : info.seasonName ?? "Sin temporada"
    const starts = i > 0 && key !== prev
    prev = key
    return { key, label, phase: info.phase, starts }
  })
}

/** Como `stepState`, pero en `meso` salta al bloque vecino (mesociclo o bloque de 4 semanas), siempre disponible. */
export function stepStateIn(s: ZoomState, dir: -1 | 1, seasons: readonly ZoomSeason[]): ZoomState {
  if (s.level !== "meso") return stepState(s, dir)
  const b = mesoBlock(s.week, seasons)
  const edge = dir === 1 ? addWeeks(b.weeks[b.weeks.length - 1]!, 1) : addWeeks(b.weeks[0]!, -1)
  return { ...s, week: mesoBlock(edge, seasons).weeks[0]! }
}

export type Crumb = { level: ZoomLevel; label: string; current: boolean }
const DAY_SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const
/** "Jue 12" */
export const dayShort = (date: string): string => `${DAY_SHORT[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]} ${Number(date.slice(8, 10))}`
export const weekdayShort = (i: number): string => DAY_SHORT[i] ?? ""

/** Ruta del nivel: "Construcción › Semana 3 › Jue 12" (semanas sueltas: por fecha). */
export function crumbs(s: ZoomState, seasons: readonly ZoomSeason[]): Crumb[] {
  const b = mesoBlock(s.week, seasons)
  const out: Crumb[] = [{ level: "meso", label: b.label, current: s.level === "meso" }]
  if (s.level !== "meso") out.push({ level: "semana", label: b.loose ? weekLabel(s.week) : `Semana ${b.weeks.indexOf(s.week) + 1}`, current: s.level === "semana" })
  if (s.level === "dia" && s.day) out.push({ level: "dia", label: dayShort(s.day), current: true })
  return out
}

// ---------- Movimiento ----------

const LEVEL_RANK: Record<ZoomLevel, number> = { meso: 0, semana: 1, dia: 2 }
/** Dirección del deslizamiento: 1 si se acerca o avanza (entra por la derecha), -1 si se aleja o retrocede. */
export function slideDir(prev: ZoomState | null, next: ZoomState): 1 | -1 {
  if (!prev) return 1
  if (LEVEL_RANK[next.level] !== LEVEL_RANK[prev.level]) return LEVEL_RANK[next.level] > LEVEL_RANK[prev.level] ? 1 : -1
  const at = (x: ZoomState) => x.day ?? x.week
  return at(next) >= at(prev) ? 1 : -1
}

/** Atleta anterior/siguiente con vuelta al otro extremo; null si no hay a dónde ir. */
export function siblingAthlete(athletes: readonly CalAthlete[], id: string | null, dir: -1 | 1): string | null {
  if (athletes.length < 2) return null
  const i = athletes.findIndex((a) => a.athleteId === id)
  return athletes[(i === -1 ? (dir === 1 ? 0 : athletes.length - 1) : (i + dir + athletes.length) % athletes.length)]!.athleteId
}

/** Atleta efectivo: el de la URL si existe en el equipo; si no, el primero. */
export const effectiveAthlete = (athletes: readonly CalAthlete[], id: string | null): string | null =>
  athletes.find((a) => a.athleteId === id)?.athleteId ?? athletes[0]?.athleteId ?? null

export const initials = (name: string): string => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?"

// ---------- Anillos de semana y día ----------

/** Fracciones 0..1 del anillo doble de una semana: exterior = cumplimiento, interior = volumen hecho / planificado. */
export function ringFractions(w: { pct: number | null; plannedMinutes: number | null; doneMinutes: number | null; planned: number; completed: number }): { outer: number; inner: number } {
  const outer = w.pct === null ? 0 : Math.min(1, Math.max(0, w.pct / 100))
  const inner = w.plannedMinutes ? Math.min(1, (w.doneMinutes ?? 0) / w.plannedMinutes) : w.planned > 0 ? Math.min(1, w.completed / w.planned) : 0
  return { outer, inner }
}

/** Texto accesible de un día: "jueves 12 dic, hoy. 2 entrenamientos: 1 hecha, 1 pendiente. RPE 7. Con comentario". */
export function dayAriaLabel(date: string, sessions: readonly ZoomSession[], today: string): string {
  const list = daySessions(sessions, date)
  const parts: string[] = [dayTitle(date) + (date === today ? ", hoy" : "")]
  if (list.length === 0) return `${parts[0]}. Sin entrenamientos, agregar`
  const count: Partial<Record<SegmentFill, number>> = {}
  for (const x of list) { const f = segmentFill(x); count[f] = (count[f] ?? 0) + 1 }
  const detail = (Object.keys(count) as SegmentFill[]).map((f) => `${count[f]} ${SEGMENT_STATUS_TEXT[f].toLowerCase()}`).join(", ")
  parts.push(`${list.length} ${list.length === 1 ? "entrenamiento" : "entrenamientos"}: ${detail}`)
  const sum = daySummary(sessions, date, today)
  if (sum.rpe) parts.push(`RPE ${sum.rpe}`)
  if (sum.hasComment) parts.push("Con comentario")
  return parts.join(". ")
}

const KIND_RANK: Record<string, number> = { warmup: 0, main: 1, recovery: 2 }
export const KIND_LABEL: Record<string, string> = { warmup: "Calentamiento", main: "Principal", recovery: "Recuperación" }
/** Orden del día: calentamiento → principal → recuperación (sin tipo = principal), luego posición y hora. */
export function orderDaySessions<T extends Pick<ZoomSession, "kind" | "position" | "scheduledTime">>(list: readonly T[]): T[] {
  const rank = (s: T) => KIND_RANK[s.kind ?? "main"] ?? 1
  const time = (s: T) => s.scheduledTime ?? "99:99"
  return [...list].sort((a, b) => rank(a) - rank(b) || a.position - b.position || (time(a) < time(b) ? -1 : time(a) > time(b) ? 1 : 0))
}

/** Etiqueta accesible de una sesión del día (como `sessionLabel` del equipo, con "a medias"). */
export function zoomSessionLabel(s: ZoomSession, athleteName: string): string {
  return [DISCIPLINE_NAME[s.discipline], athleteName, dayTitle(s.date), s.scheduledTime ? `a las ${s.scheduledTime}` : "", SEGMENT_STATUS_TEXT[segmentFill(s)]].filter(Boolean).join(", ")
}

/** Sesión de la API → fila del calendario del equipo (para reutilizar cajón y diálogos). */
export const toCalSession = (s: ZoomSession, athleteId: string): CalSession => ({ ...s, athleteId })

// ---------- Cambios optimistas sobre `athleteRange` ----------

export type RangeData = { from: string; to: string; today: string; sessions: ZoomSession[] }

/** Mueve una sesión: fuera del rango desaparece; dentro, se agrega al final del día con el estado recalculado. */
export function rangeMove(data: RangeData, source: readonly ZoomSession[], id: string, date: string, time: string | null | undefined): RangeData {
  const rest = data.sessions.filter((s) => s.id !== id)
  if (date < data.from || date > data.to) return { ...data, sessions: rest }
  const moved = source.filter((s) => s.id === id).map((s): ZoomSession => ({
    ...s, date, scheduledTime: time === undefined ? s.scheduledTime : time,
    status: s.status === "pending" || s.status === "missed" ? (date < data.today ? "missed" : "pending") : s.status,
    position: Math.max(-1, ...rest.filter((x) => x.date === date).map((x) => x.position)) + 1,
  }))
  const t = (x: ZoomSession) => x.scheduledTime ?? "99:99"
  const sessions = [...rest, ...moved].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.position !== b.position ? a.position - b.position : t(a) < t(b) ? -1 : t(a) > t(b) ? 1 : 0))
  return { ...data, sessions }
}

export const rangeRemove = (data: RangeData, id: string): RangeData => ({ ...data, sessions: data.sessions.filter((s) => s.id !== id) })

export type { CalStatus }

/** 80 → "1 h 20 min"; 45 → "45 min"; 120 → "2 h"; 0 → "". */
export function formatMinutes(total: number): string {
  const m = Math.round(total)
  if (m <= 0) return ""
  const h = Math.floor(m / 60)
  const r = m % 60
  return h === 0 ? `${r} min` : r === 0 ? `${h} h` : `${h} h ${r} min`
}

const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"] as const
/** "30 nov" */
export const shortDate = (date: string): string => `${Number(date.slice(8, 10))} ${MONTHS_SHORT[Number(date.slice(5, 7)) - 1]}`
/** Rango de un conjunto de semanas: "30 nov – 3 ene" (del lunes de la primera al domingo de la última). */
export const blockRange = (weeks: readonly string[]): string => (weeks.length === 0 ? "" : `${shortDate(weeks[0]!)} – ${shortDate(addDays(weeks[weeks.length - 1]!, 6))}`)
