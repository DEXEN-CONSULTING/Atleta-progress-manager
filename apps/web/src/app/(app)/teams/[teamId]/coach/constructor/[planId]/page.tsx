"use client"

import { useCoachGuard } from "@/lib/use-coach-guard"
import { use } from "react"
import { CoachShell } from "../../coach-shell"
import { ConstructorView } from "../constructor-view"

// Constructor de plantillas  si no es coach, a Rutinas.
export default function ConstructorPage({ params }: { params: Promise<{ teamId: string; planId: string }> }) {
  const { teamId, planId } = use(params)
  return (
      <CoachOnly teamId={teamId} planId={planId} />
  )
}

function CoachOnly({ teamId, planId }: { teamId: string; planId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} title={null}>
      <ConstructorView teamId={teamId} planId={planId} />
    </CoachShell>
  )
}
