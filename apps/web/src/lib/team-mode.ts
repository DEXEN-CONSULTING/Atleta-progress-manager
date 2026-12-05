"use client"

// Modo del equipo: classic (solo fuerza) o multisport (suma natación, ciclismo y carrera, zonas y tests).
// Por ahora solo condiciona la UI; ver teams.setSportMode.

import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"

export type TeamSportMode = "classic" | "multisport"

export function useTeamSportMode(teamId: string): { mode: TeamSportMode | undefined; isMultisport: boolean; canEnable: boolean } {
  const { data } = trpc.teams.list.useQuery(undefined, { staleTime: 60_000 })
  const canEnable = useFeature("endurance")
  const mode = data?.find((m) => m.team.id === teamId)?.team.sportMode
  return { mode, isMultisport: mode === "multisport", canEnable }
}
