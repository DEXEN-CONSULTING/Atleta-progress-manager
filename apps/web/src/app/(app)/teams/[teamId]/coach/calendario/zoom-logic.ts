// Lógica pura del calendario "zoom" del coach (un atleta): estado en la URL, semanas, resumen del día, segmentos del
// anillo, cumplimiento, temporada → semanas y navegación entre vecinos. Sin React (probada con node:test).
// Datos: `sessions.athleteRange` (sesiones) y `sessions.athleteTimeline` (semanas + temporadas). Las temporadas son
// opcionales: la línea de tiempo es continua y no depende de ellas.

import { addDays, mondayOf } from "@/lib/week"
import { DISCIPLINE_COLORS } from "@/lib/endurance-format"
import { isDate, weekDays, type CalDiscipline, type CalSession, type CalStatus } from "./logic"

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

/** Texto accesible del día: "lunes 30 nov: 2 entrenamientos, 1 hecho". Sin entrenamientos: "sin entrenamientos". */
export function daySummaryText(sum: DaySummary): string {
  if (sum.count === 0) return "sin entrenamientos"
  return `${sum.count} ${sum.count === 1 ? "entrenamiento" : "entrenamientos"}, ${sum.done} ${sum.done === 1 ? "hecho" : "hechos"}`
}

export type { CalStatus }
