"use client"

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { use } from "react"
import { CoachShell } from "../../coach-shell"
import { ConstructorView } from "../constructor-view"

// Constructor de plantillas (flag `coach_dashboard`): sin el flag redirige a Equipo; si no es coach, a Rutinas.
export default function ConstructorPage({ params }: { params: Promise<{ teamId: string; planId: string }> }) {
  const { teamId, planId } = use(params)
  return (
    <FeatureGate feature="coach_dashboard" teamId={teamId}>
      <CoachOnly teamId={teamId} planId={planId} />
    </FeatureGate>
  )
}

function CoachOnly({ teamId, planId }: { teamId: string; planId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} active="biblioteca" title="Constructor">
      <ConstructorView teamId={teamId} planId={planId} />
    </CoachShell>
  )
}
