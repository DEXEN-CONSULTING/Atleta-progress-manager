// Semanas lunes–domingo sobre fechas YYYY-MM-DD, sin zona horaria (todo en UTC). Coherente con
// `get_athlete_history` del MCP y con `mondayOf`/`addDays` de la API (`services/plan-calendar.ts`).

const DAY_MS = 86_400_000
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function parse(date: string): number {
  if (!DATE_RE.test(date)) throw new RangeError(`Fecha inválida: ${date}`)
  const t = Date.parse(`${date}T00:00:00Z`)
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== date) throw new RangeError(`Fecha inválida: ${date}`)
  return t
}

const fmt = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

export function addDays(date: string, days: number): string {
  return fmt(parse(date) + days * DAY_MS)
}

/** Día de la semana ISO: 1 = lunes … 7 = domingo. */
export function isoWeekday(date: string): number {
  const d = new Date(parse(date)).getUTCDay()
  return d === 0 ? 7 : d
}

/** Lunes de la semana (lunes a domingo) que contiene la fecha. */
export function mondayOf(date: string): string {
  return addDays(date, 1 - isoWeekday(date))
}

export type Week = { from: string; to: string }

/** Semana lunes–domingo que contiene la fecha: `{ from: lunes, to: domingo }`. */
export function weekOf(date: string): Week {
  const from = mondayOf(date)
  return { from, to: addDays(from, 6) }
}

/** Las `count` semanas que terminan en la que contiene `endDate`, de la más antigua a la más reciente. */
export function lastWeeks(endDate: string, count: number): Week[] {
  const last = mondayOf(endDate)
  return Array.from({ length: Math.max(0, count) }, (_, i) => weekOf(addDays(last, -7 * (count - 1 - i))))
}

/** Las 7 fechas (lunes a domingo) de la semana que contiene `date`. */
export function weekDays(date: string): string[] {
  const from = mondayOf(date)
  return Array.from({ length: 7 }, (_, i) => addDays(from, i))
}

/** Fecha de hoy en UTC (YYYY-MM-DD), como el `todayUtc` del MCP. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10)
}

/** Fecha de hoy en la zona horaria local de quien usa la pantalla (YYYY-MM-DD). */
export function todayLocal(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}
