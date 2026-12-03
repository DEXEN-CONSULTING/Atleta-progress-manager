// Lógica pura del Expediente · Plan (T1.4). Sin React.
// Semanas del mesociclo con carga programada vs hecha; ECO solo con modelo vigente, si no minutos (V12).
import { eco, type EnduranceEstimate, type LoadModel } from "@atleta/endurance"
import { type AthleteWeek, type WeekSession, addDays } from "../atleta-logic"

export type PlanWeekRef = { n: number; from: string; to: string; state: "past" | "current" | "future" }

/** Semanas 1..total del mesociclo con su rango L–D, a partir de la semana en curso (`currentFrom` = lunes de la semana `current`). */
export function planWeeks(currentFrom: string, current: number, total: number): PlanWeekRef[] {
  const out: PlanWeekRef[] = []
  for (let n = 1; n <= total; n++) {
    const from = addDays(currentFrom, (n - current) * 7)
    out.push({ n, from, to: addDays(from, 6), state: n < current ? "past" : n === current ? "current" : "future" })
  }
  return out
}

export type WeekLoad = {
  method: "eco" | "minutes"
  planned: number
  done: number
  plannedMinutes: number
  doneMinutes: number
  estimated: boolean
}

const ENDURANCE = ["swim", "bike", "run"] as const

/** ECO por disciplina (lineal en minutos); si el modelo no aplica cae a minutos, sin inventar puntajes. */
export function weekLoadOf(week: AthleteWeek, model: LoadModel | null): WeekLoad {
  const plannedMinutes = Math.round(week.totals.minutes.planned)
  const doneMinutes = Math.round(week.totals.minutes.completed)
  const fallback: WeekLoad = { method: "minutes", planned: plannedMinutes, done: doneMinutes, plannedMinutes, doneMinutes, estimated: false }
  if (!model || model.method !== "eco") return fallback
  let planned = 0
  let done = 0
  let estimated = week.totals.estimated
  for (const d of week.disciplines) {
    if (!d.byZone || !(ENDURANCE as readonly string[]).includes(d.discipline)) continue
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
    if (!p || !c) return fallback
    planned += p.total
    done += c.total
    if (p.estimated || c.estimated) estimated = true
  }
  return { method: "eco", planned: Math.round(planned), done: Math.round(done), plannedMinutes, doneMinutes, estimated }
}

/** Todas las semanas deben usar la misma unidad: si alguna cae a minutos, todas se muestran en minutos. */
export function unifyUnit(loads: (WeekLoad | null)[]): "eco" | "minutes" {
  const known = loads.filter((l): l is WeekLoad => l !== null)
  return known.length > 0 && known.every((l) => l.method === "eco") ? "eco" : "minutes"
}

export type StripBar = { n: number; state: PlanWeekRef["state"]; planned: number; done: number; plannedPct: number; donePct: number; ready: boolean }

/** Barras de la tira: alturas en % relativas a la mayor carga (programada o hecha) de todo el plan. */
export function stripBars(refs: PlanWeekRef[], loads: (WeekLoad | null)[], unit: "eco" | "minutes"): StripBar[] {
  const val = (l: WeekLoad | null, k: "planned" | "done") => (l ? (unit === "eco" ? l[k] : k === "planned" ? l.plannedMinutes : l.doneMinutes) : 0)
  const max = Math.max(0, ...refs.map((_, i) => Math.max(val(loads[i] ?? null, "planned"), val(loads[i] ?? null, "done"))))
  return refs.map((r, i) => {
    const l = loads[i] ?? null
    const planned = val(l, "planned")
    const done = val(l, "done")
    return {
      n: r.n, state: r.state, planned, done, ready: l !== null,
      plannedPct: max > 0 ? Math.round((planned / max) * 100) : 0,
      donePct: max > 0 ? Math.round((done / max) * 100) : 0,
    }
  })
}

export function unitLabel(unit: "eco" | "minutes"): string {
  return unit === "eco" ? "ECOs" : "min"
}

/** "420 de 600 ECOs" / "95 de 180 min". */
export function loadText(b: Pick<StripBar, "planned" | "done">, unit: "eco" | "minutes"): string {
  const n = (v: number) => Math.round(v).toLocaleString("es-MX")
  return `${n(b.done)} de ${n(b.planned)} ${unitLabel(unit)}`
}

export type PlanScheduleWeek = { week: number; name: string | null; focus: string | null }

/** Fase/enfoque de la semana (foco o nombre de la semana del plan); null si no hay. */
export function phaseOf(schedule: PlanScheduleWeek[], n: number): string | null {
  const w = schedule.find((s) => s.week === n)
  return (w?.focus?.trim() || w?.name?.trim() || null) ?? null
}

export function headline(planName: string, week: number, total: number): string {
  return `Semana ${week} de ${total} · ${planName}`
}

/** Sesiones de la semana en curso: sin canceladas, por fecha. */
export function weekSessionList(sessions: WeekSession[]): WeekSession[] {
  return sessions.filter((s) => s.status !== "cancelled").sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

/** Enlace al constructor de la plantilla; null si el plan no tiene id. */
export function templateHref(teamId: string, planId: string | null | undefined): string | null {
  return planId ? `/teams/${teamId}/coach/constructor/${planId}` : null
}
