"use client"

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { use, useState } from "react"
import { CoachShell } from "../coach-shell"
import { SemanaEquipo } from "../temporada/semana-equipo"
import "../temporada/temporada.css"

// Calendario del equipo (flag `coach_dashboard`). Provisional: muestra la "Semana del equipo";
// la fase 2 lo reemplaza por el calendario completo.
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
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  if (!isCoach) return null
  return (
    <CoachShell teamId={teamId} title="Calendario">
      <div className="te-page">
        <SemanaEquipo teamId={teamId} today={today} />
      </div>
    </CoachShell>
  )
}
