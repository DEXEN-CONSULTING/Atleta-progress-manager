"use client"

import { trpc } from "@/lib/trpc/client"
import { useRouter } from "next/navigation"
import { use, useEffect } from "react"

// El coach entra al portal del coach; el resto, a Equipo.
export default function TeamPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  const router = useRouter()
  const { data: teams, isError } = trpc.teams.list.useQuery()
  const ready = teams !== undefined || isError
  const coachPortal = teams?.find((t) => t.team.id === teamId)?.role === "coach"

  useEffect(() => {
    if (ready) router.replace(`/teams/${teamId}/${coachPortal ? "coach" : "equipo"}`)
  }, [ready, coachPortal, router, teamId])

  return null
}
