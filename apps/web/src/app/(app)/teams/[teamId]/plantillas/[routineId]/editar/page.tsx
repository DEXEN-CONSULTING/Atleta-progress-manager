"use client"

// Editor del entrenamiento (docs/diseno/editor-entrenamientos.md §2.0): fuerza, natación, ciclismo y carrera.
// Sin `?sesion` edita la plantilla; `?sesion=<id>` edita la copia de una sesión asignada y sale al calendario del coach.
// Sin el riel del portal (coach-chrome.tsx): el catálogo es la barra lateral plegable.

import { WorkoutEditor } from "@/components/workout-editor/workout-editor"
import { useSearchParams } from "next/navigation"
import { Suspense, use } from "react"

export default function RoutineEditPage({ params }: { params: Promise<{ teamId: string; routineId: string }> }) {
  const { teamId, routineId } = use(params)
  return (
    <Suspense fallback={null}>
      <EditorRoute teamId={teamId} routineId={routineId} />
    </Suspense>
  )
}

function EditorRoute({ teamId, routineId }: { teamId: string; routineId: string }) {
  const sessionId = useSearchParams().get("sesion")
  return <WorkoutEditor teamId={teamId} routineId={routineId} sessionId={sessionId} />
}
