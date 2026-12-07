"use client"

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { Suspense, use } from "react"
import { CoachShell } from "../coach-shell"
import { CalendarioRoot } from "./calendario-root"

// Calendario del coach (flag `coach_dashboard`): modo "Atleta" (zoom mesociclo → semana → día con línea de tiempo,
// ?atleta=&nivel=&semana=&dia=) y modo "Equipo" (atletas × días, ?vista=equipo&semana=&atletas=&dia=).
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
        <CalendarioRoot teamId={teamId} />
      </Suspense>
    </CoachShell>
  )
}
