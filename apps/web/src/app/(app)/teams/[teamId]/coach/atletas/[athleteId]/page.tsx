"use client"

import { useCoachGuard } from "@/lib/use-coach-guard"
import { use } from "react"
import { CoachShell } from "../../coach-shell"
import { AtletaView } from "./atleta-view"

// Expediente del atleta.
export default function AtletaPage({ params }: { params: Promise<{ teamId: string; athleteId: string }> }) {
  const { teamId, athleteId } = use(params)
  return (
        <CoachOnly teamId={teamId} athleteId={athleteId} />
  )
}

function CoachOnly({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} title={null}>
      <AtletaView teamId={teamId} athleteId={athleteId} />
    </CoachShell>
  )
}
