"use client"

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { use } from "react"
import { CoachShell } from "../../../coach-shell"
import { AtletaTemporadaView } from "../../atleta-temporada-view"

// Temporada de un atleta (flags `coach_dashboard` + `seasons`; la carga usa además `endurance`).
export default function AtletaTemporadaPage({ params }: { params: Promise<{ teamId: string; athleteId: string }> }) {
  const { teamId, athleteId } = use(params)
  return (
    <FeatureGate feature="coach_dashboard" teamId={teamId}>
      <FeatureGate feature="seasons" teamId={teamId}>
        <CoachOnly teamId={teamId} athleteId={athleteId} />
      </FeatureGate>
    </FeatureGate>
  )
}

function CoachOnly({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} active="planificacion" title="Temporada">
      <AtletaTemporadaView teamId={teamId} athleteId={athleteId} />
    </CoachShell>
  )
}
