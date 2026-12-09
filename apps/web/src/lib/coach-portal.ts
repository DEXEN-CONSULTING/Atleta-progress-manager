"use client"

import { trpc } from "./trpc/client"

/**
 * Portal único del coach: aplica cuando el usuario es coach del equipo. `loading` es true mientras no se sepa el rol.
 */
export function useCoachPortal(teamId: string | null): { loading: boolean; active: boolean } {
  const { data: teams } = trpc.teams.list.useQuery()
  if (!teamId) return { loading: false, active: false }
  const loading = teams === undefined
  const role = teams?.find((t) => t.team.id === teamId)?.role
  return { loading, active: !loading && role === "coach" }
}
