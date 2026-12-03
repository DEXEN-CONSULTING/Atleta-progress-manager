"use client"

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { use } from "react"
import { CoachShell } from "../coach-shell"
import { ZonasEquipoView } from "./zonas-equipo-view"

// Vista de equipo de zonas (flags `coach_dashboard` + `endurance`).
export default function ZonasPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
    <FeatureGate feature="coach_dashboard" teamId={teamId}>
      <FeatureGate feature="endurance" teamId={teamId}>
        <CoachOnly teamId={teamId} />
      </FeatureGate>
    </FeatureGate>
  )
}

function CoachOnly({ teamId }: { teamId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} active="atletas" title="Zonas del equipo">
      <ZonasEquipoView teamId={teamId} />
    </CoachShell>
  )
}
