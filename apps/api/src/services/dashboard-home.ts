// Inicio del coach (T1.1, V14): funciones puras que arman la fila de cada atleta y los pendientes del día a partir de
// `AthleteWeek` (insights.athleteWeek) y del modelo de carga vigente. Sin base de datos; el router `dashboard` las alimenta.
import { eco, type EnduranceEstimate, type LoadModel } from "@atleta/endurance"
import type { AthleteWeek } from "./athlete-week"
import { addDays } from "./plan-calendar"

const ENDURANCE = ["swim", "bike", "run"] as const

/** RPE a partir del cual una sesión completada se marca como "esfuerzo muy alto". */
export const HIGH_RPE = 9
/** Días hacia atrás (incluido hoy) en que un comentario cuenta como "nuevo". */
export const NEW_COMMENT_DAYS = 2
/** Días hacia atrás (incluido hoy) en que una sesión no hecha o con RPE alto cuenta como atención. */
export const ATTENTION_DAYS = 3

export type HomeLoad = {
  /** `eco` con modelo vigente de método eco; `srpe` sin modelo o con método srpe (V12). */
  method: "eco" | "srpe"
  /** ECOs programados (null en sRPE: el sRPE necesita el RPE, que solo existe al completar). */
  planned: number | null
  /** ECOs hechos o sRPE total (null si no hay RPE en sRPE). */
  completed: number | null
  plannedMinutes: number
  completedMinutes: number
  /** true si algún dato salió de ritmos por defecto o de zonas fuera de la tabla. */
  estimated: boolean
}

/** Carga hecha contra programada de la semana. ECO por disciplina con `eco()` (lineal en minutos, así que sirve el agregado por zona). */
export function weekLoad(week: AthleteWeek, model: LoadModel | null): HomeLoad {
  const base = { plannedMinutes: week.totals.minutes.planned, completedMinutes: week.totals.minutes.completed }
  let planned = 0
  let completed = 0
  let estimated = week.totals.estimated
  let usable = model?.method === "eco"
  if (usable) {
    for (const d of week.disciplines) {
      if (!d.byZone || !ENDURANCE.includes(d.discipline as (typeof ENDURANCE)[number])) continue
      const mk = (pick: "plannedMinutes" | "completedMinutes"): EnduranceEstimate => ({
        discipline: d.discipline as "swim",
        durationSeconds: 0,
        distanceMeters: 0,
        estimated: d.estimated,
        byZone: Object.fromEntries(d.byZone!.map((z) => [z.zone, { seconds: z[pick] * 60, meters: 0 }])),
        unzoned: { seconds: 0, meters: 0 },
        restSeconds: 0,
        openSteps: 0,
      })
      const p = eco(mk("plannedMinutes"), model)
      const c = eco(mk("completedMinutes"), model)
      if (!p || !c) {
        usable = false
        break
      }
      planned += p.total
      completed += c.total
      if (p.estimated || c.estimated) estimated = true
    }
  }
  if (usable) return { method: "eco", planned: Math.round(planned), completed: Math.round(completed), ...base, estimated }
  return { method: "srpe", planned: null, completed: week.totals.srpe.total, ...base, estimated }
}

export type MesoWeek = { planId: string; planName: string; week: number; totalWeeks: number }

/** Semana del mesociclo (1 = la semana de `startDate`, lunes a domingo) o null si hoy cae fuera del plan. */
export function mesoWeek(a: { planId: string; planName: string; startDate: string; totalWeeks: number; today: string; mondayOf: (d: string) => string }): MesoWeek | null {
  const days = (Date.parse(`${a.mondayOf(a.today)}T00:00:00Z`) - Date.parse(`${a.mondayOf(a.startDate)}T00:00:00Z`)) / 86_400_000
  const week = Math.floor(days / 7) + 1
  if (week < 1 || week > a.totalWeeks) return null
  return { planId: a.planId, planName: a.planName, week, totalWeeks: a.totalWeeks }
}

export type PendingKind = "missed_session" | "high_rpe" | "new_comment" | "no_plan_next_week" | "no_zones"

export type HomePending = {
  kind: PendingKind
  athleteId: string
  athleteName: string
  /** Sesión que origina el pendiente (missed_session, high_rpe, new_comment). */
  sessionId?: string
  sessionName?: string | null
  date?: string
  rpe?: number | null
  comment?: string
}

/** Pendientes de un atleta (V14). `nextWeekSessions` y `hasZones` vienen de consultas del lote. */
export function athletePendings(a: {
  athleteId: string
  name: string
  week: AthleteWeek
  nextWeekSessions: number
  hasZones: boolean
}): HomePending[] {
  const { week, athleteId, name } = a
  const who = { athleteId, athleteName: name }
  const out: HomePending[] = []
  const recent = addDays(week.today, -(ATTENTION_DAYS - 1))
  for (const s of week.sessions) {
    if (s.status === "missed" && s.date >= recent) out.push({ kind: "missed_session", ...who, sessionId: s.id, sessionName: s.name, date: s.date })
  }
  for (const s of week.sessions) {
    if (s.status === "completed" && s.date >= recent && s.rpe !== null && s.rpe >= HIGH_RPE) out.push({ kind: "high_rpe", ...who, sessionId: s.id, sessionName: s.name, date: s.date, rpe: s.rpe })
  }
  const since = addDays(week.today, -(NEW_COMMENT_DAYS - 1))
  for (const c of week.comments) {
    if (c.date >= since && c.date <= week.today) out.push({ kind: "new_comment", ...who, sessionId: c.sessionId, sessionName: c.name, date: c.date, rpe: c.rpe, comment: c.comment })
  }
  if (a.nextWeekSessions === 0) out.push({ kind: "no_plan_next_week", ...who })
  const endurancePlanned = week.disciplines.some((d) => d.discipline !== "strength" && d.sessions.planned > 0)
  if (!a.hasZones && endurancePlanned) out.push({ kind: "no_zones", ...who })
  return out
}

/** Pendientes de configuración (no son atención). */
export const isSetupPending = (k: PendingKind): boolean => k === "no_plan_next_week" || k === "no_zones"

/** Cumplimiento de la semana anterior del equipo, para deltas. */
export type HomePreviousWeek = { completed: number; due: number; compliance: number | null }

/** Conteo de `athlete_session` por estado de la semana anterior → hechas / exigibles (hechas + saltadas + sin terminar). */
export function previousWeekSummary(rows: { status: string; n: number }[]): HomePreviousWeek {
  const by = new Map(rows.map((r) => [r.status, r.n]))
  const completed = by.get("completed") ?? 0
  const due = completed + (by.get("cancelled") ?? 0) + (by.get("scheduled") ?? 0) + (by.get("active") ?? 0)
  return { completed, due, compliance: due > 0 ? Math.round((completed / due) * 100) : null }
}
