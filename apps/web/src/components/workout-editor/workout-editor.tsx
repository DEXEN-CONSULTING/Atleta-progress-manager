"use client"

// Editor de entrenamientos unificado (docs/diseno/editor-entrenamientos.md): una sola pantalla para fuerza, natación,
// ciclismo y carrera. Modo plantilla (Biblioteca) y modo asignado (`?sesion=<id>`, la copia de una sesión). Todo se
// edita sobre un borrador en memoria y se guarda con "Guardar" (Ctrl/⌘+S); salir con cambios pregunta qué hacer.
// Plantilla y copia no se sincronizan nunca (§2.1): cada modo escribe solo lo suyo.

import "@/app/(app)/teams/[teamId]/coach/coach-ui.css"
import "./editor.css"
import { Button } from "@/components/coach-ui/button"
import { DetailHeader, InlineTitle, SaveStatus } from "@/components/coach-ui/detail-header"
import { useConfirm } from "@/components/coach-ui/confirm-dialog"
import { MenuButton } from "@/components/coach-ui/menu"
import { Skeleton } from "@/components/coach-ui/skeleton"
import { toast, ToastHost } from "@/components/coach-ui/toast"
import { useUnsavedGuard } from "@/components/coach-ui/use-unsaved-guard"
import { validateContent } from "@/app/(app)/teams/[teamId]/coach/constructor/endurance-logic"
import { libraryUrl } from "@/app/(app)/teams/[teamId]/coach/biblioteca/last-url"
import { sentence } from "@/components/workout-ui/workout-logic"
import { useCoachPortal } from "@/lib/coach-portal"
import { isEndurance } from "@/lib/discipline"
import { disciplineLabel } from "@/lib/endurance-format"
import { useFeature } from "@/lib/features"
import { KIND_LABEL, ROUTINE_KINDS, type RoutineKind } from "@/lib/routine-kinds"
import { usePublishTourSignal } from "@/lib/tour-signals"
import { routineEditHref, routinePreviewHref } from "@/lib/workout-routes"
import { trpc } from "@/lib/trpc/client"
import type { EnduranceContent, RoutineContent } from "@atleta/db/schema"
import { DEFAULT_ZONE_COUNT } from "@atleta/endurance"
import { ArchiveIcon, CheckIcon, ChevronDownIcon, CopyIcon, UserPlusIcon, UserRoundIcon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { EnduranceWorkspace } from "./endurance-workspace"
import { strengthIssues } from "./flow-logic"
import { StrengthWorkspace } from "./strength-workspace"
import type { ExerciseInfo } from "./strength-flow"
import { UsageLine } from "./usage-line"

const EMPTY_STRENGTH: RoutineContent = { v: 1, items: [] }
type Discipline = "strength" | "swim" | "bike" | "run"

export function WorkoutEditor({ teamId, routineId, sessionId = null }: { teamId: string; routineId: string; sessionId?: string | null }) {
  const portal = useCoachPortal(teamId)
  const inner = <EditorInner teamId={teamId} routineId={routineId} sessionId={sessionId} portal={portal.active} />
  // Fuera del portal (cascarón clásico) no hay `.coach-ui` ni avisos: se montan aquí
  if (portal.loading || portal.active) return inner
  return <div className="coach-ui we-classic">{inner}<ToastHost /></div>
}

function EditorInner({ teamId, routineId, sessionId, portal }: { teamId: string; routineId: string; sessionId: string | null; portal: boolean }) {
  const router = useRouter()
  const utils = trpc.useUtils()
  const sessionMode = !!sessionId
  const calendarUrl = `/teams/${teamId}/coach/calendario`
  const backUrl = sessionMode ? calendarUrl : portal ? libraryUrl(teamId, "entrenamientos") : `/teams/${teamId}/plantillas`
  // Salir del editor: a la vista previa del entrenamiento, o al calendario en modo asignado
  const exitUrl = sessionMode ? calendarUrl : routinePreviewHref(teamId, routineId)

  const teamsQ = trpc.teams.list.useQuery()
  const membership = teamsQ.data?.find((t) => t.team.id === teamId)
  const isCoach = membership?.role === "coach"
  const templateQ = trpc.routines.get.useQuery({ id: routineId }, { retry: false })
  const sessionQ = trpc.sessions.get.useQuery({ id: sessionId ?? "" }, { retry: false, enabled: sessionMode })
  const routine = templateQ.data
  const session = sessionQ.data
  const enduranceOn = useFeature("endurance")
  const aiTweaks = useFeature("ai_routine_tweaks")
  const discipline: Discipline | null = routine ? ((isEndurance(routine) ? (routine.discipline === "strength" ? "swim" : routine.discipline) : "strength") as Discipline) : null
  const strength = discipline === "strength"
  const modelQ = trpc.loadModel.get.useQuery({ teamId }, { enabled: enduranceOn && !strength, retry: false })
  const zoneCount = (modelQ.data?.model as { zoneCount?: number } | null | undefined)?.zoneCount ?? DEFAULT_ZONE_COUNT
  const catalogQ = trpc.exercises.list.useQuery({ teamId }, { enabled: strength })
  const aiQ = trpc.routines.aiAvailable.useQuery({ teamId }, { enabled: strength && isCoach && !sessionMode })

  // ── Contenido base (lo guardado) y borrador ────────────────────────────────
  const baseStrength: RoutineContent | undefined = sessionMode ? (session ? (session.content as RoutineContent | null) ?? EMPTY_STRENGTH : undefined) : routine?.content
  const baseEndurance: EnduranceContent | undefined = !routine || strength ? undefined
    : (sessionMode ? (session ? (session.endurance as EnduranceContent | null) : undefined) : (routine.endurance as EnduranceContent | null)) ?? { v: 2, format: "endurance", discipline: discipline as EnduranceContent["discipline"], steps: [] }
  const [draft, setDraft] = useState<RoutineContent | EnduranceContent | null>(null)
  const [justSaved, setJustSaved] = useState(false)
  const [conflict, setConflict] = useState(false)
  const dirty = draft !== null
  const strengthContent = (draft && "items" in draft ? draft : baseStrength) ?? EMPTY_STRENGTH
  const enduranceContent = (draft && "steps" in draft ? draft : baseEndurance) as EnduranceContent | undefined
  const onChange = useCallback((next: RoutineContent | EnduranceContent) => { setDraft(next); setJustSaved(false) }, [])

  // ── Estado de edición ──────────────────────────────────────────────────────
  const athlete = session?.athletes?.[0]
  const sessionReason = useMemo(() => {
    if (!sessionMode || !session) return null
    if (session.routineCategory === "evaluation") return "Las evaluaciones asignadas no se editan."
    if (session.status === "completed") return "Esta sesión ya se completó, por eso no se puede editar."
    if (session.status === "cancelled") return "Esta sesión se canceló, por eso no se puede editar."
    if (athlete && athlete.status !== "scheduled") return athlete.status === "completed" ? "Esta sesión ya se completó, por eso no se puede editar." : "El atleta ya empezó esta sesión, por eso no se puede editar."
    return null
  }, [sessionMode, session, athlete])
  const readOnly = !isCoach || sessionReason !== null
  // Un atleta solo ve la vista previa: si entra al editor, se le lleva allí (§2.0)
  const notCoach = teamsQ.data !== undefined && !isCoach
  useEffect(() => { if (notCoach) router.replace(routinePreviewHref(teamId, routineId)) }, [notCoach, router, teamId, routineId])
  const isEvaluation = !sessionMode && routine?.category === "evaluation"

  // ── Validación ─────────────────────────────────────────────────────────────
  const strengthProblems = useMemo(() => (strength ? strengthIssues(strengthContent) : []), [strength, strengthContent])
  const enduranceValidation = useMemo(() => (!strength && enduranceContent ? validateContent(enduranceContent) : null), [strength, enduranceContent])
  const issues = enduranceValidation && !enduranceValidation.ok ? enduranceValidation.issues : []
  const valid = strength ? strengthProblems.length === 0 : issues.length === 0

  // ── Guardar ────────────────────────────────────────────────────────────────
  const saveTemplate = trpc.routines.updateContent.useMutation()
  const saveSession = trpc.sessions.updateContent.useMutation()
  const rename = trpc.routines.rename.useMutation()
  const saving = saveTemplate.isPending || saveSession.isPending
  const saveError = (sessionMode ? saveSession.error : saveTemplate.error)
  const canSave = !readOnly && dirty && valid && !saving && !!routine

  const doSave = useCallback(async (): Promise<boolean> => {
    if (!canSave || !routine || !draft) return false
    setConflict(false)
    try {
      if (sessionMode && sessionId) {
        await saveSession.mutateAsync({ id: sessionId, content: draft as RoutineContent })
        await Promise.all([utils.sessions.invalidate(), utils.routines.get.invalidate({ id: routineId })])
        setDraft(null)
        toast(`Sesión de ${(athlete?.athleteName ?? "").split(" ")[0] || "atleta"} actualizada`)
        router.push(calendarUrl)
      } else {
        await saveTemplate.mutateAsync({ id: routineId, content: draft as RoutineContent, expectedUpdatedAt: String(routine.updatedAt) })
        await Promise.all([utils.routines.get.invalidate({ id: routineId }), utils.routines.list.invalidate()])
        setDraft(null)
        setJustSaved(true)
      }
      return true
    } catch (e) {
      if ((e as { data?: { code?: string } }).data?.code === "CONFLICT") setConflict(true)
      return false
    }
  }, [canSave, routine, draft, sessionMode, sessionId, saveSession, saveTemplate, utils, routineId, athlete, router, calendarUrl])

  const { guard, node: guardNode } = useUnsavedGuard(dirty, { label: routine ? sentence(routine.name) : undefined, onSave: doSave, canSave: valid })
  const { confirm, node: confirmNode } = useConfirm()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (canSave) void doSave() }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [canSave, doSave])

  // Al tutorial: cuántos ejercicios hay (no mientras se guarda: ahí el contenido se ve vacío un instante)
  const exerciseCount = strengthContent.items.reduce((n, i) => n + (i.type === "exercise" ? 1 : i.exercises.length), 0)
  usePublishTourSignal("editor.exercises", strength && routine && !saving ? exerciseCount : undefined)

  const reload = async () => {
    setDraft(null)
    setConflict(false)
    await Promise.all([templateQ.refetch(), sessionMode ? sessionQ.refetch() : Promise.resolve()])
  }

  // ── Acciones del encabezado ────────────────────────────────────────────────
  const duplicate = trpc.routines.duplicate.useMutation()
  const archive = trpc.routines.archive.useMutation()
  const refreshRoutine = () => Promise.all([utils.routines.get.invalidate({ id: routineId }), utils.routines.list.invalidate()])

  async function onDuplicate() {
    if (!routine) return
    const copy = await duplicate.mutateAsync({ id: routineId })
    await utils.routines.list.invalidate()
    toast("Entrenamiento duplicado")
    router.push(routineEditHref(teamId, copy.id))
  }
  async function onArchive() {
    if (!routine) return
    const ok = await confirm({
      title: `¿Archivar «${sentence(routine.name)}»?`,
      body: "Sale de la biblioteca y ya no se puede asignar.",
      note: "Lo ya asignado a atletas no cambia.",
      confirmLabel: "Archivar entrenamiento",
    })
    if (!ok) return
    await archive.mutateAsync({ id: routineId })
    await utils.routines.list.invalidate()
    toast(`«${sentence(routine.name)}» archivado`, { action: { label: "Deshacer", onClick: () => { archive.mutate({ id: routineId, archived: false }, { onSuccess: () => void utils.routines.list.invalidate() }) } } })
    router.push(backUrl)
  }

  // ── Carga y errores ────────────────────────────────────────────────────────
  const failed = templateQ.isError || (sessionMode && sessionQ.isError)
  if (failed) {
    return (
      <div className="we-state">
        <div className="we-empty">
          <h2>No encontramos este entrenamiento</h2>
          <p>Puede que se haya archivado o que no tengas acceso a él.</p>
          <Button variant="secondary" href={backUrl}>{sessionMode ? "Ir al calendario" : "Ir a la biblioteca"}</Button>
        </div>
      </div>
    )
  }
  const loaded = !!routine && teamsQ.data !== undefined && !notCoach && (!sessionMode || !!session) && (strength ? !!catalogQ.data : true)
  if (!loaded || !discipline) {
    return (
      <div className="we-state" aria-busy="true" aria-label="Cargando entrenamiento">
        <Skeleton width="45%" height={40} />
        {[0, 1, 2].map((i) => <Skeleton key={i} height={76} radius={16} />)}
      </div>
    )
  }

  // ── Encabezado ─────────────────────────────────────────────────────────────
  const teamName = membership?.team.name ?? "Equipo"
  const name = sentence(sessionMode ? (session?.routineName ?? routine.name) : routine.name)
  const kind = (routine.kind ?? "main") as RoutineKind
  const editableName = isCoach && !sessionMode
  const title = editableName
    ? <InlineTitle value={name} label="Nombre del entrenamiento" onSave={(v) => rename.mutate({ id: routineId, name: v.toLowerCase() }, { onSuccess: () => void refreshRoutine() })} />
    : <span className="we-title-ro">{name}</span>
  const tags = (
    <>
      <span className="we-tag"><i aria-hidden />{disciplineLabel(discipline)}</span>
      {sessionMode && <span className="we-chip-copy">Copia</span>}
      {!sessionMode && routine.category === "evaluation" && <span className="we-tag">Evaluación</span>}
      {!sessionMode && routine.category === "training" && (isCoach ? (
        <MenuButton label="Tipo de entrenamiento" className="we-tag" disabled={rename.isPending}
          items={ROUTINE_KINDS.map((k) => ({ label: KIND_LABEL[k], checked: kind === k, onSelect: () => { if (k !== kind) rename.mutate({ id: routineId, kind: k }, { onSuccess: () => void refreshRoutine() }) } }))}>
          {KIND_LABEL[kind]}<ChevronDownIcon aria-hidden />
        </MenuButton>
      ) : <span className="we-tag">{KIND_LABEL[kind]}</span>)}
    </>
  )
  const status = isCoach && !readOnly ? (
    saving ? <SaveStatus state="saving" />
      : saveError && !conflict ? <SaveStatus state="error" onRetry={() => void doSave()} />
      : dirty ? <span className="we-save" data-s="dirty">Sin guardar</span>
      : justSaved ? <span className="we-save" data-s="saved"><CheckIcon aria-hidden />Guardado</span> : null
  ) : null
  const actions = isCoach ? (
    <>
      {!readOnly && (
        <Button variant={sessionMode ? "primary" : "secondary"} data-tour="editor-save" disabled={!canSave} onClick={() => void doSave()}>
          {sessionMode ? "Guardar cambios de la sesión" : "Guardar"}
        </Button>
      )}
      {!sessionMode && (
        <MenuButton label="Más acciones" items={[
          { label: "Asignar", icon: <UserPlusIcon />, onSelect: () => guard(() => router.push(`/teams/${teamId}/sesiones/new?routineId=${routineId}`)) },
          { label: "Duplicar", icon: <CopyIcon />, onSelect: () => guard(() => void onDuplicate()) },
          "sep",
          { label: "Archivar", icon: <ArchiveIcon />, danger: true, onSelect: () => guard(() => void onArchive()) },
        ]} />
      )}
    </>
  ) : null

  const dateText = session?.scheduledDate ? new Date(`${session.scheduledDate}T12:00:00`).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" }) : null
  const header: ReactNode = (
    <>
      {sessionMode && (
        <div className="we-strip" role="note">
          <UserRoundIcon aria-hidden />
          <span>
            <b>Asignado a {athlete?.athleteName ?? "un atleta"}{dateText ? ` · ${dateText}` : ""}.</b>{" "}
            {sessionReason ?? "Estás editando solo esta sesión; el entrenamiento de la biblioteca no cambia."}
            {sessionReason && " El entrenamiento de la biblioteca no cambia."}
          </span>
          <Link href={routinePreviewHref(teamId, routineId)}>Ver original</Link>
        </div>
      )}
      <DetailHeader crumbs={[{ label: teamName }, { label: sessionMode ? "Calendario" : "Biblioteca", href: backUrl }]} title={title} tags={tags} status={status} actions={actions} />
      {!sessionMode && isCoach && <UsageLine teamId={teamId} routineId={routineId} />}
      {conflict && (
        <div className="we-conflict" role="alert">
          {sessionMode ? "La sesión cambió desde que la abriste." : "Este entrenamiento cambió desde que lo abriste."} Tus cambios no se guardaron.
          <button type="button" onClick={() => void reload()}>Volver a cargar</button>
        </div>
      )}
      {saveError && !conflict && <p className="we-conflict" role="alert">No se pudo guardar. {saveError.message}</p>}
    </>
  )

  const onExit = () => guard(() => router.push(exitUrl))
  const info = (routine.exerciseInfo ?? {}) as Record<string, { name: string; youtubeVideoId: string | null; videoOrientation: "horizontal" | "vertical"; zone: ExerciseInfo["zone"] }>

  return (
    <div className="we-scope" data-disc={discipline}>
      {strength ? (
        <StrengthWorkspace
          teamId={teamId} routineName={name} content={strengthContent} onChange={onChange} serverInfo={info} catalog={catalogQ.data ?? []}
          isEvaluation={!!isEvaluation} readOnly={readOnly} header={header} onExit={onExit}
          ai={!sessionMode && !readOnly ? { generator: !!aiQ.data, tweaks: aiTweaks && !!aiQ.data } : undefined}
          footer={strengthProblems.length > 0 ? <ul className="we-issues" role="alert">{strengthProblems.map((p) => <li key={p}>{p}</li>)}</ul> : undefined}
        />
      ) : enduranceContent && (
        <EnduranceWorkspace teamId={teamId} content={enduranceContent} onChange={onChange} zoneCount={zoneCount} readOnly={readOnly} header={header} onExit={onExit} issues={issues} />
      )}
      {guardNode}
      {confirmNode}
    </div>
  )
}
