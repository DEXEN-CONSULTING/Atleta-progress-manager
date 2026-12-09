"use client"

// Vista previa de un entrenamiento (docs/diseno/editor-entrenamientos.md §2.0.1): solo lectura, las cuatro disciplinas.
// Encabezado con Editar / Asignar / ⋯, línea de uso, resumen y el contenido con las mismas piezas del editor en
// modo `readOnly` (perfil sin asas, línea de tiempo sin arrastre ni menús; las tarjetas se abren con su detalle).
// Tecla `E` abre el editor (solo coach, y no si el foco está en un campo).

import "@/app/(app)/teams/[teamId]/coach/coach-ui.css"
import "./editor.css"
import { Button } from "@/components/coach-ui/button"
import { DetailHeader } from "@/components/coach-ui/detail-header"
import { useConfirm } from "@/components/coach-ui/confirm-dialog"
import { MenuButton } from "@/components/coach-ui/menu"
import { Skeleton } from "@/components/coach-ui/skeleton"
import { toast, ToastHost } from "@/components/coach-ui/toast"
import { libraryUrl } from "@/app/(app)/teams/[teamId]/coach/biblioteca/last-url"
import { sentence } from "@/components/workout-ui/workout-logic"
import { useCoachPortal } from "@/lib/coach-portal"
import { isEndurance } from "@/lib/discipline"
import { disciplineLabel } from "@/lib/endurance-format"
import { useFeature } from "@/lib/features"
import { KIND_LABEL, type RoutineKind } from "@/lib/routine-kinds"
import { trpc } from "@/lib/trpc/client"
import { isTypingTarget, routineEditHref } from "@/lib/workout-routes"
import type { EnduranceContent, RoutineContent } from "@atleta/db/schema"
import { DEFAULT_ZONE_COUNT } from "@atleta/endurance"
import { CopyIcon, DumbbellIcon, PencilIcon, Trash2Icon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { FlowDnd } from "./dnd"
import { EnduranceFlow } from "./endurance-flow"
import { EnduranceProfile } from "./endurance-profile"
import { toggledSet } from "./readonly-logic"
import { StrengthFlow, type ExerciseInfo } from "./strength-flow"
import { StrengthSummary } from "./strength-summary"
import { UsageLine } from "./usage-line"

const EMPTY_STRENGTH: RoutineContent = { v: 1, items: [] }
const none = () => {}
const noneNode = () => null
const noIds = new Set<string>()
type Discipline = "strength" | "swim" | "bike" | "run"
type Info = Record<string, { name: string; youtubeVideoId: string | null; videoOrientation: "horizontal" | "vertical"; zone: ExerciseInfo["zone"] }>

export function WorkoutPreview({ teamId, routineId }: { teamId: string; routineId: string }) {
  const portal = useCoachPortal(teamId)
  const inner = <PreviewInner teamId={teamId} routineId={routineId} portal={portal.active} />
  // Fuera del portal (cascarón clásico) no hay `.coach-ui` ni avisos: se montan aquí
  if (portal.loading || portal.active) return inner
  return <div className="coach-ui we-classic">{inner}<ToastHost /></div>
}

function PreviewInner({ teamId, routineId, portal }: { teamId: string; routineId: string; portal: boolean }) {
  const router = useRouter()
  const utils = trpc.useUtils()
  const backUrl = portal ? libraryUrl(teamId, "entrenamientos") : `/teams/${teamId}/plantillas`
  const editUrl = routineEditHref(teamId, routineId)

  const teamsQ = trpc.teams.list.useQuery()
  const membership = teamsQ.data?.find((t) => t.team.id === teamId)
  const isCoach = membership?.role === "coach"
  const routineQ = trpc.routines.get.useQuery({ id: routineId }, { retry: false })
  const routine = routineQ.data
  const enduranceOn = useFeature("endurance")
  const discipline: Discipline | null = routine ? ((isEndurance(routine) ? (routine.discipline === "strength" ? "swim" : routine.discipline) : "strength") as Discipline) : null
  const strength = discipline === "strength"
  const modelQ = trpc.loadModel.get.useQuery({ teamId }, { enabled: enduranceOn && !strength && !!routine, retry: false })
  const zoneCount = (modelQ.data?.model as { zoneCount?: number } | null | undefined)?.zoneCount ?? DEFAULT_ZONE_COUNT

  const { confirm, node: confirmNode } = useConfirm()
  const duplicate = trpc.routines.duplicate.useMutation()
  const archive = trpc.routines.archive.useMutation()

  // Tecla E: abre el editor (solo coach; se ignora si el foco está en un campo o hay un diálogo o menú abierto)
  useEffect(() => {
    if (!isCoach) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "e" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return
      const target = e.target as HTMLElement | null
      if (isTypingTarget(target) || isTypingTarget(document.activeElement as HTMLElement | null)) return
      if (target?.closest?.('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      e.preventDefault()
      router.push(editUrl)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isCoach, router, editUrl])

  // Varias tarjetas pueden estar abiertas a la vez
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(noIds)
  const onToggle = useCallback((id: string) => setOpenIds((s) => toggledSet(s, id)), [])

  const info = useMemo(() => (routine?.exerciseInfo ?? {}) as Info, [routine])
  const infoFor = useCallback((id: string): ExerciseInfo => info[id] ?? { name: "Ejercicio", youtubeVideoId: null, videoOrientation: "horizontal", zone: null }, [info])
  const zoneOf = useCallback((id: string) => infoFor(id).zone, [infoFor])

  if (routineQ.isError) {
    return (
      <div className="we-state">
        <div className="we-empty">
          <h2>No encontramos este entrenamiento</h2>
          <p>Puede que se haya eliminado o que no tengas acceso a él.</p>
          <Button variant="secondary" href={backUrl}>Volver a la Biblioteca</Button>
        </div>
      </div>
    )
  }
  if (!routine || !discipline || teamsQ.data === undefined) {
    return (
      <div className="wp-skel" aria-busy="true" aria-label="Cargando entrenamiento">
        <Skeleton width="30%" height={14} />
        <Skeleton width="55%" height={40} />
        <Skeleton height={72} radius={16} />
        {[0, 1, 2].map((i) => <Skeleton key={i} height={76} radius={16} />)}
      </div>
    )
  }

  const name = sentence(routine.name)
  const kind = (routine.kind ?? "main") as RoutineKind
  const isEvaluation = routine.category === "evaluation"
  const strengthContent = (routine.content as RoutineContent | null) ?? EMPTY_STRENGTH
  const endurance = strength ? null : ((routine.endurance as EnduranceContent | null) ?? { v: 2, format: "endurance", discipline: discipline as EnduranceContent["discipline"], steps: [] } satisfies EnduranceContent)
  const empty = strength ? strengthContent.items.length === 0 : (endurance?.steps.length ?? 0) === 0

  async function onDuplicate() {
    const copy = await duplicate.mutateAsync({ id: routineId })
    await utils.routines.list.invalidate()
    toast("Entrenamiento duplicado")
    router.push(routineEditHref(teamId, copy.id))
  }
  // Eliminar = archivar (mismo diálogo y mensaje que la Biblioteca); Deshacer lo restaura
  async function onDelete() {
    const ok = await confirm({
      title: `¿Eliminar «${name}»?`,
      body: "Sale de tu biblioteca y ya no se podrá asignar.",
      note: "Lo ya asignado a atletas no cambia.",
      confirmLabel: "Eliminar entrenamiento",
    })
    if (!ok) return
    try {
      await archive.mutateAsync({ id: routineId })
      await utils.routines.list.invalidate()
      void utils.routines.page.invalidate({ teamId })
      toast(`«${name}» eliminado`, { action: { label: "Deshacer", onClick: () => { archive.mutate({ id: routineId, archived: false }, { onSuccess: () => { void utils.routines.list.invalidate(); void utils.routines.page.invalidate({ teamId }) } }) } } })
      router.push(backUrl)
    } catch { toast("No se pudo eliminar el entrenamiento", { tone: "error" }) }
  }

  const tags = (
    <>
      <span className="we-tag"><i aria-hidden />{disciplineLabel(discipline)}</span>
      {isEvaluation ? <span className="we-tag">Evaluación</span> : <span className="we-tag">{KIND_LABEL[kind]}</span>}
    </>
  )
  const actions = isCoach ? (
    <>
      <Button href={editUrl}><PencilIcon aria-hidden />Editar</Button>
      <Button variant="secondary" href={`/teams/${teamId}/sesiones/new?routineId=${routineId}`}>Asignar</Button>
      <MenuButton label="Más acciones" items={[
        { label: "Duplicar", icon: <CopyIcon />, onSelect: () => { void onDuplicate() } },
        "sep",
        { label: "Eliminar", icon: <Trash2Icon />, danger: true, onSelect: () => { void onDelete() } },
      ]} />
    </>
  ) : null

  return (
    <div className="we-scope wp-page" data-disc={discipline}>
      <DetailHeader crumbs={[{ label: membership?.team.name ?? "Equipo" }, { label: "Biblioteca", href: backUrl }]} title={<span className="we-title-ro">{name}</span>} tags={tags} actions={actions} />
      {isCoach && <UsageLine teamId={teamId} routineId={routineId} />}

      {empty ? (
        <section className="wp-empty">
          <DumbbellIcon aria-hidden />
          <p>Este entrenamiento aún no tiene contenido.</p>
          {isCoach && <Button href={editUrl}>Agregar contenido</Button>}
        </section>
      ) : (
        <FlowDnd onDropAt={none} overlay={noneNode} disabled>
          {strength ? (
            <>
              <StrengthSummary content={strengthContent} zoneOf={zoneOf} />
              <StrengthFlow content={strengthContent} mutate={none} infoFor={infoFor} isEvaluation={isEvaluation} readOnly compact={false}
                openId={null} setOpenId={none} openIds={openIds} onToggle={onToggle} onPreview={none} onRemove={none} onReplace={none} newId={() => ""}
                exercises={[]} routineName={name} onAddBlock={none} onRestChange={none} errorIds={noIds as Set<string>} />
            </>
          ) : endurance && (
            <>
              <EnduranceProfile content={endurance} zoneCount={zoneCount} openId={null} readOnly compact={false} onChangeStep={none} onEnvironment={none} />
              <EnduranceFlow content={endurance} mutate={none} zoneCount={zoneCount} readOnly compact={false} openId={null} setOpenId={none}
                openIds={openIds} onToggle={onToggle} onRemove={none} newId={() => ""} errorIds={noIds as Set<string>} addBar={null} />
            </>
          )}
        </FlowDnd>
      )}
      {confirmNode}
    </div>
  )
}
