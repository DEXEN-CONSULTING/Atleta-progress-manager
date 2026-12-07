// Lógica pura del Constructor de plantillas (T3.3, V19–V24). Sin React: probada con node:test.
// Semana/día/sesión salen de `plans.get`; la carga es informativa (V21): ECOs si hay modelo vigente, si no minutos.

import { eco, type EnduranceEstimate, type LoadModel } from "@atleta/endurance"

export type Discipline = "strength" | "swim" | "bike" | "run"

export type PlanWorkout = {
  workoutId: string
  position: number
  routineId: string | null
  routineName: string | null
  notes: string | null
  discipline: Discipline | null
  estimate: EnduranceEstimate | null
}
export type PlanDay = { weekday: number; workouts: PlanWorkout[] }
export type PlanWeek = { week: number; name: string | null; focus: string | null; notes: string | null; days: PlanDay[] }

export const MAX_WEEKS = 16
export const WEEKDAYS = [
  { n: 1, short: "L", long: "Lunes" },
  { n: 2, short: "M", long: "Martes" },
  { n: 3, short: "X", long: "Miércoles" },
  { n: 4, short: "J", long: "Jueves" },
  { n: 5, short: "V", long: "Viernes" },
  { n: 6, short: "S", long: "Sábado" },
  { n: 7, short: "D", long: "Domingo" },
] as const
export const weekdayLong = (n: number) => WEEKDAYS.find((d) => d.n === n)?.long ?? `Día ${n}`
export const weekdayShort = (n: number) => WEEKDAYS.find((d) => d.n === n)?.short ?? "?"

export const DISCIPLINE_NAMES: Record<Discipline, string> = { strength: "Fuerza", swim: "Natación", bike: "Ciclismo", run: "Carrera" }
export const DISCIPLINE_ORDER: Discipline[] = ["swim", "bike", "run", "strength"]

// ---------- Carga informativa ----------

export type Load =
  | { kind: "eco"; value: number; estimated: boolean }
  | { kind: "minutes"; value: number; estimated: boolean }
  | { kind: "none" }

/** ECO solo con modelo vigente de método `eco`; sin él, minutos estimados. Fuerza no tiene estimación: sin carga (no se inventa). */
export function sessionLoad(w: PlanWorkout, model: LoadModel | null | undefined): Load {
  const est = w.estimate
  if (!est) return { kind: "none" }
  const e = eco(est, model)
  if (e) return { kind: "eco", value: e.total, estimated: e.estimated }
  return { kind: "minutes", value: est.durationSeconds / 60, estimated: est.estimated }
}

export type LoadUnit = "eco" | "min"
export const loadUnit = (model: LoadModel | null | undefined): LoadUnit => (model && model.method === "eco" && model.zoneScores.length > 0 ? "eco" : "min")
export const unitLabel = (u: LoadUnit) => (u === "eco" ? "ECO" : "min")

/** Valor numérico de una carga en la unidad dada (0 si no hay). */
export const loadValue = (l: Load) => (l.kind === "none" ? 0 : l.value)

export function formatLoad(value: number, unit: LoadUnit): string {
  return `${Math.round(value).toLocaleString("es-MX")} ${unitLabel(unit)}`
}

export function formatMinutes(minutes: number): string {
  const m = Math.round(minutes)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r === 0 ? `${h} h` : `${h} h ${r} min`
}

/** Formato compacto para totales: "45 min", "1 h", "7 h 45". */
export function formatHM(minutes: number): string {
  const m = Math.round(minutes)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r === 0 ? `${h} h` : `${h} h ${String(r).padStart(2, "0")}`
}

export const allWorkouts = (week: PlanWeek): (PlanWorkout & { weekday: number })[] =>
  week.days.flatMap((d) => d.workouts.map((w) => ({ ...w, weekday: d.weekday })))

export const workoutsOfDay = (week: PlanWeek | undefined, weekday: number): PlanWorkout[] =>
  [...(week?.days.find((d) => d.weekday === weekday)?.workouts ?? [])].sort((a, b) => a.position - b.position)

export function findWorkout(schedule: PlanWeek[], workoutId: string): { week: number; weekday: number; workout: PlanWorkout } | null {
  for (const w of schedule) for (const d of w.days) for (const s of d.workouts) if (s.workoutId === workoutId) return { week: w.week, weekday: d.weekday, workout: s }
  return null
}

/** Cuántas veces aparece la misma rutina en el plan (editarla cambia todas). */
export function routineUses(schedule: PlanWeek[], routineId: string): number {
  return schedule.reduce((n, w) => n + allWorkouts(w).filter((s) => s.routineId === routineId).length, 0)
}

// ---------- Curva diaria y resumen semanal ----------

