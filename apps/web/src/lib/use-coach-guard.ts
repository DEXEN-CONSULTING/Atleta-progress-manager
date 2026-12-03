"use client"

import { trpc } from "@/lib/trpc/client"
import { useRouter } from "next/navigation"
import { useEffect } from "react"

/**
 * Páginas solo del coach del equipo: si el rol es otro (atleta o equipo ajeno) manda a Rutinas, como el resto de
 * páginas de coach. `ready` es true solo cuando ya se sabe que es coach (úsalo para no renderizar ni consultar antes).
 */
export function useCoachGuard(teamId: string): boolean {
  const router = useRouter()
  const { data: teams, isError } = trpc.teams.list.useQuery()
  const role = teams?.find((t) => t.team.id === teamId)?.role
  const decided = teams !== undefined || isError
  const isCoach = role === "coach"
  useEffect(() => {
    if (decided && !isCoach) router.replace(`/teams/${teamId}/rutinas`)
  }, [decided, isCoach, router, teamId])
  return isCoach
}
