"use client"

// Método de zonas del equipo: generic (plantilla genérica) o aiym (anclas Z2/Z4/Z6, D60). Ver teams.setZoneMethod.

import { trpc } from "@/lib/trpc/client"

export type TeamZoneMethod = "generic" | "aiym"

export function useTeamZoneMethod(teamId: string): { method: TeamZoneMethod | undefined; isAiym: boolean } {
  const { data } = trpc.teams.list.useQuery(undefined, { staleTime: 60_000 })
  const method = data?.find((m) => m.team.id === teamId)?.team.zoneMethod as TeamZoneMethod | undefined
  return { method, isAiym: method === "aiym" }
}
