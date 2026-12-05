"use client"

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { Suspense, use } from "react"
import { CoachShell } from "../coach-shell"
import { BibliotecaView } from "./biblioteca-view"

// Biblioteca de plantillas (flag `coach_dashboard`): sin el flag redirige a Equipo; si no es coach, a Rutinas.
export default function BibliotecaPage({ params }: { params: Promise<{ teamId: string }> }) {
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
    <CoachShell teamId={teamId} title="Biblioteca">
      <Suspense fallback={null}>
        <BibliotecaView teamId={teamId} />
      </Suspense>
    </CoachShell>
  )
}
