// Semana de un atleta: programado contra terminado, volumen por zona, RPE, sRPE y comentarios (P3d, D38–D43).
// Función pura (sin base de datos) sobre las sesiones ya leídas y estimadas; el router `insights` la alimenta.
import type { Discipline } from "@atleta/db/schema"
import { ecsFromRpe, type EnduranceEstimate } from "@atleta/endurance"
import { isSportEnabled } from "../lib/sports"

const ALL_WEEK_DISCIPLINES = ["swim", "bike", "run", "strength"] as const satisfies readonly Discipline[]
/** Disciplinas de la semana: solo las habilitadas en el entorno (ENABLED_SPORTS), en este orden. */
export const weekDisciplines = (): Discipline[] => ALL_WEEK_DISCIPLINES.filter(isSportEnabled)

/** Una sesión del atleta ya leída: estado del atleta (no el agregado) y, en resistencia, su `estimate`. */
export type WeekSessionInput = {
  sessionId: string
  /** Nombre de la rutina de origen (null si se borró). */
  name: string | null
  discipline: Discipline
  /** YYYY-MM-DD: `scheduledDate` o, sin ella, el día UTC de `startedAt` (D32). */
  date: string
  position: number
  athleteStatus: "scheduled" | "active" | "completed" | "cancelled"
  /** La sesión la canceló el coach (sesión cancelada y el atleta no la había saltado): sale en `sessions`, no cuenta (D57). */
  cancelledByCoach?: boolean
  rpe: number | null
  comment: string | null
  /** Resistencia: estimación con las zonas vigentes en `date`; fuerza: null. */
  estimate: EnduranceEstimate | null
}

export type WeekSessionCounts = {
  /** Sesiones del rango (sin las canceladas por el coach). */
  planned: number
  completed: number
  /** Saltadas por el atleta (`athlete_session` cancelada). */
  skipped: number
  /** Sin terminar (`scheduled`/`active`), futuras o vencidas. */
  pending: number
  /** De las pendientes, las de un día anterior a hoy (no se hicieron). */
  overdue: number
}

export type WeekVolume = { planned: number; completed: number }

export type WeekZoneRow = {
  zone: number
  plannedMinutes: number
  plannedMeters: number
  completedMinutes: number
  completedMeters: number
}

export type WeekUnzoned = Omit<WeekZoneRow, "zone">

export type DisciplineWeek = {
  discipline: Discipline
  sessions: WeekSessionCounts
  /** completadas / (completadas + saltadas + vencidas) × 100, un decimal; null si todavía no hay nada exigible. */
  compliancePct: number | null
  /** Resistencia: duración total estimada (trabajo + descansos), en minutos. Fuerza: null. */
  minutes: WeekVolume | null
  /** Resistencia: distancia estimada en metros. Fuerza: null. */
  meters: WeekVolume | null
  /** Resistencia: trabajo por zona, de la zona menor a la mayor (solo las que aparecen). Fuerza: null. */
  byZone: WeekZoneRow[] | null
  /** Resistencia: trabajo sin zona. Fuerza: null. */
  unzoned: WeekUnzoned | null
  /** RPE de las sesiones completadas que lo traen: cantidad y media (un decimal). */
  rpe: { count: number; mean: number | null; /** ECS 0–5 de la media del RPE (ecsFromRpe); null sin RPE. */ ecs: number | null }
  /** sRPE = RPE × minutos programados, entero. `sessions` cuenta las que lo aportan; fuerza o sin RPE: total null. */
  srpe: { sessions: number; total: number | null }
  /** true si alguna sesión de la disciplina usó un ritmo por defecto. */
  estimated: boolean
}

export type WeekTotals = Omit<DisciplineWeek, "discipline" | "byZone" | "unzoned" | "minutes" | "meters"> & {
  /** Suma de las disciplinas de resistencia (las zonas no se suman entre disciplinas). */
  minutes: WeekVolume
  meters: WeekVolume
}

export type WeekComment = {
  date: string
  sessionId: string
  name: string | null
  discipline: Discipline
  rpe: number | null
  /** ECS 0–5 derivada del RPE (ecsFromRpe). */
  ecs: number | null
  comment: string
}

/** Estado efectivo de una sesión para el atleta (D57). */
export type WeekSessionStatus = "completed" | "skipped" | "pending" | "missed" | "cancelled"