export type DayPoint = { index: number; week: number; weekday: number; value: number; minutes: number; sessions: number }

/** Un punto por día de todo el plan (semanas × 7), en orden. */
export function dayPoints(schedule: PlanWeek[], weeks: number, model: LoadModel | null | undefined): DayPoint[] {
  const unit = loadUnit(model)
  const out: DayPoint[] = []
  for (let wk = 1; wk <= weeks; wk++) {
    const week = schedule.find((s) => s.week === wk)
    for (const d of WEEKDAYS) {
      const list = workoutsOfDay(week, d.n)
      let value = 0
      let minutes = 0
      for (const s of list) {
        const l = sessionLoad(s, model)
        if (l.kind === "none") continue
        value += unit === "eco" ? (l.kind === "eco" ? l.value : 0) : s.estimate ? s.estimate.durationSeconds / 60 : 0
        minutes += s.estimate ? s.estimate.durationSeconds / 60 : 0
      }
      out.push({ index: out.length, week: wk, weekday: d.n, value, minutes, sessions: list.length })
    }
  }
  return out
}

/** Media móvil (ventana hacia atrás; al inicio usa los días disponibles). */
export function movingAverage(values: number[], window = 7): number[] {
  return values.map((_, i) => {
    const from = Math.max(0, i - window + 1)
    const slice = values.slice(from, i + 1)
    return slice.reduce((a, b) => a + b, 0) / slice.length
  })
}

export type WeekStats = {
  week: number
  sessions: number
  minutes: number
  value: number
  byDiscipline: { discipline: Discipline; sessions: number; minutes: number }[]
  /** Minutos por zona de la semana (solo trabajo con zona). */
  zoneMinutes: { zone: number; minutes: number }[]
  /** Sesiones sin estimación (fuerza o sin pasos): cuentan como sesión pero no suman carga. */
  withoutLoad: number
}

export function weekStats(week: PlanWeek | undefined, weekNumber: number, model: LoadModel | null | undefined): WeekStats {
  const unit = loadUnit(model)
  const disc = new Map<Discipline, { sessions: number; minutes: number }>()
  const zones = new Map<number, number>()
  let sessions = 0
  let minutes = 0
  let value = 0
  let withoutLoad = 0
  for (const s of week ? allWorkouts(week) : []) {
    sessions++
    const d: Discipline = s.discipline ?? "strength"
    const acc = disc.get(d) ?? { sessions: 0, minutes: 0 }
    acc.sessions++
    const l = sessionLoad(s, model)
    if (l.kind === "none" || !s.estimate) {
      withoutLoad++
    } else {
      const m = s.estimate.durationSeconds / 60
      acc.minutes += m
      minutes += m
      value += unit === "eco" ? (l.kind === "eco" ? l.value : 0) : m
      for (const [z, v] of Object.entries(s.estimate.byZone)) zones.set(Number(z), (zones.get(Number(z)) ?? 0) + v.seconds / 60)
    }
    disc.set(d, acc)
  }
  return {
    week: weekNumber,
    sessions,
    minutes,
    value,
    byDiscipline: DISCIPLINE_ORDER.filter((d) => disc.has(d)).map((d) => ({ discipline: d, ...disc.get(d)! })),
    zoneMinutes: [...zones.entries()].sort(([a], [b]) => a - b).map(([zone, m]) => ({ zone, minutes: m })),
    withoutLoad,
  }
}

export type ChartGeometry = {
  bars: { x: number; y: number; w: number; h: number; index: number }[]
  avgPath: string
  max: number
  /** Ancho (en unidades del viewBox) de cada semana, para el área de clic. */
  weekWidth: number
}

/** Geometría del SVG de la curva diaria: barras por día y línea de la media de 7 días. */
export function chartGeometry(points: DayPoint[], width: number, height: number, pad = 4, barRatio = 0.7): ChartGeometry {
  const n = points.length
  const values = points.map((p) => p.value)
  const avg = movingAverage(values, 7)
  const max = Math.max(1, ...values, ...avg)
  const slot = n > 0 ? width / n : width
  const barW = Math.max(1, slot * barRatio)
  const y = (v: number) => height - pad - (v / max) * (height - pad * 2)
  const bars = points.map((p, i) => {
    const top = y(p.value)
    return { x: i * slot + (slot - barW) / 2, y: p.value > 0 ? top : height - pad, w: barW, h: p.value > 0 ? height - pad - top : 0, index: i }
  })
  const avgPath = avg.map((v, i) => `${i === 0 ? "M" : "L"}${(i * slot + slot / 2).toFixed(1)} ${y(v).toFixed(1)}`).join(" ")
  return { bars, avgPath, max, weekWidth: slot * 7 }
}

