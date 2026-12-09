// Lógica pura del directorio de Atletas (coach): filas, filtros y búsqueda. Sin React.
// Base: `teams.members` (sirve en equipos clásicos); lo de resistencia viene de `dashboard.home` solo si aplica.
import { athleteDisciplines, athleteStates, shortDate, type AthleteState, type DashboardHome, type HomeAthlete, type HomeDiscipline } from "../coach/inicio/inicio-logic"

export const PAGE_SIZE = 25

export type Member = { userId: string; role: string; selfAthlete: boolean; userName: string | null; userEmail: string }
export type DirectoryRow = {
  athleteId: string
  name: string
  email: string
  disciplines: HomeDiscipline[]
  compliance: number | null
  mesocycle: HomeAthlete["mesocycle"]
  upcomingMesocycle: HomeAthlete["upcomingMesocycle"]
  nextEvent: HomeAthlete["nextEvent"]
  /** Fecha (YYYY-MM-DD) de la última sesión hecha de la semana; null si no hay. */
  lastActivity: string | null
  state: AthleteState | "none"
  noPlan: boolean
  attention: boolean
}

export type Filters = { query: string; discipline: HomeDiscipline | null; status: "active" | "no_plan" | null; attention: boolean }
export const NO_FILTERS: Filters = { query: "", discipline: null, status: null, attention: false }

/** Filtros del directorio en la URL (`?q=&disc=&estado=&atencion=1`): al volver de un expediente quedan como estaban. */
export function filtersFromParams(get: (k: string) => string | null): Filters {
  const disc = get("disc")
  const estado = get("estado")
  return {
    query: get("q") ?? "",
    discipline: disc === "strength" || disc === "swim" || disc === "bike" || disc === "run" ? disc : null,
    status: estado === "active" || estado === "no_plan" ? estado : null,
    attention: get("atencion") === "1",
  }
}

export function filtersToParams(f: Filters): URLSearchParams {
  const q = new URLSearchParams()
  if (f.query.trim()) q.set("q", f.query)
  if (f.discipline) q.set("disc", f.discipline)
  if (f.status) q.set("estado", f.status)
  if (f.attention) q.set("atencion", "1")
  return q
}

export function buildRows(members: Member[], home: DashboardHome | null | undefined): DirectoryRow[] {
  const byId = new Map((home?.athletes ?? []).map((a) => [a.athleteId, a]))
  const states = athleteStates(home?.pendings ?? [])
  const noPlanIds = new Set((home?.pendings ?? []).filter((p) => p.kind === "no_plan_next_week").map((p) => p.athleteId))
  return members
    .filter((m) => m.role === "athlete" || m.selfAthlete)
    .map((m): DirectoryRow => {
      const a = byId.get(m.userId)
      const done = (a?.weekSessions ?? []).filter((s) => s.status === "completed").map((s) => s.date).sort()
      return {
        athleteId: m.userId,
        name: m.userName || m.userEmail,
        email: m.userEmail,
        disciplines: a ? athleteDisciplines(a) : [],
        compliance: a?.compliance ?? null,
        mesocycle: a?.mesocycle ?? null,
        upcomingMesocycle: a?.upcomingMesocycle ?? null,
        nextEvent: a?.nextEvent ?? null,
        lastActivity: done.length ? done[done.length - 1]! : null,
        state: a ? (states.get(m.userId) ?? "ok") : "none",
        noPlan: a ? noPlanIds.has(m.userId) || (!a.mesocycle && !a.upcomingMesocycle && (a.weekSessions ?? []).length === 0) : false,
        attention: a?.attention ?? false,
      }
    })
    .sort((x, y) => x.name.localeCompare(y.name, "es"))
}

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

export function filterRows(rows: DirectoryRow[], f: Filters): DirectoryRow[] {
  const q = norm(f.query.trim())
  return rows.filter((r) =>
    (!q || norm(r.name).includes(q) || norm(r.email).includes(q)) &&
    (!f.discipline || r.disciplines.includes(f.discipline)) &&
    (f.status === null || (f.status === "no_plan" ? r.noPlan : !r.noPlan)) &&
    (!f.attention || r.attention),
  )
}

export const countLabel = (n: number): string => (n === 1 ? "1 atleta" : `${n} atletas`)

/** "3 dic" o "—". */
export const lastActivityText = (iso: string | null): string => (iso ? shortDate(iso) : "—")
