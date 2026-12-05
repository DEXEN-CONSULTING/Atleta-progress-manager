"use client"

import { useFeatures } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { useRouter } from "next/navigation"
import { use, useEffect } from "react"

// Coach con `coach_dashboard` entra al portal del coach; el resto, a Equipo (comportamiento anterior).
export default function TeamPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  const router = useRouter()
  const { data: teams, isError } = trpc.teams.list.useQuery()
  const features = useFeatures()
  const ready = (teams !== undefined || isError) && !features.isLoading
  const coachPortal = teams?.find((t) => t.team.id === teamId)?.role === "coach" && features.has("coach_dashboard")

  useEffect(() => {
    if (ready) router.replace(`/teams/${teamId}/${coachPortal ? "coach" : "equipo"}`)
  }, [ready, coachPortal, router, teamId])

  return null
}
