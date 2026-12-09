"use client"

// Área de trabajo de fuerza: catálogo de ejercicios + (encabezado, resumen y flujo). En modo compacto no hay
// catálogo lateral: "+ Ejercicio" abre un popover con el mismo catálogo.

import { toast } from "@/components/coach-ui/toast"
import { useConfirm } from "@/components/coach-ui/confirm-dialog"
import { Modal, Sheet } from "@/components/coach-ui/sheet"
import { Button } from "@/components/coach-ui/button"
import { AiRoutineEditor } from "@/components/ai-routine-editor"
import { AiRoutineGenerator, type AiRoutineResult } from "@/components/ai-routine-generator"
import type { PickerExercise } from "@/components/exercise-picker"
import { YouTubePlayer } from "@/components/youtube-player"
import { estimateMinutes } from "@/lib/ai-routine-diff"
import { zoneProfileFromContent, type BodyZone } from "@/lib/body-zones"
import type { RoutineContent } from "@atleta/db/schema"
import { PlusIcon, RepeatIcon, SparklesIcon, XIcon } from "lucide-react"
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react"
import { applyAutoRestOnLastItem, byOrder, DEFAULT_SUGGESTED_REST_SECONDS } from "../../app/(app)/teams/[teamId]/plantillas/[routineId]/editor/logic"
import { CatalogPanel, CatalogPopoverButton } from "./catalog"
import { CatalogResizer } from "./catalog-resizer"
import { ZONE_CHIP_LABEL, exerciseZone } from "./catalog-logic"
import { FlowDnd, type DragPayload } from "./dnd"
import {
  insertStrength, moveStrength, newStrengthBlock, newStrengthExercise, removeStrength, ROOT, setCount, type DropTarget,
} from "./flow-logic"
import "./editor.css"
import { StrengthFlow, type ExerciseInfo } from "./strength-flow"

const uuid = () => crypto.randomUUID()
const TONES: Record<BodyZone, string> = { lower: "#7b3fc4", upper: "#a275dc", core: "#c9a8ee", full_body: "#56308f" }

export type StrengthWorkspaceProps = {
  teamId: string
  routineName: string
  content: RoutineContent
  onChange: (next: RoutineContent) => void
  /** Datos de ejercicios que el catálogo ya no lista (archivados): nombre, video, zona. */
  serverInfo: Record<string, ExerciseInfo>
  catalog: PickerExercise[]
  isEvaluation: boolean
  readOnly: boolean
  compact?: boolean
  /** Encabezado completo (ruta, título, acciones) y todo lo que va encima del resumen. */
  header?: ReactNode
  /** IA: generador (vacío) y "Ajustar con IA" (resumen); solo en modo plantilla. */
  ai?: { generator: boolean; tweaks: boolean }
  /** Lo que muestra el pie del flujo (errores). */
  footer?: ReactNode
}

