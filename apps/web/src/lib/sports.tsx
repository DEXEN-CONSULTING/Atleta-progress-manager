"use client"

// Deportes habilitados en este entorno (ENABLED_SPORTS en la API). La API los entrega en `config.get`; mientras
// carga, o si falla, cuenta como "ninguno" para no mostrar de golpe contenido que luego se oculta.
// Los tipos vienen de la API: no hay lista duplicada en la web.

import type { Sport } from "@atleta/api/sports"
import { trpc } from "./trpc/client"

export type { Sport }

export const SPORT_LABELS: Record<Sport, string> = { strength: "Fuerza", swim: "Natación", bike: "Ciclismo", run: "Carrera" }

export type SportsState = {
  isLoading: boolean
  /** Deportes habilitados, en orden fijo (fuerza, natación, ciclismo, carrera). */
  sports: Sport[]
  /** ¿Está habilitado este deporte? */
  has: (sport: Sport) => boolean
  /** Hay al menos un deporte de resistencia (natación, ciclismo o carrera). */
  hasEndurance: boolean
}

const ORDER: Sport[] = ["strength", "swim", "bike", "run"]

export function useSports(): SportsState {
  const { data, isLoading } = trpc.config.get.useQuery(undefined, { staleTime: 5 * 60_000 })
  const sports = ORDER.filter((s) => data?.sports.includes(s))
  return {
    isLoading,
    sports,
    has: (sport) => sports.includes(sport),
    hasEndurance: sports.some((s) => s !== "strength"),
  }
}
