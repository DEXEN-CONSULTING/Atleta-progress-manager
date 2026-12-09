// Lógica pura de "Aplicar a atletas" (T3.4, V22). Fechas YYYY-MM-DD en UTC, igual que el API (plan-calendar).
// Lo asignado es una copia por atleta: esta lógica no toca la plantilla.

const DAY_MS = 86_400_000
const WEEKDAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

export const MAX_ATHLETES = 50

const parse = (d: string) => new Date(`${d}T00:00:00Z`)
const iso = (d: Date) => d.toISOString().slice(0, 10)

export const isIsoDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(parse(v).getTime()) && iso(parse(v)) === v
export const addDays = (d: string, n: number) => iso(new Date(parse(d).getTime() + n * DAY_MS))
/** 0 = lunes … 6 = domingo. */
export const weekdayIndex = (d: string) => (parse(d).getUTCDay() + 6) % 7
export const isMonday = (d: string) => isIsoDate(d) && weekdayIndex(d) === 0
export const mondayOf = (d: string) => addDays(d, -weekdayIndex(d))
/** Primer lunes estrictamente posterior a `today` (sugerencia por defecto de inicio). */
export const nextMonday = (today: string) => addDays(mondayOf(today), 7)

export function shortDate(d: string): string {
  const [, m, day] = d.split("-").map(Number)
  return m && day ? `${day} ${MONTHS[m - 1]}` : d
}

export type AthleteOption = { athleteId: string; name: string; busyUntil: string | null; busyPlan: string | null }

type HomeAthleteLike = { athleteId: string; name: string; mesocycle: { planName: string; week: number; totalWeeks: number } | null }

/** Última fecha (domingo) del mesociclo activo del atleta; null si no tiene. `weekFrom` = lunes de la semana actual. */
export function busyUntil(m: HomeAthleteLike["mesocycle"], weekFrom: string): string | null {
  if (!m) return null
  return addDays(weekFrom, Math.max(0, m.totalWeeks - m.week + 1) * 7 - 1)
}

export function toOptions(athletes: readonly HomeAthleteLike[], weekFrom: string): AthleteOption[] {
  return athletes
    .map((a) => ({ athleteId: a.athleteId, name: a.name, busyUntil: busyUntil(a.mesocycle, weekFrom), busyPlan: a.mesocycle?.planName ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"))
}

/** Aviso si el plan que se aplicaría desde `startDate` se solapa con el mesociclo activo del atleta. */
export function overlapWarning(o: AthleteOption, startDate: string): string | null {
  if (!o.busyUntil || !isIsoDate(startDate) || startDate > o.busyUntil) return null
  return `Ya tiene "${o.busyPlan}" activo hasta el ${shortDate(o.busyUntil)}`
}

export const toggleId = (ids: readonly string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])

export function canPreview(ids: readonly string[], startDate: string): { ok: boolean; reason: string | null } {
  if (ids.length === 0) return { ok: false, reason: "Elige al menos un atleta." }
  if (ids.length > MAX_ATHLETES) return { ok: false, reason: `Máximo ${MAX_ATHLETES} atletas por aplicación.` }
  if (!isIsoDate(startDate)) return { ok: false, reason: "Elige una fecha de inicio." }
  if (!isMonday(startDate)) return { ok: false, reason: "La fecha de inicio debe ser un lunes." }
  return { ok: true, reason: null }
}

// ---------- Vista previa (dryRun) ----------

export type PreviewSession = { date: string; week: number; weekday: number; position: number; routineName: string }
export type PreviewSkip = { week: number; weekday: number; reason: "before_start" | "past" | "no_routine" }
export type PreviewOverlap = { athleteId: string; assignmentId: string; planName: string; sessions: number; from: string; to: string }
export type DryRunLike = { sessions: PreviewSession[]; skipped: PreviewSkip[]; duplicateOf?: string | null; overlaps?: PreviewOverlap[] }

const SKIP_TEXT: Record<PreviewSkip["reason"], string> = {
  before_start: "queda antes de la fecha de inicio",
  past: "ya pasó (no se crean sesiones en el pasado)",
  no_routine: "no tiene rutina asignada",
}
export const skipText = (r: PreviewSkip["reason"]) => SKIP_TEXT[r] ?? r
export const weekdayName = (i: number) => WEEKDAYS[i] ?? String(i)

export type PreviewWeek = { week: number; from: string; sessions: PreviewSession[] }

export function previewWeeks(sessions: readonly PreviewSession[], startDate: string): PreviewWeek[] {
  const by = new Map<number, PreviewSession[]>()
  for (const s of sessions) by.set(s.week, [...(by.get(s.week) ?? []), s])
  return [...by.entries()]
    .sort(([a], [b]) => a - b)
    .map(([week, list]) => ({
      week,
      from: addDays(mondayOf(startDate), (week - 1) * 7),
      sessions: [...list].sort((a, b) => (a.date === b.date ? a.position - b.position : a.date < b.date ? -1 : 1)),
    }))
}

export function previewSummary(r: DryRunLike, athleteCount: number): { sessionsPerAthlete: number; total: number; weeks: number; first: string | null; last: string | null } {
  const dates = r.sessions.map((s) => s.date).sort()
  return {
    sessionsPerAthlete: r.sessions.length,
    total: r.sessions.length * athleteCount,
    weeks: new Set(r.sessions.map((s) => s.week)).size,
    first: dates[0] ?? null,
    last: dates[dates.length - 1] ?? null,
  }
}

/** Conflictos que el coach debe ver antes de confirmar. `blocking` impide confirmar. */
export function conflicts(r: DryRunLike, names: Readonly<Record<string, string>>): { text: string; blocking: boolean }[] {
  const out: { text: string; blocking: boolean }[] = []
  if (r.duplicateOf) out.push({ text: "Este plan ya está programado para esos mismos atletas desde esa fecha.", blocking: true })
  if (r.sessions.length === 0) out.push({ text: "Ningún entrenamiento cae en una fecha programable; cambia la fecha de inicio.", blocking: true })
  for (const o of r.overlaps ?? []) {
    out.push({
      text: `${names[o.athleteId] ?? "El atleta"} ya tiene "${o.planName}" del ${shortDate(o.from)} al ${shortDate(o.to)} (${o.sessions} ${o.sessions === 1 ? "sesión" : "sesiones"}). Si continúas, el mesociclo nuevo lo sobrescribe: esas sesiones se cancelan y el anterior queda cortado.`,
      blocking: false,
    })
  }
  const bySkip = new Map<string, number>()
  for (const s of r.skipped) bySkip.set(s.reason, (bySkip.get(s.reason) ?? 0) + 1)
  for (const [reason, n] of bySkip) out.push({ text: `${n} ${n === 1 ? "entrenamiento se omite" : "entrenamientos se omiten"}: ${skipText(reason as PreviewSkip["reason"])}.`, blocking: false })
  return out
}

export const expedienteHref = (teamId: string, athleteId: string) => `/teams/${teamId}/coach/atletas/${athleteId}`

export function describeApplyError(e: unknown): string {
  const code = (e as { data?: { code?: string } } | null)?.data?.code
  const msg = e instanceof Error ? e.message : ""
  if (code === "CONFLICT") return msg || "Este plan ya está programado para esos atletas desde esa fecha."
  if (code === "FORBIDDEN") return "Solo los coaches del equipo pueden aplicar plantillas."
  if (code === "NOT_FOUND") return "La plantilla o algún atleta ya no existe."
  return msg || "No se pudo completar la acción. Intenta de nuevo."
}
