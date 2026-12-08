"use client"

// Entrenamiento: una sola vista que es el editor, para fuerza, natación, ciclismo y carrera (docs/diseno/editor-entrenamientos.md).
// `?sesion=<id>` edita la copia de una sesión asignada (no la plantilla) y se sale al calendario del coach.

import { WorkoutEditor } from "@/components/workout-editor/workout-editor"
import { useSearchParams } from "next/navigation"
import { Suspense, use } from "react"

export default function RoutinePage({ params }: { params: Promise<{ teamId: string; routineId: string }> }) {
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
