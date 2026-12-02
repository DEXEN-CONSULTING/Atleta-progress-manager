// Vista de lectura de una sesión o rutina de resistencia: estimación y líneas en notación (P3b).
// Función pura (sin base de datos) sobre @atleta/endurance; el FTP convierte `% FTP` a W (D22).
import type { EnduranceContent } from "@atleta/db/schema"
import { estimate, render, type AthleteZones, type EnduranceEstimate } from "@atleta/endurance"

export type EnduranceView = { estimate: EnduranceEstimate; lines: string[] }

/**
 * `zones` son las zonas vigentes del atleta (si no hay, la estimación sale marcada `estimated`) y `ftp` el
 * `reference.ftp` de las zonas de ciclismo vigentes.
 */
export function buildEnduranceView(content: EnduranceContent, zones?: AthleteZones | null, ftp?: number | null): EnduranceView {
  const z = zones ?? undefined
  const opts = ftp ? { ftp } : undefined
  return { estimate: estimate(content, z, opts), lines: render(content, z, opts) }
}
