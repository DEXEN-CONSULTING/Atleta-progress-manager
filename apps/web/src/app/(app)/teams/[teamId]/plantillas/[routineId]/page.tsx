"use client"

// Entrenamiento: vista previa de solo lectura, para fuerza, natación, ciclismo y carrera (docs/diseno/editor-entrenamientos.md §2.0).
// El editor vive en `./editar`. La ruta vieja con `?sesion=<id>` redirige (replace) a `./editar?sesion=<id>` para no romper enlaces.

import { WorkoutPreview } from "@/components/workout-editor/workout-preview"
import { Skeleton } from "@/components/coach-ui/skeleton"
import { legacySessionRedirect } from "@/lib/workout-routes"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, use, useEffect } from "react"

export default function RoutinePage({ params }: { params: Promise<{ teamId: string; routineId: string }> }) {
  const { teamId, routineId } = use(params)
  return (
    <Suspense fallback={null}>
      <PreviewRoute teamId={teamId} routineId={routineId} />
    </Suspense>
  )
}

function PreviewRoute({ teamId, routineId }: { teamId: string; routineId: string }) {
  const router = useRouter()
  const redirectTo = legacySessionRedirect(teamId, routineId, useSearchParams().get("sesion"))
  useEffect(() => { if (redirectTo) router.replace(redirectTo) }, [redirectTo, router])
  if (redirectTo) return <div style={{ padding: 32 }} aria-busy="true"><Skeleton width="45%" height={40} /></div>
  return <WorkoutPreview teamId={teamId} routineId={routineId} />
}
