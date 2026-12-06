"use client"

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { Suspense, use } from "react"
import { CoachShell } from "../coach-shell"
import { CalendarioView } from "./calendario-view"

// Calendario del equipo (flag `coach_dashboard`): atletas × días de la semana, con foco por atleta y por día,
// asignación desde las celdas y cajón de detalle. Estado en la URL (?semana=&atletas=&dia=).
export default function CalendarioPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
    <FeatureGate feature="coach_dashboard" teamId={teamId}>
      <CoachOnly teamId={teamId} />
    </FeatureGate>
  )
}

function CoachOnly({ teamId }: { teamId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} title="Calendario">
      <Suspense fallback={null}>
        <CalendarioView teamId={teamId} />
      </Suspense>
    </CoachShell>
  )
}
