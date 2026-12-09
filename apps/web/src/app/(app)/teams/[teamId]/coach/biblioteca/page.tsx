"use client"

import { useCoachGuard } from "@/lib/use-coach-guard"
import { Suspense, use } from "react"
import { CoachShell } from "../coach-shell"
import { BibliotecaView } from "./biblioteca-view"

// Biblioteca de plantillas  si no es coach, a Rutinas.
export default function BibliotecaPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
      <CoachOnly teamId={teamId} />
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
