"use client"

import { use } from "react"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { CoachShell } from "../coach/coach-shell"
import { AtletasView } from "./atletas-view"

// Directorio de atletas del coach. Sin gate de `endurance`: funciona en equipos clásicos; lo de resistencia se activa en la vista.
export default function AtletasPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  const isCoach = useCoachGuard(teamId)
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} title="Atletas">
      <AtletasView teamId={teamId} />
    </CoachShell>
  )
}
