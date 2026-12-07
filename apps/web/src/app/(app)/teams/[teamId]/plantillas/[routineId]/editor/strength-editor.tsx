"use client"

// Editor de entrenamientos de fuerza en el diseño del coach. Todo se edita sobre un borrador en memoria y se
// guarda con "Guardar" (en la cabecera o al salir). Ejercicios sueltos y circuitos con vueltas; series por
// repeticiones o tiempo con carga (peso corporal, RPE, % RM o peso fijo); descanso entre ejercicios; tempo,
// objetivo e indicaciones; reordenar arrastrando (o con subir/bajar); IA para generar o ajustar.
// Salir con cambios sin guardar (botón, "atrás" del navegador o cualquier enlace) pregunta qué hacer.

import { AiRoutineEditor } from "@/components/ai-routine-editor"
import { AiRoutineGenerator, type AiRoutineResult } from "@/components/ai-routine-generator"
import { Button, Skeleton } from "@/components/coach-ui"
import type { PickerExercise } from "@/components/exercise-picker"
import { Dialog } from "@/components/workout-ui/dialog"
import { hasInAppHistory } from "@/components/workout-ui/nav-history"
import { BackLink, useSmartBack } from "@/components/workout-ui/smart-back"
import { WorkoutPage } from "@/components/workout-ui/workout-page"
import { YouTubePlayer } from "@/components/youtube-player"
import { ZoneBar, ZoneLegend } from "@/components/zone-profile"
import { estimateMinutes, type ItemPreview } from "@/lib/ai-routine-diff"
import { deriveBodyZone, zoneProfileFromContent } from "@/lib/body-zones"
import { useFeature } from "@/lib/features"
import { KIND_LABEL, ROUTINE_KINDS, type RoutineKind } from "@/lib/routine-kinds"
import { usePublishTourSignal } from "@/lib/tour-signals"
import { trpc } from "@/lib/trpc/client"
import type { RoutineContent, RoutineExerciseContent, RoutineItemBlock } from "@atleta/db/schema"
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent } from "@dnd-kit/core"
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { RepeatIcon, SparklesIcon, XIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  addBlock, addExercise, addExerciseToBlock, byOrder, containerIdOf, DEFAULT_SUGGESTED_REST_SECONDS, EMPTY_CONTENT, emptyBlockCount, exerciseCount,
  moveDraggedItem, removeItem, shiftBlockExercise, shiftRootItem, updateItem, usedExerciseIds,
} from "./logic"
import { AddExerciseButton, AiPreviewContext, BlockCard, ConfirmContext, DragPreview, ExerciseCard, RestRow, RootDropZone, SortableItem, type ExerciseInfo } from "./parts"
import "./editor.css"

const uuid = () => crypto.randomUUID()
const fallbackInfo: ExerciseInfo = { name: "…", youtubeVideoId: null, videoOrientation: "horizontal", zone: null }

