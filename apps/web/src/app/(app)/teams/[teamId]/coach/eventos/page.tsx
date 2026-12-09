"use client"

import { useCoachGuard } from "@/lib/use-coach-guard"
import { Suspense, use } from "react"
import { CoachShell } from "../coach-shell"
import { EventosView } from "./eventos-view"

// Eventos globales: si no es coach, a Rutinas.
export default function EventosPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
      <CoachOnly teamId={teamId} />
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