// ---------- Edición del plan (entradas de plans.update) ----------

export type WorkoutInput = { week: number; weekday: number; routineId: string; notes?: string }

export function addWorkoutInput(week: number, weekday: number, routineId: string): { addWorkouts: WorkoutInput[] } {
  return { addWorkouts: [{ week, weekday, routineId }] }
}

/** Mover = quitar el hueco y agregarlo en el destino (el contrato de plans no tiene "mover"). Null si no se puede (rutina borrada) o no cambia. */
export function moveWorkoutInput(
  found: { week: number; weekday: number; workout: PlanWorkout },
  to: { week: number; weekday: number },
): { removeWorkoutIds: string[]; addWorkouts: WorkoutInput[] } | null {
  if (!found.workout.routineId) return null
  if (found.week === to.week && found.weekday === to.weekday) return null
  const notes = found.workout.notes?.trim()
  return {
    removeWorkoutIds: [found.workout.workoutId],
    addWorkouts: [{ week: to.week, weekday: to.weekday, routineId: found.workout.routineId, ...(notes ? { notes: notes.slice(0, 300) } : {}) }],
  }
}

export const removeWorkoutInput = (workoutId: string) => ({ removeWorkoutIds: [workoutId] })

export const weekFocusInput = (week: number, focus: string) => ({ weekMeta: [{ week, focus: focus.trim() === "" ? null : focus.trim().slice(0, 120) }] })

export const canAddWeek = (weeks: number) => weeks < MAX_WEEKS

/** Código y mensaje legible de un error de tRPC (o de cualquier otro). */
export function describeError(e: unknown): { code: string; message: string } {
  const data = (e as { data?: { code?: string } } | null)?.data
  const code = data?.code ?? "UNKNOWN"
  if (code === "CONFLICT") return { code, message: "El plan cambió desde que lo abriste (otra pestaña o el conector). Recarga para ver la versión actual." }
  if (code === "NOT_FOUND") return { code, message: "Este plan no existe o no tienes acceso." }
  if (code === "FORBIDDEN") return { code, message: "Solo los coaches del equipo pueden editar plantillas." }
  const msg = e instanceof Error ? e.message : ""
  return { code, message: msg || "No se pudo completar la acción. Intenta de nuevo." }
}

export const isEmptyPlan = (schedule: PlanWeek[]) => schedule.every((w) => w.days.every((d) => d.workouts.length === 0))

// ---------- Semanas: insertar, duplicar, mover, vaciar, eliminar (reglas-ui §9.10) ----------
// Reordenar semanas = una sola llamada a plans.update con `replaceWorkouts` (huecos desplazados), `weeks` y
// `weekMeta` también desplazado. Sin rutina (borrada o de resistencia sin acceso) un hueco no se puede
// reescribir: esas funciones devuelven null y la UI avisa en vez de perder el hueco.

export type WeekMetaInput = { week: number; name: string | null; focus: string | null; notes: string | null }
export type RewriteInput = { weeks: number; replaceWorkouts: WorkoutInput[]; weekMeta: WeekMetaInput[] }

export const sessionCount = (week: PlanWeek | undefined) => (week ? allWorkouts(week).length : 0)
export const weekOf = (schedule: PlanWeek[], n: number) => schedule.find((w) => w.week === n)

/** Huecos de una semana como entradas de plans (en orden de día y posición); null si alguno no tiene rutina. */
function slotsAs(week: PlanWeek | undefined, as: number): WorkoutInput[] | null {
  const out: WorkoutInput[] = []
  for (const d of [...(week?.days ?? [])].sort((a, b) => a.weekday - b.weekday)) {
    for (const w of [...d.workouts].sort((a, b) => a.position - b.position)) {
      if (!w.routineId) return null
      const notes = w.notes?.trim()
      out.push({ week: as, weekday: d.weekday, routineId: w.routineId, ...(notes ? { notes: notes.slice(0, 300) } : {}) })
    }
  }
  return out
}

const metaOf = (week: PlanWeek | undefined, as: number): WeekMetaInput => ({ week: as, name: week?.name ?? null, focus: week?.focus ?? null, notes: week?.notes ?? null })

/** Reescribe el plan con `weeks` semanas; `source(k)` da la semana (vieja o externa) que ocupa la posición k. */
function rewrite(weeks: number, source: (k: number) => PlanWeek | undefined): RewriteInput | null {
  const replaceWorkouts: WorkoutInput[] = []
  const weekMeta: WeekMetaInput[] = []
  for (let k = 1; k <= weeks; k++) {
    const src = source(k)
    const slots = slotsAs(src, k)
    if (!slots) return null
    replaceWorkouts.push(...slots)
    weekMeta.push(metaOf(src, k))
  }
  return { weeks, replaceWorkouts, weekMeta }
}

