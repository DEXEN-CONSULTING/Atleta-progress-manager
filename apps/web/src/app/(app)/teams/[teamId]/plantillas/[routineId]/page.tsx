"use client"

// Entrenamiento (plantilla): fuerza → editor; natación, ciclismo y carrera → ficha de solo lectura (no se editan
// en la web). Ambos en el diseño del coach; "Volver" regresa a donde estaba la persona (Biblioteca por defecto).

import { Button, Skeleton } from "@/components/coach-ui"
import { FichaSesion } from "@/components/coach-ui/ficha-sesion/ficha-sesion"
import { EnduranceReadOnly } from "@/components/endurance-readonly"
import { BackLink } from "@/components/workout-ui/smart-back"
import { WorkoutPage } from "@/components/workout-ui/workout-page"
import { sentence } from "@/components/workout-ui/workout-logic"
import { useCoachPortal } from "@/lib/coach-portal"
import { isEndurance } from "@/lib/discipline"
import { disciplineLabel } from "@/lib/endurance-format"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import type { EnduranceContent } from "@atleta/db/schema"
import { useSearchParams } from "next/navigation"
import { Suspense, use } from "react"
import { StrengthEditor } from "./editor/strength-editor"
import { libraryUrl } from "../../coach/biblioteca/last-url"

export default function RoutinePage({ params }: { params: Promise<{ teamId: string; routineId: string }> }) {
  const { teamId, routineId } = use(params)
  return (
    <Suspense fallback={null}>
      <RoutineRouter teamId={teamId} routineId={routineId} />
    </Suspense>
  )
}

function RoutineRouter({ teamId, routineId }: { teamId: string; routineId: string }) {
  const portal = useCoachPortal(teamId)
  // `?sesion=<id>`: se edita la copia de una sesión asignada (no la plantilla); se sale al calendario del coach
  const sessionId = useSearchParams().get("sesion")
  const fallback = sessionId
    ? `/teams/${teamId}/coach/calendario`
    : portal.active ? libraryUrl(teamId, "entrenamientos") : `/teams/${teamId}/plantillas`
  const q = trpc.routines.get.useQuery({ id: routineId }, { retry: false })
  const fichaOn = useFeature("coach_dashboard")
  const data = q.data

  if (q.isError) {
    return (
      <WorkoutPage narrow>
        <BackLink fallback={fallback} />
        <div className="wu-empty">
          <strong>No encontramos este entrenamiento</strong>
          <span>Puede que se haya archivado o que no tengas acceso a él.</span>
          <Button variant="secondary" href={fallback}>Ir a la biblioteca</Button>
        </div>
      </WorkoutPage>
    )
  }
  if (!data) {
    return (
      <WorkoutPage>
        <BackLink fallback={fallback} />
        <div className="wu-stack" aria-busy="true" aria-label="Cargando entrenamiento">
          <Skeleton width="55%" height={40} />
          {[0, 1, 2].map((i) => <Skeleton key={i} height={76} radius={16} />)}
        </div>
      </WorkoutPage>
    )
  }
  if (isEndurance(data)) {
    return (
      <WorkoutPage>
        <BackLink fallback={fallback} />
        <header className="wu-head">
          <div className="wu-head-text">
            <p className="cu-eyebrow">Entrenamiento de {disciplineLabel(data.discipline).toLowerCase()}</p>
            <h1 className="cu-title">{sentence(data.name)}</h1>
          </div>
          <div className="wu-head-actions">
            <Button href={`/teams/${teamId}/sesiones/new?routineId=${routineId}`}>Asignar</Button>
          </div>
        </header>
        {fichaOn
          ? <FichaSesion discipline={data.discipline} endurance={data.endurance as EnduranceContent | null} estimate={data.estimate} />
          : <div className="wu-card"><EnduranceReadOnly name={sentence(data.name)} discipline={data.discipline} lines={data.lines} estimate={data.estimate} environment={data.endurance?.environment} /></div>}
      </WorkoutPage>
    )
  }
  return <StrengthEditor teamId={teamId} routineId={routineId} sessionId={sessionId} fallback={fallback} />
}