export function StrengthWorkspace(p: StrengthWorkspaceProps) {
  const { content, onChange } = p
  const [openId, setOpenId] = useState<string | null>(null)
  const [preview, setPreview] = useState<ExerciseInfo | null>(null)
  const [replaceId, setReplaceId] = useState<string | null>(null)
  const [catalogSheet, setCatalogSheet] = useState(false)
  const [aiOpenTick, setAiOpenTick] = useState(0)
  const [genOpen, setGenOpen] = useState(false)
  const [aiSummary, setAiSummary] = useState<string | null>(null)
  const [suggestedRest, setSuggestedRest] = useState(DEFAULT_SUGGESTED_REST_SECONDS)
  const searchRef = useRef<HTMLInputElement>(null)
  const { confirm, node: confirmNode } = useConfirm()

  const infoFor = useCallback((id: string): ExerciseInfo => {
    const c = p.catalog.find((e) => e.id === id)
    if (c) return { name: c.name, youtubeVideoId: c.youtubeVideoId ?? null, videoOrientation: c.videoOrientation ?? "horizontal", zone: exerciseZone(c) }
    return p.serverInfo[id] ?? { name: "Ejercicio", youtubeVideoId: null, videoOrientation: "horizontal", zone: null }
  }, [p.catalog, p.serverInfo])

  const mutate = useCallback((fn: (c: RoutineContent) => RoutineContent) => onChange(fn(content)), [content, onChange])
  const errorIds = useMemo(() => new Set(content.items.filter((i) => i.type === "block" && i.exercises.length === 0).map((i) => i.id)), [content])

  const withAutoRest = (c: RoutineContent): RoutineContent => ({ ...c, items: applyAutoRestOnLastItem(byOrder(c.items), suggestedRest) as RoutineContent["items"] })
  const reveal = (id: string) => { setOpenId(id); setTimeout(() => document.getElementById(`we-ed-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60) }
  const append = (exerciseId: string) => {
    const ex = newStrengthExercise(uuid(), exerciseId, p.isEvaluation)
    onChange(insertStrength(p.isEvaluation ? content : withAutoRest(content), ex, { end: ROOT }))
    reveal(ex.id)
  }
  const appendBlock = () => {
    const b = newStrengthBlock(uuid())
    onChange(insertStrength(withAutoRest(content), b, { end: ROOT }))
  }
  const dropAt = (payload: DragPayload, target: DropTarget) => {
    if (p.readOnly) return
    if (payload.kind === "node") onChange(moveStrength(content, payload.id, target))
    else if (payload.kind === "exercise") {
      const ex = newStrengthExercise(uuid(), payload.exerciseId, p.isEvaluation)
      const nested = "end" in target ? target.end !== ROOT : false
      onChange(insertStrength(content, nested ? { ...ex, sets: [{ setNumber: 1, setType: "reps", targetReps: 10 }] } : ex, target))
      reveal(ex.id)
    } else if (payload.kind === "block" && !p.isEvaluation) onChange(insertStrength(content, newStrengthBlock(uuid()), target))
  }

  async function remove(id: string) {
    const before = content
    const ex = before.items.flatMap((i) => (i.type === "exercise" ? [i] : i.exercises)).find((e) => e.id === id)
    const block = before.items.find((i) => i.id === id && i.type === "block")
    const name = ex ? infoFor(ex.exerciseId).name : (block && block.type === "block" ? block.name || "Circuito" : "elemento")
    const ok = await confirm({
      title: `¿Quitar «${name}»?`,
      body: block && block.type === "block" && block.exercises.length ? `Se quita el circuito con sus ${block.exercises.length} ejercicios del entrenamiento.` : "Se quita del entrenamiento y se aplica al guardar.",
      note: "Puedes deshacerlo justo después.",
      confirmLabel: ex ? "Quitar ejercicio" : "Quitar circuito",
    })
    if (!ok) return
    onChange(removeStrength(content, id))
    toast(`«${name}» quitado`, { action: { label: "Deshacer", onClick: () => onChange(before) } })
  }

  const profile = useMemo(() => zoneProfileFromContent(content, (id) => infoFor(id).zone), [content, infoFor])
  const minutes = estimateMinutes(content)
  const exerciseTotal = content.items.reduce((n, i) => n + (i.type === "exercise" ? 1 : i.exercises.length), 0)
  const empty = content.items.length === 0
  const showAiBar = !!p.ai?.tweaks && !p.isEvaluation && !empty && !p.readOnly

  const catalogProps = {
    kind: "strength" as const, exercises: p.catalog, content, routineName: p.routineName, isEvaluation: p.isEvaluation,
    hideUsed: p.isEvaluation, onAddExercise: append, onAddBlock: appendBlock,
  }

  const flow = (
    <StrengthFlow
      content={content} mutate={mutate} infoFor={infoFor} isEvaluation={p.isEvaluation} readOnly={p.readOnly} compact={!!p.compact}
      openId={openId} setOpenId={setOpenId} onPreview={setPreview} onRemove={(id) => void remove(id)} onReplace={setReplaceId} newId={uuid}
      exercises={p.catalog} routineName={p.routineName} onAddBlock={appendBlock} onRestChange={setSuggestedRest} errorIds={errorIds}
    />
  )

  const addBar = !p.readOnly && (
    <div className="we-addbar">
      {p.compact ? (
        <CatalogPopoverButton {...catalogProps} label="Ejercicio" className="we-add" />
      ) : (
        <button type="button" className="we-add" onClick={() => searchRef.current?.focus()}><PlusIcon aria-hidden />Ejercicio</button>
      )}
      {!p.isEvaluation && <button type="button" className="we-add" onClick={appendBlock}><RepeatIcon aria-hidden />Circuito</button>}
    </div>
  )

  const body = (
    <>
      {!p.compact && (
        <section className="we-summary" aria-label="Resumen">
          <dl className="we-stats">
            <div><dt>Duración</dt><dd>{minutes ? `≈ ${minutes} min` : "—"}</dd></div>
            <div><dt>Ejercicios</dt><dd>{exerciseTotal}</dd></div>
            <div><dt>Series</dt><dd>{setCount(content) || "—"}</dd></div>
          </dl>
          {profile.shares.length > 0 && (
            <div className="we-zbar">
              <div className="we-zbar-bar" role="img" aria-label={`Zonas del cuerpo: ${profile.shares.map((s) => `${ZONE_CHIP_LABEL[s.zone]} ${Math.round(s.share * 100)} %`).join(", ")}`}>
                {profile.shares.map((s) => <i key={s.zone} style={{ flexGrow: s.share, background: TONES[s.zone] }} />)}
              </div>
              <p>{profile.shares.slice(0, 4).map((s) => `${ZONE_CHIP_LABEL[s.zone]} ${Math.round(s.share * 100)} %`).join(" · ")}</p>
            </div>
          )}
          {showAiBar && <Button variant="secondary" onClick={() => setAiOpenTick((n) => n + 1)}><SparklesIcon aria-hidden />Ajustar con IA</Button>}
        </section>
      )}
      {aiSummary && (
        <div className="we-ai-summary" role="status">
          <SparklesIcon aria-hidden />
          <div><p>{aiSummary}</p><small>Es una propuesta: ajústala a tu gusto y pulsa Guardar para conservarla.</small></div>
          <button type="button" className="we-icon" aria-label="Cerrar resumen" onClick={() => setAiSummary(null)}><XIcon aria-hidden /></button>
        </div>
      )}
      {empty ? (
        <section className="we-empty">
          <h2>Este entrenamiento aún no tiene ejercicios</h2>
          <p>Empieza agregando ejercicios del catálogo{p.ai?.generator ? " o deja que la IA proponga una base" : ""}.</p>
          {!p.readOnly && (
            <div className="we-empty-opts">
              {p.compact
                ? <CatalogPopoverButton {...catalogProps} label="Agregar del catálogo" className="we-opt we-opt-main" />
                : <button type="button" className="we-opt we-opt-main" onClick={() => { searchRef.current?.focus(); setCatalogSheet(typeof window !== "undefined" && window.innerWidth < 768) }}><b>Agregar del catálogo</b><span>Busca un ejercicio y pulsa +</span></button>}
              {p.ai?.generator && !p.isEvaluation && <button type="button" className="we-opt" onClick={() => setGenOpen(true)}><b><SparklesIcon aria-hidden />Generar con IA</b><span>Una propuesta que ajustas después</span></button>}
            </div>
          )}
          {genOpen && p.ai?.generator && (
            <div className="we-gen wu-light">
              <AiRoutineGenerator teamId={p.teamId} replacesContent={false} onClose={() => setGenOpen(false)}
                onGenerated={(r: AiRoutineResult) => { onChange(r.content); setAiSummary(r.summary); setGenOpen(false) }} />
            </div>
          )}
        </section>
      ) : flow}
      {empty ? null : addBar}
      {p.footer}
    </>
  )

  const overlay = (d: DragPayload) => {
    let label = "Elemento"
    if (d.kind === "exercise") label = infoFor(d.exerciseId).name
    else if (d.kind === "block") label = "Circuito"
    else if (d.kind === "node") {
      const ex = content.items.flatMap((i) => (i.type === "exercise" ? [i] : i.exercises)).find((e) => e.id === d.id)
      label = ex ? infoFor(ex.exerciseId).name : "Circuito"
    }
    return <div className="coach-ui we-dragchip">{label}</div>
  }

  return (
    <FlowDnd onDropAt={dropAt} overlay={overlay} disabled={p.readOnly}>
      {p.compact ? (
        <div className="we-compact">{body}</div>
      ) : (
        <div className="we-root">
          <aside className="we-catalog" aria-label="Catálogo de ejercicios" data-tour="editor-add"><CatalogPanel {...catalogProps} searchRef={searchRef} /><CatalogResizer /></aside>
          <div className="we-main">
            <div className="we-head">{p.header}</div>
            <div className="we-scroll">{body}</div>
          </div>
          {!p.readOnly && <button type="button" className="we-fab" onClick={() => setCatalogSheet(true)}><PlusIcon aria-hidden />Agregar</button>}
        </div>
      )}
      {catalogSheet && (
        <Sheet title="Ejercicios" width={420} onClose={() => setCatalogSheet(false)}>
          <CatalogPanel {...catalogProps} draggable={false} onDone={() => setCatalogSheet(false)} />
        </Sheet>
      )}
      {replaceId && (
        <Sheet title="Cambiar ejercicio" subtitle="Elige el ejercicio que lo reemplaza. Las series se conservan." width={420} onClose={() => setReplaceId(null)}>
          <CatalogPanel {...catalogProps} hideUsed={false} draggable={false} onAddExercise={(exerciseId) => {
            mutate((c) => ({ ...c, items: c.items.map((i) => (i.type === "exercise" ? (i.id === replaceId ? { ...i, exerciseId } : i) : { ...i, exercises: i.exercises.map((e) => (e.id === replaceId ? { ...e, exerciseId } : e)) })) }))
            setReplaceId(null)
          }} onDone={() => setReplaceId(null)} />
        </Sheet>
      )}
      {preview?.youtubeVideoId && (
        <Modal title={preview.name} onClose={() => setPreview(null)} footer={<Button variant="secondary" onClick={() => setPreview(null)}>Cerrar</Button>}>
          <div className="we-video"><YouTubePlayer videoId={preview.youtubeVideoId} title={preview.name} orientation={preview.videoOrientation} autoStart /></div>
        </Modal>
      )}
      {showAiBar && (
        <div className="wu-light">
          <AiRoutineEditor teamId={p.teamId} routineName={p.routineName} content={content} nameOf={(id) => infoFor(id).name} onPreview={() => {}}
            onAccept={(proposed) => { onChange(proposed); setOpenId(null) }} openSignal={aiOpenTick} />
        </div>
      )}
      {confirmNode}
    </FlowDnd>
  )
}