export function StrengthEditor({ teamId, routineId, sessionId = null, fallback }: { teamId: string; routineId: string; sessionId?: string | null; fallback: string }) {
  const router = useRouter()
  const back = useSmartBack(fallback)
  const rootRef = useRef<HTMLDivElement>(null)

  // Con `sessionId` se edita el snapshot de la sesión: el contenido sale de la sesión; nombre, tipo y datos
  // de los ejercicios, de su plantilla de origen (solo lectura aquí, sin IA).
  const templateQ = trpc.routines.get.useQuery({ id: routineId }, { retry: false })
  const sessionQ = trpc.sessions.get.useQuery({ id: sessionId ?? "" }, { retry: false, enabled: !!sessionId })
  const routine = sessionId
    ? (templateQ.data && sessionQ.data ? { ...templateQ.data, content: sessionQ.data.content as RoutineContent } : undefined)
    : templateQ.data
  const routineQ = { isError: templateQ.isError || (!!sessionId && sessionQ.isError), refetch: () => (sessionId ? sessionQ.refetch() : templateQ.refetch()) }
  const { data: catalog } = trpc.exercises.list.useQuery({ teamId })
  const { data: aiAvailableRaw } = trpc.routines.aiAvailable.useQuery({ teamId })
  const aiAvailable = sessionId ? false : aiAvailableRaw
  const aiTweaksEnabled = useFeature("ai_routine_tweaks")
  const updateTemplateContent = trpc.routines.updateContent.useMutation({ onSuccess: () => { void routineQ.refetch() } })
  const updateSessionContent = trpc.sessions.updateContent.useMutation({ onSuccess: () => { void routineQ.refetch() } })
  const updateContent = sessionId ? updateSessionContent : updateTemplateContent
  const renameRoutine = trpc.routines.rename.useMutation({ onSuccess: () => { void routineQ.refetch() } })

  const [localContent, setLocalContent] = useState<RoutineContent | null>(null)
  const [dirty, setDirty] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [name, setName] = useState("")
  const [preview, setPreview] = useState<ExerciseInfo | null>(null)
  const [openExerciseId, setOpenExerciseId] = useState<string | null>(null)
  const [suggestedRest, setSuggestedRest] = useState(DEFAULT_SUGGESTED_REST_SECONDS)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiSummary, setAiSummary] = useState<string | null>(null)
  const [aiPreview, setAiPreview] = useState<Map<string, ItemPreview> | null>(null)
  const [aiFlash, setAiFlash] = useState<Set<string>>(new Set())
  const aiPreviewValue = useMemo(() => ({ preview: aiPreview, flash: aiFlash }), [aiPreview, aiFlash])
  // Salida pendiente de confirmar (con cambios sin guardar) y confirmación de borrado
  const [exitTo, setExitTo] = useState<null | (() => void)>(null)
  const [confirmState, setConfirmState] = useState<{ title: string; body: string; run: () => void } | null>(null)

  useEffect(() => { if (routine) setName(routine.name) }, [routine])

  const content: RoutineContent = localContent ?? routine?.content ?? EMPTY_CONTENT
  const isEvaluation = routine?.category === "evaluation"
  const sorted = byOrder(content.items)
  const emptyBlocks = emptyBlockCount(content)

  // Catálogo como fuente principal; el mapa del servidor cubre ejercicios que ya no se ven en el catálogo
  const info = useMemo<Record<string, ExerciseInfo>>(() => ({
    ...Object.fromEntries(Object.entries(routine?.exerciseInfo ?? {}).map(([id, e]) => [id, { name: e.name, youtubeVideoId: e.youtubeVideoId, videoOrientation: e.videoOrientation, zone: e.zone }])),
    ...Object.fromEntries((catalog ?? []).map((e) => [e.id, { name: e.name, youtubeVideoId: e.youtubeVideoId, videoOrientation: e.videoOrientation, zone: deriveBodyZone(e.muscles) }])),
  }), [routine?.exerciseInfo, catalog])
  const infoFor = useCallback((id: string): ExerciseInfo => info[id] ?? fallbackInfo, [info])
  const zoneProfile = zoneProfileFromContent(content, (id) => info[id]?.zone)
  const minutes = estimateMinutes(content)
  const count = exerciseCount(content)

  // Al tutorial: cuántos ejercicios hay (no mientras se guarda: ahí el contenido se ve vacío un instante)
  usePublishTourSignal("editor.exercises", routine && !updateContent.isPending ? count : undefined)

  const mutate = useCallback((fn: (c: RoutineContent) => RoutineContent) => {
    setLocalContent((prev) => fn(prev ?? routine?.content ?? EMPTY_CONTENT))
    setDirty(true)
    setJustSaved(false)
  }, [routine?.content])

  // ── Guardar y salir ──────────────────────────────────────────────────────
  const dirtyRef = useRef(dirty)
  useEffect(() => { dirtyRef.current = dirty })
  const guardActive = useRef(true)
  // Se mide antes de agregar la guarda del historial (que por sí sola ya deja "algo" detrás)
  const cameFromApp = useRef<boolean | null>(null)
  if (cameFromApp.current === null && typeof window !== "undefined") cameFromApp.current = hasInAppHistory()

  function leave() {
    // Antes de salir se suelta la guarda del historial (si no, el "atrás" volvería a preguntar)
    guardActive.current = false
    if (cameFromApp.current) window.history.go(window.history.state?.routineEditor ? -2 : -1)
    else router.replace(back.href)
  }
  function requestExit(go: () => void = leave) {
    if (dirtyRef.current) setExitTo(() => go)
    else go()
  }
  function save(then?: () => void) {
    if (emptyBlocks > 0) return
    const input = sessionId ? { id: sessionId, content } : { id: routineId, content }
    ;(updateContent.mutate as (i: typeof input, o: { onSuccess: () => void }) => void)(input, {
      onSuccess: () => {
        setLocalContent(null)
        setDirty(false)
        setJustSaved(true)
        dirtyRef.current = false
        then?.()
      },
    })
  }
  function discardAndExit() {
    const go = exitTo
    setLocalContent(null)
    setDirty(false)
    dirtyRef.current = false
    setAiSummary(null)
    setExitTo(null)
    go?.()
  }

  // Cerrar o recargar la pestaña: aviso nativo del navegador
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  // "Atrás" del navegador: una entrada extra en el historial absorbe el primero y, con cambios, pregunta
  const requestExitRef = useRef(requestExit)
  useEffect(() => { requestExitRef.current = requestExit })
  useEffect(() => {
    history.pushState({ ...window.history.state, routineEditor: true }, "", window.location.href)
    function onPopState(e: PopStateEvent) {
      if (!guardActive.current || e.state?.routineEditor) return
      if (!dirtyRef.current) { guardActive.current = false; window.history.back(); return }
      history.pushState({ ...window.history.state, routineEditor: true }, "", window.location.href)
      requestExitRef.current()
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [])

  // Cualquier enlace fuera del editor (menú, logo…) con cambios sin guardar también pregunta
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!a || a.target === "_blank" || rootRef.current?.contains(a)) return
      const url = new URL(a.href, window.location.href)
      if (url.origin !== window.location.origin) return
      e.preventDefault()
      e.stopPropagation()
      const dest = url.pathname + url.search + url.hash
      requestExitRef.current(() => { guardActive.current = false; router.push(dest) })
    }
    document.addEventListener("click", onClick, true)
    return () => document.removeEventListener("click", onClick, true)
  }, [router])

  // ── IA ───────────────────────────────────────────────────────────────────
  function applyAiResult(result: AiRoutineResult) {
    setLocalContent(result.content)
    setDirty(true)
    setAiSummary(result.summary)
    setAiOpen(false)
  }
  function applyAiProposal(proposed: RoutineContent, changedIds: string[]) {
    setLocalContent(proposed)
    setDirty(true)
    setOpenExerciseId(null)
    setAiFlash(new Set(changedIds))
    setTimeout(() => setAiFlash(new Set()), 1800)
  }
  const showAiBar = !!routine && aiTweaksEnabled && !!aiAvailable && !isEvaluation && content.items.length > 0

  // ── Arrastrar y soltar ───────────────────────────────────────────────────
  const [activeDragId, setActiveDragId] = useState<string | null>(null)
  const [overContainerId, setOverContainerId] = useState<string | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { delay: 250, tolerance: 8 } }))
  // Al cruzar de contenedor el ejercicio se mueve en vivo; si se cancela se restaura lo de antes
  const dragSnapshot = useRef<{ content: RoutineContent; dirty: boolean } | null>(null)

  function onDragStart(e: DragStartEvent) {
    setActiveDragId(String(e.active.id))
    dragSnapshot.current = { content, dirty }
  }
  function onDragOver(e: DragOverEvent) {
    if (!e.over) { setOverContainerId(null); return }
    const activeId = String(e.active.id)
    const overId = String(e.over.id)
    const items = byOrder(content.items)
    const from = containerIdOf(items, activeId)
    const to = containerIdOf(items, overId)
    setOverContainerId(to)
    if (!from || !to || from === to) return
    const next = moveDraggedItem(content, activeId, overId)
    if (next !== content) { setLocalContent(next); setDirty(true) }
  }
  function onDragEnd(e: DragEndEvent) {
    setActiveDragId(null)
    setOverContainerId(null)
    dragSnapshot.current = null
    if (!e.over) return
    const activeId = String(e.active.id)
    const overId = String(e.over.id)
    if (activeId !== overId) mutate((c) => moveDraggedItem(c, activeId, overId))
  }
  function onDragCancel() {
    setActiveDragId(null)
    setOverContainerId(null)
    if (dragSnapshot.current) { setLocalContent(dragSnapshot.current.content); setDirty(dragSnapshot.current.dirty) }
    dragSnapshot.current = null
  }

  const toggleExercise = useCallback((id: string) => setOpenExerciseId((prev) => (prev === id ? null : id)), [])
  const confirm = useCallback((title: string, body: string, run: () => void) => setConfirmState({ title, body, run }), [])

  const used = usedExerciseIds(content)
  const available: PickerExercise[] = isEvaluation ? (catalog ?? []).filter((e) => !used.has(e.id)) : (catalog ?? [])

  if (routineQ.isError) {
    return (
      <WorkoutPage narrow>
        <BackLink fallback={fallback} />
        <div className="wu-empty">
          <strong>No encontramos este entrenamiento</strong>
          <span>Puede que se haya archivado o que no tengas acceso a él.</span>
          <Button variant="secondary" href={fallback}>Volver</Button>
        </div>
      </WorkoutPage>
    )
  }

  const saveState = updateContent.isPending ? "Guardando…" : dirty ? "Cambios sin guardar" : justSaved ? "Guardado" : ""

  return (
    <WorkoutPage className="ed-page">
      <div ref={rootRef} className="ed-root" data-ai-bar={showAiBar || undefined}>
        <div className="ed-top">
          <BackLink fallback={fallback} label="Salir" tour="editor-exit" onBack={() => requestExit()} />
          <span className="ed-savestate" data-dirty={dirty || undefined} aria-live="polite">{saveState}</span>
          <button
            type="button"
            className="cu-btn cu-btn-primary"
            data-tour="editor-save"
            disabled={!dirty || updateContent.isPending || emptyBlocks > 0}
            onClick={() => save()}
          >
            {updateContent.isPending ? "Guardando…" : "Guardar"}
          </button>
        </div>
        {(emptyBlocks > 0 && dirty) && <p className="wu-err ed-top-err" role="alert">{emptyBlocks === 1 ? "Hay un circuito vacío" : `Hay ${emptyBlocks} circuitos vacíos`}: agrégale ejercicios o quítalo para poder guardar.</p>}
        {updateContent.isError && !exitTo && <p className="wu-err ed-top-err" role="alert">No se pudo guardar. Inténtalo de nuevo.</p>}

        {!routine ? (
          <div className="wu-stack" aria-busy="true" aria-label="Cargando entrenamiento">
            <Skeleton width="55%" height={40} />
            <Skeleton width={280} height={36} radius={12} />
            {[0, 1, 2].map((i) => <Skeleton key={i} height={76} radius={16} />)}
          </div>
        ) : (
          <>
            <header className="ed-head">
              <p className="cu-eyebrow">{isEvaluation ? "Evaluación" : "Entrenamiento de fuerza"}</p>
              <input
                className="ed-name"
                readOnly={!!sessionId}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => {
                  const t = name.trim()
                  if (!t) { setName(routine.name); return }
                  if (!sessionId && t.toLowerCase() !== routine.name) renameRoutine.mutate({ id: routineId, name: t.toLowerCase() })
                }}
                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur() }}
                aria-label="Nombre del entrenamiento"
              />
              <div className="ed-head-row">
                {routine.category === "training" && !sessionId && (
                  <div className="wu-seg" role="radiogroup" aria-label="Momento del día">
                    {ROUTINE_KINDS.map((k) => (
                      <button
                        key={k} type="button" role="radio"
                        aria-checked={(routine.kind ?? "main") === k}
                        disabled={renameRoutine.isPending}
                        onClick={() => { if (k !== routine.kind) renameRoutine.mutate({ id: routineId, kind: k as RoutineKind }) }}
                      >
                        {KIND_LABEL[k]}
                      </button>
                    ))}
                  </div>
                )}
                <span className="wu-meta">
                  <span>{count} {count === 1 ? "ejercicio" : "ejercicios"}</span>
                  {minutes && <><span className="wu-dot" aria-hidden /><span>≈ {minutes} min</span></>}
                </span>
              </div>
              {zoneProfile.totalSets > 0 && (
                <div className="ed-zones">
                  <ZoneBar profile={zoneProfile} className="h-1.5" />
                  <ZoneLegend profile={zoneProfile} className="mt-1.5" />
                </div>
              )}
            </header>

            {/* IA para arrancar un entrenamiento vacío */}
            {aiAvailable && !isEvaluation && content.items.length === 0 && (aiOpen ? (
              <div className="wu-card"><AiRoutineGenerator teamId={teamId} replacesContent={false} onGenerated={applyAiResult} onClose={() => setAiOpen(false)} /></div>
            ) : (
              <button type="button" className="ed-ai-cta" onClick={() => setAiOpen(true)}><SparklesIcon aria-hidden />Generar con IA</button>
            ))}
            {aiSummary && (
              <div className="ed-ai-summary" role="status">
                <SparklesIcon aria-hidden />
                <div className="wu-grow">
                  <p>{aiSummary}</p>
                  <p className="wu-small">Es una propuesta: ajústala a tu gusto y pulsa <b>Guardar</b> para conservarla.</p>
                </div>
                <button type="button" className="wu-iconbtn" aria-label="Cerrar resumen" onClick={() => setAiSummary(null)}><XIcon /></button>
              </div>
            )}

            <ConfirmContext.Provider value={confirm}>
              <AiPreviewContext.Provider value={aiPreviewValue}>
                <DndContext sensors={sensors} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
                  <RootDropZone>
                    <SortableContext items={sorted.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                      {sorted.map((item, idx) => {
                        const move = (d: -1 | 1) => mutate((c) => shiftRootItem(c, item.id, d))
                        return (
                          <SortableItem key={item.id} id={item.id}>
                            {item.type === "exercise" ? (
                              <>
                                <ExerciseCard
                                  item={item}
                                  label={String(idx + 1)}
                                  isEvaluation={isEvaluation}
                                  info={infoFor(item.exerciseId)}
                                  onPreview={setPreview}
                                  onUpdate={(patch) => mutate((c) => updateItem(c, item.id, patch))}
                                  onRemove={() => mutate((c) => removeItem(c, item.id))}
                                  onMove={move} canUp={idx > 0} canDown={idx < sorted.length - 1}
                                  expanded={openExerciseId === item.id}
                                  onToggle={() => toggleExercise(item.id)}
                                />
                                {!isEvaluation && (
                                  <RestRow
                                    itemId={item.id}
                                    seconds={item.restSeconds}
                                    onAdd={() => mutate((c) => updateItem(c, item.id, { restSeconds: suggestedRest }))}
                                    onChange={(n) => { mutate((c) => updateItem(c, item.id, { restSeconds: n })); setSuggestedRest(n) }}
                                    onClear={() => mutate((c) => updateItem(c, item.id, { restSeconds: undefined }))}
                                  />
                                )}
                              </>
                            ) : (
                              <BlockCard
                                item={item}
                                label={String(idx + 1)}
                                infoFor={infoFor}
                                catalog={catalog ?? []}
                                onPreview={setPreview}
                                onUpdate={(patch: Partial<RoutineItemBlock>) => mutate((c) => updateItem(c, item.id, patch))}
                                onRemove={() => mutate((c) => removeItem(c, item.id))}
                                onMove={move} canUp={idx > 0} canDown={idx < sorted.length - 1}
                                suggestedRest={suggestedRest}
                                onSuggestedRestChange={setSuggestedRest}
                                isDropTarget={activeDragId != null && overContainerId === item.id}
                                openExerciseId={openExerciseId}
                                onToggleExercise={toggleExercise}
                                onAddExercise={(exerciseId) => mutate((c) => addExerciseToBlock(c, item.id, uuid(), exerciseId, suggestedRest))}
                                onShiftExercise={(exId, d) => mutate((c) => updateItem(c, item.id, { exercises: shiftBlockExercise(item, exId, d) as RoutineExerciseContent[] }))}
                              />
                            )}
                          </SortableItem>
                        )
                      })}
                    </SortableContext>
                    {content.items.length === 0 && (
                      <li className="wu-empty">
                        <strong>Este entrenamiento está vacío</strong>
                        <span>Agrega ejercicios del catálogo (cada uno trae su video) o arma un circuito.</span>
                      </li>
                    )}
                  </RootDropZone>
                  <DragOverlay>{activeDragId ? <DragPreview id={activeDragId} content={content} infoFor={infoFor} /> : null}</DragOverlay>
                </DndContext>
              </AiPreviewContext.Provider>
            </ConfirmContext.Provider>

            <div className="ed-addrow">
              {available.length > 0 && <AddExerciseButton exercises={available} onAdd={(id) => mutate((c) => addExercise(c, uuid(), id, isEvaluation, suggestedRest))} tour="editor-add" />}
              {!isEvaluation && (
                <button type="button" className="ed-add ed-add-circuit" onClick={() => mutate((c) => addBlock(c, uuid(), suggestedRest))}>
                  <RepeatIcon aria-hidden />Agregar circuito
                </button>
              )}
            </div>
          </>
        )}

        {showAiBar && (
          <div className="wu-light">
            <AiRoutineEditor teamId={teamId} routineName={name} content={content} nameOf={(id) => infoFor(id).name} onPreview={setAiPreview} onAccept={applyAiProposal} />
          </div>
        )}
      </div>

      <Dialog
        open={exitTo !== null}
        onClose={() => setExitTo(null)}
        title="¿Guardar los cambios?"
        actions={
          <>
            <Button variant="secondary" disabled={updateContent.isPending} onClick={discardAndExit}>No guardar</Button>
            <Button disabled={updateContent.isPending || emptyBlocks > 0} onClick={() => { const go = exitTo; save(() => { setExitTo(null); go?.() }) }}>
              {updateContent.isPending ? "Guardando…" : "Guardar y salir"}
            </Button>
          </>
        }
      >
        <p>Tienes cambios sin guardar en este entrenamiento.</p>
        {emptyBlocks > 0 && <p className="wu-err">{emptyBlocks === 1 ? "Hay un circuito vacío" : `Hay ${emptyBlocks} circuitos vacíos`}: agrégale ejercicios o quítalo para poder guardar.</p>}
        {updateContent.isError && <p className="wu-err" role="alert">No se pudo guardar. Inténtalo de nuevo.</p>}
      </Dialog>

      <Dialog
        open={confirmState !== null}
        onClose={() => setConfirmState(null)}
        tone="danger"
        title={confirmState?.title ?? ""}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmState(null)}>Cancelar</Button>
            <Button className="cu-btn-danger" onClick={() => { confirmState?.run(); setConfirmState(null) }}>Quitar</Button>
          </>
        }
      >
        <p>{confirmState?.body}</p>
      </Dialog>

      {preview?.youtubeVideoId && (
        <Dialog open onClose={() => setPreview(null)} title={preview.name} actions={<Button variant="secondary" onClick={() => setPreview(null)}>Cerrar</Button>}>
          <div className="ed-video"><YouTubePlayer videoId={preview.youtubeVideoId} title={preview.name} orientation={preview.videoOrientation} autoStart /></div>
        </Dialog>
      )}
    </WorkoutPage>
  )
}
