// Estimación y líneas de las sesiones de resistencia con las zonas vigentes del atleta (P3b).
// Una sola consulta de zonas por lote de sesiones (sin N+1): ver `getZonesForAthletes`.
import { isEnduranceContent, type Discipline } from "@atleta/db/schema"
import { getZonesForAthletes } from "./athlete-zones"
import type { ZoneDiscipline } from "./athlete-zones-schema"
import { buildEnduranceView, type EnduranceView } from "./endurance-view"

type ViewRow = {
  teamId: string
  discipline: Discipline
  content: unknown
  scheduledDate: string | null
  startedAt: Date
}

/**
 * Fecha con la que se resuelven las zonas de una sesión: `scheduledDate` o, sin ella, el día UTC de `startedAt`
 * (misma regla que `sessions.list` y `calendarDate`).
 */
export function zoneDateOf(s: { scheduledDate: string | null; startedAt: Date }): string {
  return s.scheduledDate ?? s.startedAt.toISOString().split("T")[0]!
}

/**
 * Vista (estimate + lines) de cada fila, en el mismo orden; `null` si no es de resistencia (fuerza o contenido v1).
 * `athleteOf` dice de qué atleta son las zonas (D24: las del equipo de la sesión); con `null` no hay zonas y la
 * estimación sale marcada `estimated`.
 */
export async function enduranceViewsFor<T extends ViewRow>(rows: T[], athleteOf: (row: T) => string | null): Promise<(EnduranceView | null)[]> {
  const endurance = rows.filter((r) => r.discipline !== "strength" && isEnduranceContent(r.content))
  const pairs = new Map<string, { athleteId: string; teamId: string }>()
  for (const r of endurance) {
    const athleteId = athleteOf(r)
    if (athleteId) pairs.set(`${athleteId}|${r.teamId}`, { athleteId, teamId: r.teamId })
  }
  const resolve = await getZonesForAthletes(
    [...pairs.values()],
    [...new Set(endurance.map((r) => r.discipline as ZoneDiscipline))],
    [...new Set(endurance.map(zoneDateOf))],
  )
  return rows.map((r) => {
    if (r.discipline === "strength" || !isEnduranceContent(r.content)) return null
    const athleteId = athleteOf(r)
    const eff = athleteId ? resolve(athleteId, r.teamId, r.discipline as ZoneDiscipline, zoneDateOf(r)) : null
    return buildEnduranceView(r.content, eff?.zones, eff?.reference?.ftp)
  })
}
