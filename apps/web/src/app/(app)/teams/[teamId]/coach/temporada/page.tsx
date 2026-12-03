"use client"

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { use } from "react"
import { CoachShell } from "../coach-shell"
import { TemporadaView } from "./temporada-view"

// Temporada del equipo (flags `coach_dashboard` + `seasons`): sin ellos redirige a Equipo; si no es coach, a Rutinas.
export default function TemporadaPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
    <FeatureGate feature="coach_dashboard" teamId={teamId}>
      <FeatureGate feature="seasons" teamId={teamId}>
        <CoachOnly teamId={teamId} />
      </FeatureGate>
    </FeatureGate>
  )
}

function CoachOnly({ teamId }: { teamId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} active="planificacion" title="Temporada">
      <TemporadaView teamId={teamId} />
    </CoachShell>
  )
}
