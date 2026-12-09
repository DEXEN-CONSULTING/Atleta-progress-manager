"use client"

import { useCoachGuard } from "@/lib/use-coach-guard"
import { use } from "react"
import { CoachShell } from "./coach-shell"
import { InicioView } from "./inicio/inicio-view"

// Dashboard del coach: si no es coach, a Rutinas.
export default function CoachPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
      <CoachOnly teamId={teamId} />
  )
}

function CoachOnly({ teamId }: { teamId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId}>
      <InicioView teamId={teamId} />
    </CoachShell>
  )
}
