// Estimación de carga de un plan (P4c, D49): por semana y disciplina, sesiones, minutos, metros y volumen por zona.
// Función pura (sin base de datos): recibe los huecos con su rutina ya resuelta y un resolvedor de zonas por
// (disciplina, fecha). La fecha de cada hueco es la de `workoutDate(startDate, semana, día)`, así que un cambio de zonas
// a mitad del plan se refleja en las sesiones posteriores. Fuerza solo cuenta sesiones.
import type { Discipline, EnduranceContent } from "@atleta/db/schema"
import { estimate, type AthleteZones, type EnduranceEstimate } from "@atleta/endurance"
import { addDays, mondayOf, workoutDate } from "./plan-calendar"

const DISCIPLINE_ORDER = ["swim", "bike", "run", "strength"] as const satisfies readonly Discipline[]

/** Un hueco del plan con su rutina; `routine: null` si ya no existe. `endurance` es null en fuerza. */
export type PlanEstimateWorkout = {
  week: number
  weekday: number
  routine: { discipline: Discipline; endurance: EnduranceContent | null } | null
}

/** Zonas del atleta vigentes en `date`, o null (sin atleta o sin zonas: ritmos por defecto, `estimated`). */
export type PlanZonesFor = (discipline: "swim" | "bike" | "run", date: string) => AthleteZones | null

export type PlanZoneLoad = { zone: number; minutes: number; meters: number }

export type PlanDisciplineLoad = {
  discipline: Discipline
  sessions: number
  /** Resistencia: duración estimada (trabajo + descansos). Fuerza: ausente. */
  minutes?: number
  meters?: number
  byZone?: PlanZoneLoad[]
  /** Trabajo sin zona. */
  unzoned?: { minutes: number; meters: number }
  /** true si alguna sesión usó un ritmo por defecto. */
  estimated?: boolean
}

export type PlanWeekEstimate = {
  week: number
  /** Lunes y domingo de la semana. */
  from: string
  to: string
  sessions: number
  /** Minutos de resistencia por día: 7 valores, de lunes (índice 0) a domingo. Fuerza cuenta 0. */
  days: number[]
  disciplines: PlanDisciplineLoad[]
}

export type PlanEstimate = {
  startDate: string
  weeks: PlanWeekEstimate[]
  totals: { sessions: number; disciplines: PlanDisciplineLoad[] }
  /** Huecos sin rutina (borrada): no se estiman. */
  withoutRoutine: number
  estimated: boolean
}

const round1 = (n: number) => Math.round(n * 10) / 10

type Acc = { sessions: number; seconds: number; meters: number; estimated: boolean; zones: Map<number, { s: number; m: number }>; unzoned: { s: number; m: number } }
const newAcc = (): Acc => ({ sessions: 0, seconds: 0, meters: 0, estimated: false, zones: new Map(), unzoned: { s: 0, m: 0 } })

function toLoad(discipline: Discipline, a: Acc): PlanDisciplineLoad {
  if (discipline === "strength") return { discipline, sessions: a.sessions }
  return {
    discipline,
    sessions: a.sessions,
    minutes: round1(a.seconds / 60),
    meters: Math.round(a.meters),
    byZone: [...a.zones.entries()].sort(([x], [y]) => x - y).map(([zone, v]) => ({ zone, minutes: round1(v.s / 60), meters: Math.round(v.m) })),
    unzoned: { minutes: round1(a.unzoned.s / 60), meters: Math.round(a.unzoned.m) },
    estimated: a.estimated,
  }
}

function addTo(a: Acc, e: EnduranceEstimate) {
  a.sessions++
  a.seconds += e.durationSeconds
  a.meters += e.distanceMeters
  a.estimated ||= e.estimated
  for (const [zone, v] of Object.entries(e.byZone)) {
    const z = a.zones.get(Number(zone)) ?? { s: 0, m: 0 }
    z.s += v.seconds
    z.m += v.meters
    a.zones.set(Number(zone), z)
  }
  a.unzoned.s += e.unzoned.seconds
  a.unzoned.m += e.unzoned.meters
}

function loads(map: Map<Discipline, Acc>): PlanDisciplineLoad[] {
  return DISCIPLINE_ORDER.filter((d) => map.has(d)).map((d) => toLoad(d, map.get(d)!))
}

/**
 * Carga del plan aplicado desde `startDate` (la semana 1 es la lunes–domingo que la contiene, como `schedule_plan`).
 * No omite huecos anteriores a `startDate` ni a hoy: es una proyección del plan, no un calendario de asignación.
 */
export function estimatePlanLoad(input: { weeks: number; startDate: string; workouts: PlanEstimateWorkout[]; zonesFor: PlanZonesFor }): PlanEstimate {
  const { weeks, startDate, zonesFor } = input
  const first = mondayOf(startDate)
  const perWeek = Array.from({ length: weeks }, () => new Map<Discipline, Acc>())
  const total = new Map<Discipline, Acc>()
  const weekSessions = Array.from({ length: weeks }, () => 0)
  const weekDaySeconds = Array.from({ length: weeks }, () => Array.from({ length: 7 }, () => 0))
  let withoutRoutine = 0

  for (const w of input.workouts) {
    if (!w.routine) {
      withoutRoutine++
      continue
    }
    const { discipline, endurance } = w.routine
    const date = workoutDate(startDate, w.week, w.weekday)
    const e = discipline !== "strength" && endurance ? estimate(endurance, zonesFor(discipline, date) ?? undefined) : null
    for (const map of [perWeek[w.week - 1]!, total]) {
      const acc = map.get(discipline) ?? newAcc()
      if (e) addTo(acc, e)
      else acc.sessions++
      map.set(discipline, acc)
    }
    weekSessions[w.week - 1]!++
    if (e && w.weekday >= 1 && w.weekday <= 7) weekDaySeconds[w.week - 1]![w.weekday - 1]! += e.durationSeconds
  }

  return {
    startDate,
    weeks: perWeek.map((map, i) => ({
      week: i + 1,
      from: addDays(first, i * 7),
      to: addDays(first, i * 7 + 6),
      sessions: weekSessions[i]!,
      days: weekDaySeconds[i]!.map((sec) => round1(sec / 60)),
      disciplines: loads(map),
    })),
    totals: { sessions: weekSessions.reduce((a, b) => a + b, 0), disciplines: loads(total) },
    withoutRoutine,
    estimated: [...total.values()].some((a) => a.estimated),
  }
}
