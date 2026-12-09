"use client"

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { Suspense, use } from "react"
import { CoachShell } from "../coach-shell"
import { EventosView } from "./eventos-view"

// Eventos globales (flag `events`): sin el flag redirige a Equipo; si no es coach, a Rutinas.
export default function EventosPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
    <FeatureGate feature="events" teamId={teamId}>
      <CoachOnly teamId={teamId} />
    </FeatureGate>
  )
}

function CoachOnly({ teamId }: { teamId: string }) {
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} title="Eventos">
      <Suspense fallback={null}>
        <EventosView teamId={teamId} />
      </Suspense>
    </CoachShell>
  )
}
