// Deportes habilitados en este entorno (despliegue). Fuente de verdad única:
//   ENABLED_SPORTS=strength,swim,bike,run   (sin valor = los cuatro)
// Cada deporte es independiente. Los datos de un deporte apagado no se borran: quedan ocultos y la API los
// rechaza con FORBIDDEN. Mesociclos, planes, temporada y calendario no dependen de los deportes activos.
// Ver docs/feature-flags.md (ENABLED_SPORTS).

import { TRPCError } from "@trpc/server"

export const SPORTS = ["strength", "swim", "bike", "run"] as const
export type Sport = (typeof SPORTS)[number]
export const ENDURANCE_SPORTS = ["swim", "bike", "run"] as const
export type EnduranceSport = (typeof ENDURANCE_SPORTS)[number]

export const SPORT_LABELS: Record<Sport, string> = { strength: "Fuerza", swim: "Natación", bike: "Ciclismo", run: "Carrera" }

/** Interpreta el valor de ENABLED_SPORTS. Lanza si hay un nombre desconocido o la lista queda vacía. */
export function parseEnabledSports(value: string | undefined): Sport[] {
  const items = (value ?? "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean)
  if (items.length === 0) return [...SPORTS]
  const unknown = items.filter((v) => !(SPORTS as readonly string[]).includes(v))
  if (unknown.length > 0) {
    throw new Error(`ENABLED_SPORTS tiene deportes desconocidos: ${unknown.join(", ")}. Válidos: ${SPORTS.join(", ")}`)
  }
  return SPORTS.filter((s) => items.includes(s))
}

/** Deportes activos (en orden fijo). Se lee del entorno en cada llamada: es barato y facilita las pruebas. */
export function enabledSports(): Sport[] {
  return parseEnabledSports(process.env.ENABLED_SPORTS)
}

export function isSportEnabled(sport: string): boolean {
  return (enabledSports() as string[]).includes(sport)
}

export function enabledEnduranceSports(): EnduranceSport[] {
  return enabledSports().filter((s): s is EnduranceSport => s !== "strength")
}

/** Hay al menos un deporte de resistencia (natación, ciclismo o carrera) activo. */
export function hasEnduranceSports(): boolean {
  return enabledEnduranceSports().length > 0
}

export function assertSportEnabled(sport: string) {
  if (!isSportEnabled(sport)) {
    throw new TRPCError({ code: "FORBIDDEN", message: `El deporte ${SPORT_LABELS[sport as Sport] ?? sport} no está habilitado en este entorno` })
  }
}

/** Para zonas, ECOs y demás funciones que solo existen con deportes de resistencia. */
export function assertEnduranceSports() {
  if (!hasEnduranceSports()) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Este entorno no tiene deportes de resistencia habilitados" })
  }
}