/** Una sesión del rango, para la fila L–D del expediente (D57). */
export type WeekSession = {
  id: string
  /** Misma fecha que usa el agregado (`calendarDate`). */
  date: string
  discipline: Discipline
  name: string | null
  /** `completed` hecha; `skipped` la saltó el atleta (o el coach lo quitó de la sesión); `missed` pendiente de un día anterior a hoy; `pending` hoy o futura; `cancelled` la canceló el coach. */
  status: WeekSessionStatus
  rpe: number | null
  /** ECS 0–5 derivada del RPE (ecsFromRpe). */
  ecs: number | null
  comment: string | null
  /** Resistencia: duración y distancia estimadas; fuerza: null. */
  estimate: { durationSeconds: number; distanceMeters: number; estimated: boolean } | null
}

export type AthleteWeek = {
  from: string
  to: string
  /** Hoy (UTC) con que se separaron las pendientes vencidas de las futuras. */
  today: string
  /** Siempre las habilitadas, en el orden de `weekDisciplines`, aunque no tengan sesiones. */
  disciplines: DisciplineWeek[]
  totals: WeekTotals
  /** Comentarios de sesiones completadas, por fecha y orden del día. */
  comments: WeekComment[]
  /** Todas las sesiones del rango (también las canceladas por el coach), por fecha y orden del día. */
  sessions: WeekSession[]
}

const round1 = (n: number) => Math.round(n * 10) / 10
const minutesOf = (seconds: number) => round1(seconds / 60)

type Acc = {
  counts: WeekSessionCounts
  plannedSeconds: number
  completedSeconds: number
  plannedMeters: number
  completedMeters: number
  zones: Map<number, { ps: number; pm: number; cs: number; cm: number }>
  unzoned: { ps: number; pm: number; cs: number; cm: number }
  rpeSum: number
  rpeCount: number
  srpeSum: number
  srpeSessions: number
  estimated: boolean
}

const newAcc = (): Acc => ({
  counts: { planned: 0, completed: 0, skipped: 0, pending: 0, overdue: 0 },
  plannedSeconds: 0,
  completedSeconds: 0,
  plannedMeters: 0,
  completedMeters: 0,
  zones: new Map(),
  unzoned: { ps: 0, pm: 0, cs: 0, cm: 0 },
  rpeSum: 0,
  rpeCount: 0,
  srpeSum: 0,
  srpeSessions: 0,
  estimated: false,
})

/** Estado efectivo para el atleta: ver `WeekSession.status`. */
export function weekSessionStatus(r: Pick<WeekSessionInput, "athleteStatus" | "cancelledByCoach" | "date">, today: string): WeekSessionStatus {
  if (r.cancelledByCoach) return "cancelled"
  if (r.athleteStatus === "completed") return "completed"
  if (r.athleteStatus === "cancelled") return "skipped"
  return r.date < today ? "missed" : "pending"
}

function compliance(c: WeekSessionCounts): number | null {
  const due = c.completed + c.skipped + c.overdue
  return due > 0 ? round1((c.completed / due) * 100) : null
}

function summary(a: Acc) {
  return {
    sessions: a.counts,
    compliancePct: compliance(a.counts),
    rpe: { count: a.rpeCount, mean: a.rpeCount > 0 ? round1(a.rpeSum / a.rpeCount) : null, ecs: a.rpeCount > 0 ? ecsFromRpe(a.rpeSum / a.rpeCount) : null },
    srpe: { sessions: a.srpeSessions, total: a.srpeSessions > 0 ? Math.round(a.srpeSum) : null },
    estimated: a.estimated,
  }
}

/**
 * Agrega las sesiones de la semana por disciplina y en total. Reglas (D38–D43):
 *  - "completado" = lo estimado de las sesiones completadas (no hay datos reales, D8);
 *  - cumplimiento = completadas / (completadas + saltadas + vencidas): las pendientes de hoy o futuras no cuentan;
 *  - el RPE solo cuenta en sesiones completadas; sRPE = RPE × minutos programados, solo en resistencia.
 */
