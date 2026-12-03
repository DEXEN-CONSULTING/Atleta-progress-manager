"use client"

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { use } from "react"
import { CoachShell } from "../../coach-shell"
import { AtletaView } from "./atleta-view"

// Expediente del atleta (flags `coach_dashboard` + `endurance` para los datos).
export default function AtletaPage({ params }: { params: Promise<{ teamId: string; athleteId: string }> }) {
  const { teamId, athleteId } = use(params)
  return (
    <FeatureGate feature="coach_dashboard" teamId={teamId}>
      <FeatureGate feature="endurance" teamId={teamId}>
        <CoachOnly teamId={teamId} athleteId={athleteId} />
      </FeatureGate>
    </FeatureGate>
  )
}

function CoachOnly({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} active="atletas" title="Atleta">
      <AtletaView teamId={teamId} athleteId={athleteId} />
    </CoachShell>
  )
}