/** Eliminar la semana n: las siguientes bajan una posición. Null si es la única o hay huecos sin rutina. */
export function deleteWeekInput(schedule: PlanWeek[], weeks: number, n: number): RewriteInput | null {
  if (weeks <= 1 || n < 1 || n > weeks) return null
  return rewrite(weeks - 1, (k) => weekOf(schedule, k < n ? k : k + 1))
}

/**
 * Insertar una semana en la posición `at` (1..weeks+1) con el contenido de `source` (copia de otra semana o una
 * plantilla de semana) o vacía. Al final no reescribe nada: `weeks` + `addWorkouts`.
 */
export function insertWeekInput(schedule: PlanWeek[], weeks: number, at: number, source: PlanWeek | null):
  | { weeks: number; addWorkouts?: WorkoutInput[]; weekMeta?: WeekMetaInput[] }
  | RewriteInput
  | null {
  if (!canAddWeek(weeks) || at < 1 || at > weeks + 1) return null
  if (at === weeks + 1) {
    if (!source) return { weeks: weeks + 1 }
    const slots = slotsAs(source, at)
    if (!slots) return null
    return { weeks: weeks + 1, ...(slots.length > 0 ? { addWorkouts: slots } : {}), weekMeta: [{ ...metaOf(source, at), name: null }] }
  }
  return rewrite(weeks + 1, (k) => (k < at ? weekOf(schedule, k) : k === at ? (source ? { ...source, name: null } : undefined) : weekOf(schedule, k - 1)))
}

/** Intercambiar la semana `from` con `to` (mover a la izquierda/derecha). */
export function swapWeeksInput(schedule: PlanWeek[], weeks: number, from: number, to: number): RewriteInput | null {
  if (from === to || from < 1 || to < 1 || from > weeks || to > weeks) return null
  return rewrite(weeks, (k) => weekOf(schedule, k === from ? to : k === to ? from : k))
}

/** Poner los huecos de `source` (p. ej. una plantilla de semana) en la semana `target`, que está vacía. */
export function fillWeekInput(target: number, current: PlanWeek | undefined, source: PlanWeek): { addWorkouts: WorkoutInput[]; weekMeta?: WeekMetaInput[] } | null {
  const slots = slotsAs(source, target)
  if (!slots || slots.length === 0) return null
  const focus = current?.focus ?? source.focus
  return { addWorkouts: slots, ...(focus && !current?.focus ? { weekMeta: [{ ...metaOf(current, target), focus }] } : {}) }
}

/** Vaciar una semana: quita todos sus huecos (la semana y su enfoque se conservan). */
export const clearWeekInput = (week: PlanWeek | undefined) => ({ removeWorkoutIds: week ? allWorkouts(week).map((w) => w.workoutId) : [] })

/** Deshacer: vuelve al estado anterior (schedule + weeks + weekMeta). Null si hay huecos sin rutina. */
export const restoreInput = (snapshot: { schedule: PlanWeek[]; weeks: number }) => rewrite(snapshot.weeks, (k) => weekOf(snapshot.schedule, k))

/** Entrada de plans.create para "Guardar como plantilla de semana". */
export function weekTemplateInput(teamId: string, name: string, week: PlanWeek): {
  teamId: string; name: string; weeks: 1; kind: "week"; weekMeta: WeekMetaInput[]; workouts: WorkoutInput[]
} | null {
  const slots = slotsAs(week, 1)
  if (!slots) return null
  return { teamId, name: name.trim().slice(0, 120), weeks: 1, kind: "week", weekMeta: [{ ...metaOf(week, 1), name: null }], workouts: slots }
}

// ---------- Fases (etiqueta y menú del encabezado) ----------

export type Phase = "transition" | "base" | "build" | "specific" | "competition"
export const PHASES: { key: Phase; label: string; color: string }[] = [
  { key: "transition", label: "Transición", color: "var(--cu-phase-1)" },
  { key: "base", label: "Base", color: "var(--cu-phase-2)" },
  { key: "build", label: "Construcción", color: "var(--cu-phase-3)" },
  { key: "specific", label: "Específica", color: "var(--cu-phase-4)" },
  { key: "competition", label: "Competición", color: "var(--cu-phase-5)" },
]
export const phaseOf = (p: string | null | undefined) => PHASES.find((x) => x.key === p) ?? null

/** "el miércoles" para los textos de confirmación. */
export const dayPhrase = (weekday: number) => `${weekdayLong(weekday).toLowerCase()}`

/** "1 semana" / "4 semanas". */
export const weeksLabel = (n: number) => `${n} ${n === 1 ? "semana" : "semanas"}`