export function buildAthleteWeek(rows: WeekSessionInput[], range: { from: string; to: string; today: string }): AthleteWeek {
  const byDiscipline = new Map<Discipline, Acc>(ALL_WEEK_DISCIPLINES.map((d) => [d, newAcc()]))
  const comments: (WeekComment & { position: number })[] = []

  const listed: (WeekSession & { position: number })[] = []

  for (const r of rows) {
    const a = byDiscipline.get(r.discipline)
    if (!a) continue
    listed.push({
      id: r.sessionId,
      date: r.date,
      discipline: r.discipline,
      name: r.name,
      status: weekSessionStatus(r, range.today),
      rpe: r.rpe,
      ecs: ecsFromRpe(r.rpe),
      comment: r.comment,
      estimate: r.estimate ? { durationSeconds: r.estimate.durationSeconds, distanceMeters: r.estimate.distanceMeters, estimated: r.estimate.estimated } : null,
      position: r.position,
    })
    // La cancelada por el coach no cuenta en nada (solo se lista)
    if (r.cancelledByCoach) continue
    a.counts.planned++
    if (r.athleteStatus === "completed") a.counts.completed++
    else if (r.athleteStatus === "cancelled") a.counts.skipped++
    else {
      a.counts.pending++
      if (r.date < range.today) a.counts.overdue++
    }
    const done = r.athleteStatus === "completed"

    const e = r.estimate
    if (e) {
      if (e.estimated) a.estimated = true
      a.plannedSeconds += e.durationSeconds
      a.plannedMeters += e.distanceMeters
      if (done) {
        a.completedSeconds += e.durationSeconds
        a.completedMeters += e.distanceMeters
      }
      const add = (z: { ps: number; pm: number; cs: number; cm: number }, v: { seconds: number; meters: number }) => {
        z.ps += v.seconds
        z.pm += v.meters
        if (done) {
          z.cs += v.seconds
          z.cm += v.meters
        }
      }
      for (const [zone, v] of Object.entries(e.byZone)) {
        const n = Number(zone)
        const z = a.zones.get(n) ?? { ps: 0, pm: 0, cs: 0, cm: 0 }
        add(z, v)
        a.zones.set(n, z)
      }
      add(a.unzoned, e.unzoned)
    }

    if (done && r.rpe !== null) {
      a.rpeSum += r.rpe
      a.rpeCount++
      // sRPE solo con minutos estimados: en fuerza no hay, así que no aporta (D40)
      if (e) {
        a.srpeSum += (r.rpe * e.durationSeconds) / 60
        a.srpeSessions++
      }
    }
    const text = r.comment?.trim()
    if (done && text) comments.push({ date: r.date, sessionId: r.sessionId, name: r.name, discipline: r.discipline, rpe: r.rpe, ecs: ecsFromRpe(r.rpe), comment: text, position: r.position })
  }

  const disciplines: DisciplineWeek[] = weekDisciplines().map((discipline) => {
    const a = byDiscipline.get(discipline)!
    const endurance = discipline !== "strength"
    const rows = [...a.zones.entries()].sort(([x], [y]) => x - y)
    return {
      discipline,
      ...summary(a),
      minutes: endurance ? { planned: minutesOf(a.plannedSeconds), completed: minutesOf(a.completedSeconds) } : null,
      meters: endurance ? { planned: Math.round(a.plannedMeters), completed: Math.round(a.completedMeters) } : null,
      byZone: endurance
        ? rows.map(([zone, z]) => ({ zone, plannedMinutes: minutesOf(z.ps), plannedMeters: Math.round(z.pm), completedMinutes: minutesOf(z.cs), completedMeters: Math.round(z.cm) }))
        : null,
      unzoned: endurance
        ? { plannedMinutes: minutesOf(a.unzoned.ps), plannedMeters: Math.round(a.unzoned.pm), completedMinutes: minutesOf(a.unzoned.cs), completedMeters: Math.round(a.unzoned.cm) }
        : null,
    }
  })

  const all = newAcc()
  for (const a of byDiscipline.values()) {
    for (const k of ["planned", "completed", "skipped", "pending", "overdue"] as const) all.counts[k] += a.counts[k]
    all.plannedSeconds += a.plannedSeconds
    all.completedSeconds += a.completedSeconds
    all.plannedMeters += a.plannedMeters
    all.completedMeters += a.completedMeters
    all.rpeSum += a.rpeSum
    all.rpeCount += a.rpeCount
    all.srpeSum += a.srpeSum
    all.srpeSessions += a.srpeSessions
    all.estimated ||= a.estimated
  }

  comments.sort((x, y) => (x.date !== y.date ? (x.date < y.date ? -1 : 1) : x.position - y.position || x.sessionId.localeCompare(y.sessionId)))

  return {
    from: range.from,
    to: range.to,
    today: range.today,
    disciplines,
    totals: {
      ...summary(all),
      minutes: { planned: minutesOf(all.plannedSeconds), completed: minutesOf(all.completedSeconds) },
      meters: { planned: Math.round(all.plannedMeters), completed: Math.round(all.completedMeters) },
    },
    comments: comments.map(({ position: _p, ...c }) => c),
    sessions: listed
      .sort((x, y) => (x.date !== y.date ? (x.date < y.date ? -1 : 1) : x.position - y.position || x.id.localeCompare(y.id)))
      .map(({ position: _p, ...x }) => x),
  }
}
