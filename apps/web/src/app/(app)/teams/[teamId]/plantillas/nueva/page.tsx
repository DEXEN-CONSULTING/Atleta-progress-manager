"use client"

// Crear entrenamiento (diseño del coach): nombre, tipo (con evaluaciones activas) y momento del día. Al crear abre
// el editor reemplazando esta pantalla, así que "Salir" del editor vuelve a donde se pulsó "Crear" (la Biblioteca).

import { routineEditHref } from "@/lib/workout-routes"
import { Button } from "@/components/coach-ui"
import { BackLink, useSmartBack } from "@/components/workout-ui/smart-back"
import { WorkoutPage } from "@/components/workout-ui/workout-page"
import { useCoachPortal } from "@/lib/coach-portal"
import { useFeature } from "@/lib/features"
import { KIND_LABEL, ROUTINE_KINDS, type RoutineKind } from "@/lib/routine-kinds"
import type { RoutineCategory } from "@/lib/routine-types"
import { trpc } from "@/lib/trpc/client"
import { ClipboardCheckIcon, DumbbellIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { Suspense, use, useState, type FormEvent } from "react"
import { libraryUrl } from "../../coach/biblioteca/last-url"

const KIND_HINT: Record<RoutineKind, string> = {
  warmup: "Va antes del principal del día.",
  main: "La parte central del día.",
  recovery: "Va después del principal del día.",
}

export default function NuevaPlantillaPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
    <Suspense fallback={null}>
      <NuevoEntrenamiento teamId={teamId} />
    </Suspense>
  )
}

function NuevoEntrenamiento({ teamId }: { teamId: string }) {
  const router = useRouter()
  const portal = useCoachPortal(teamId)
  const fallback = portal.active ? libraryUrl(teamId, "entrenamientos") : `/teams/${teamId}/plantillas`
  const { goBack } = useSmartBack(fallback)
  const hasEvaluation = useFeature("evaluation")

  const [name, setName] = useState("")
  const [category, setCategory] = useState<RoutineCategory>("training")
  const [kind, setKind] = useState<RoutineKind>("main")

  const create = trpc.routines.create.useMutation({
    onSuccess: (r) => router.replace(routineEditHref(teamId, r.id)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const cat = hasEvaluation ? category : "training"
    create.mutate({ teamId, name: name.trim().toLowerCase(), category: cat, ...(cat === "training" ? { kind } : {}) })
  }

  return (
    // El campo no se enfoca solo: en móvil abriría el teclado y taparía la vista
    <WorkoutPage narrow>
      <BackLink fallback={fallback} />
      <header className="wu-head">
        <div className="wu-head-text">
          <p className="cu-eyebrow">Biblioteca</p>
          <h1 className="cu-title">Nuevo entrenamiento</h1>
        </div>
      </header>

      <form onSubmit={submit} data-tour="new-form" className="wu-card wu-stack nw-form">
        <div className="wu-field">
          <label htmlFor="new-template-name" className="wu-label">Nombre</label>
          <input
            id="new-template-name"
            className="wu-input wu-input-big"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej.: Fuerza máxima de tren inferior"
            autoComplete="off"
          />
        </div>

        {hasEvaluation && (
          <div className="wu-field" data-tour-block>
            <span className="wu-label" id="nw-type">Tipo</span>
            <div className="wu-seg wu-seg-full" role="radiogroup" aria-labelledby="nw-type">
              <button type="button" role="radio" aria-checked={category === "training"} onClick={() => setCategory("training")}><DumbbellIcon aria-hidden />Entrenamiento</button>
              <button type="button" role="radio" aria-checked={category === "evaluation"} onClick={() => setCategory("evaluation")}><ClipboardCheckIcon aria-hidden />Evaluación</button>
            </div>
            <p className="wu-hint">{category === "evaluation" ? "Para medir el RM: series al porcentaje del RM, una sola vez por atleta." : "Ejercicios y circuitos con series, carga y descansos."}</p>
          </div>
        )}

        {(!hasEvaluation || category === "training") && (
          <div className="wu-field">
            <span className="wu-label" id="nw-kind">Momento del día</span>
            <div className="wu-seg wu-seg-full" role="radiogroup" aria-labelledby="nw-kind">
              {ROUTINE_KINDS.map((k) => (
                <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>
              ))}
            </div>
            <p className="wu-hint">{KIND_HINT[kind]}</p>
          </div>
        )}

        {create.isError && <p className="wu-err" role="alert">No se pudo crear el entrenamiento. Inténtalo de nuevo.</p>}

        <div className="wu-row nw-actions">
          <Button variant="secondary" onClick={goBack}>Cancelar</Button>
          <Button type="submit" disabled={create.isPending || !name.trim()}>{create.isPending ? "Creando…" : "Crear y agregar ejercicios"}</Button>
        </div>
      </form>
    </WorkoutPage>
  )
}
