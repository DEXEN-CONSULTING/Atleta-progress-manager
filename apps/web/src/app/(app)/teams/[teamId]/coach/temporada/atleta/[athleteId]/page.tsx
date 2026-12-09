"use client"

import { useCoachGuard } from "@/lib/use-coach-guard"
import { use } from "react"
import { CoachShell } from "../../../coach-shell"
import { AtletaTemporadaView } from "../../atleta-temporada-view"

// Temporada de un atleta .
export default function AtletaTemporadaPage({ params }: { params: Promise<{ teamId: string; athleteId: string }> }) {
  const { teamId, athleteId } = use(params)
  return (
        <CoachOnly teamId={teamId} athleteId={athleteId} />
  )
}

function CoachOnly({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} title="Temporada">
      <AtletaTemporadaView teamId={teamId} athleteId={athleteId} />
    </CoachShell>
  )
}
