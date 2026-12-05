"use client"

import { useFeatures } from "./features"
import { trpc } from "./trpc/client"

/**
 * Portal único del coach: aplica cuando el usuario es coach del equipo Y tiene el flag
 * `coach_dashboard`. `loading` es true mientras no se sepa (rol o flags sin cargar).
 */
export function useCoachPortal(teamId: string | null): { loading: boolean; active: boolean } {
  const { data: teams } = trpc.teams.list.useQuery()
  const features = useFeatures()
  if (!teamId) return { loading: false, active: false }
  const loading = teams === undefined || features.isLoading
  const role = teams?.find((t) => t.team.id === teamId)?.role
  return { loading, active: !loading && role === "coach" && features.has("coach_dashboard") }
}
