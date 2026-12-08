"use client"

// Piezas del editor de fuerza: tarjetas de ejercicio y circuito, series, descanso y arrastre.

import { ExercisePicker, type PickerExercise } from "@/components/exercise-picker"
import { secondsText } from "@/components/workout-ui/workout-logic"
import { YouTubeThumb } from "@/components/youtube-player"
import { setsSummary, type ItemPreview } from "@/lib/ai-routine-diff"
import { ZONE_CONFIG, type BodyZone } from "@/lib/body-zones"
import type { RoutineContent, RoutineExerciseContent, RoutineItemBlock } from "@atleta/db/schema"
import { useDroppable } from "@dnd-kit/core"
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, ClockIcon, GripVerticalIcon, InfoIcon, MinusIcon, PauseIcon, PlusIcon, RepeatIcon, Trash2Icon, XIcon,
} from "lucide-react"
import { createContext, useContext, useState, type ReactNode } from "react"
import {
  blockDropId, byOrder, defaultDraft, draftFromSet, draftToSet, quickDrafts, renumber, ROOT_CONTAINER_ID,
  type DraftSet, type LoadType,
} from "./logic"

export type ExerciseInfo = { name: string; youtubeVideoId: string | null; videoOrientation: "horizontal" | "vertical"; zone: BodyZone | null }

/** Propuesta de la IA abierta (vista previa sobre las tarjetas) e ids que destellan tras aceptarla. */
export const AiPreviewContext = createContext<{ preview: Map<string, ItemPreview> | null; flash: Set<string> }>({ preview: null, flash: new Set() })

/** Confirmación de acciones destructivas (la pone el editor con su diálogo). */
export const ConfirmContext = createContext<(title: string, body: string, run: () => void) => void>((_t, _b, run) => run())

function PreviewDiff({ before, after }: { before: string; after: string }) {
  return <><s className="ed-was">{before}</s> <ins className="ed-now">{after}</ins></>
}

// ─── Arrastrar y soltar ──────────────────────────────────────────────────────
// El arrastre se activa solo desde el agarre (touch-action: none ahí y no en toda la tarjeta, para no
// bloquear el scroll en móvil). Mantener presionado ~250 ms lo activa.

type SortableHandle = Pick<ReturnType<typeof useSortable>, "attributes" | "listeners" | "setActivatorNodeRef">
const SortableItemContext = createContext<SortableHandle | null>(null)

export function SortableItem({ id, children }: { id: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <SortableItemContext.Provider value={{ attributes, listeners, setActivatorNodeRef }}>
      <li ref={setNodeRef} data-sortable-id={id} className="ed-sortable" data-dragging={isDragging || undefined} style={{ transform: CSS.Transform.toString(transform), transition }}>
        {children}
      </li>
    </SortableItemContext.Provider>
  )
}

function DragHandle({ label }: { label: string }) {
  const h = useContext(SortableItemContext)
  return (
    <button type="button" ref={h?.setActivatorNodeRef} {...h?.attributes} {...h?.listeners} className="wu-iconbtn ed-grip" aria-label={`Arrastrar ${label} para reordenar`}>
      <GripVerticalIcon />
    </button>
  )
}

export function RootDropZone({ children }: { children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: ROOT_CONTAINER_ID })
  return <ol ref={setNodeRef} data-root-dropzone className="ed-list">{children}</ol>
}

export function DragPreview({ id, content, infoFor }: { id: string; content: RoutineContent; infoFor: (id: string) => ExerciseInfo }) {
  const items = byOrder(content.items)
  const root = items.find((i) => i.id === id)
  let label: string | null = null
  let block = false
  if (root) { label = root.type === "exercise" ? infoFor(root.exerciseId).name : root.name || "Circuito"; block = root.type === "block" }
  else for (const it of items) {
    if (it.type !== "block") continue
    const ex = it.exercises.find((e) => e.id === id)
    if (ex) { label = infoFor(ex.exerciseId).name; break }
  }
  if (!label) return null
  return <div className="coach-ui wu-light ed-dragpreview">{block && <RepeatIcon aria-hidden />}<span>{label}</span></div>
}

// ─── Mover (alternativa accesible al arrastre) y eliminar ────────────────────

function CardTools({ label, onRemove, removeTitle, removeBody, onMove, canUp, canDown }: {
  label: string
  onRemove: () => void
  removeTitle: string
  removeBody: string
  onMove?: (d: -1 | 1) => void
  canUp?: boolean
  canDown?: boolean
}) {
  const confirm = useContext(ConfirmContext)
  return (
    <div className="ed-tools">
      {onMove && (
        <>
          <button type="button" className="wu-iconbtn ed-move" aria-label={`Subir ${label}`} disabled={!canUp} onClick={() => onMove(-1)}><ArrowUpIcon /></button>
          <button type="button" className="wu-iconbtn ed-move" aria-label={`Bajar ${label}`} disabled={!canDown} onClick={() => onMove(1)}><ArrowDownIcon /></button>
        </>
      )}
      <DragHandle label={label} />
      <button type="button" className="wu-iconbtn" data-danger aria-label={`Eliminar ${label}`} onClick={() => confirm(removeTitle, removeBody, onRemove)}>
        <Trash2Icon />
      </button>
    </div>
  )
}

// ─── Descanso ────────────────────────────────────────────────────────────────

export function RestRow({ itemId, seconds, onAdd, onChange, onClear }: {
  itemId: string
  seconds?: number
  onAdd: () => void
  onChange: (seconds: number) => void
  onClear: () => void
}) {
  const aiRest = useContext(AiPreviewContext).preview?.get(itemId)?.rest
  // Vista previa de la IA: descanso quitado (tachado), agregado o cambiado
  if (aiRest && (aiRest.after != null || seconds != null)) {
    return (
      <div className="ed-rest" data-ai>
        <PauseIcon aria-hidden /><span>Descanso</span>
        {aiRest.after == null
          ? <s className="ed-was">{secondsText(seconds)}</s>
          : seconds == null
            ? <ins className="ed-now">{secondsText(aiRest.after)}</ins>
            : <PreviewDiff before={secondsText(aiRest.before ?? seconds)} after={secondsText(aiRest.after)} />}
      </div>
    )
  }
  if (seconds == null) {
    return (
      <button type="button" className="ed-rest-add" onClick={onAdd}>
        <PlusIcon aria-hidden />Sin descanso · agregar
      </button>
    )
  }
  return (
    <div className="ed-rest">
      <PauseIcon aria-hidden />
      <label htmlFor={`rest-${itemId}`}>Descanso</label>
      <RestSecondsInput id={`rest-${itemId}`} seconds={seconds} onChange={onChange} />
      <span>s</span>
      <button type="button" className="ed-rest-x" aria-label="Quitar descanso" onClick={onClear}><XIcon /></button>
    </div>
  )
}

// Texto local: se puede vaciar el campo (o borrar el último dígito) sin que se fuerce a 0 mientras se escribe
function RestSecondsInput({ id, seconds, onChange }: { id: string; seconds: number; onChange: (s: number) => void }) {
  const [text, setText] = useState(String(seconds))
  return (
    <input
      id={id}
      className="ed-rest-input"
      type="number" min={0} inputMode="numeric"
      value={text}
      onChange={(e) => { setText(e.target.value); onChange(Math.max(0, Number(e.target.value) || 0)) }}
      onBlur={() => setText(String(seconds))}
    />
  )
}

// ─── Tarjeta de ejercicio ────────────────────────────────────────────────────

export function ExerciseCard({ item, label, isEvaluation, info, onUpdate, onPreview, onRemove, onMove, canUp, canDown, nested = false, expanded, onToggle }: {
  item: RoutineExerciseContent
  label: string
  isEvaluation: boolean
  info: ExerciseInfo
  onUpdate: (patch: Partial<RoutineExerciseContent>) => void
  onPreview: (info: ExerciseInfo) => void
  onRemove: () => void
  onMove?: (d: -1 | 1) => void
  canUp?: boolean
  canDown?: boolean
  nested?: boolean
  expanded: boolean
  onToggle: () => void
}) {
  const [drafts, setDrafts] = useState<DraftSet[]>(() => item.sets.map(draftFromSet))
  const [meta, setMeta] = useState({ tempo: item.tempo ?? "", goal: item.goal ?? "", notes: item.notes ?? "" })
  const [quick, setQuick] = useState({ count: String(item.sets.length || 3), value: "" })
  const [tempoInfo, setTempoInfo] = useState(false)
  const ai = useContext(AiPreviewContext)
  const aiPrev = ai.preview?.get(item.id)

  function toggle() {
    // Al abrir parte de lo que hay en el borrador; cada cambio ya se fue aplicando, así que cerrar no descarta nada
    if (!expanded) {
      setDrafts(item.sets.map(draftFromSet))
      setMeta({ tempo: item.tempo ?? "", goal: item.goal ?? "", notes: item.notes ?? "" })
      setQuick({ count: String(item.sets.length || 3), value: "" })
    }
    onToggle()
  }
  function push(nextDrafts: DraftSet[], nextMeta: typeof meta) {
    onUpdate({
      sets: nextDrafts.map(draftToSet),
      ...(isEvaluation ? {} : {
        tempo: nextMeta.tempo || undefined,
        goal: (nextMeta.goal as RoutineExerciseContent["goal"]) || undefined,
        notes: nextMeta.notes || undefined,
      }),
    })
  }
  const changeDrafts = (next: DraftSet[]) => { setDrafts(next); push(next, meta) }
  const changeMeta = (next: typeof meta) => { setMeta(next); push(drafts, next) }
  const zone = info.zone ? ZONE_CONFIG[info.zone] : null
  const timeBased = drafts[0]?.setType === "time"

  return (
    <article className="ed-card" data-nested={nested || undefined} data-open={expanded || undefined} data-ai={aiPrev ? true : undefined} data-flash={ai.flash.has(item.id) || undefined}>
      {zone && <span className={`ed-zone ${zone.bar}`} title={zone.label} aria-hidden />}
      <div className="ed-card-head">
        <span className="ed-n">{label}</span>
        {info.youtubeVideoId && (
          <button type="button" className="ed-thumb" onClick={() => onPreview(info)} aria-label={`Ver video de ${info.name}`}>
            <YouTubeThumb videoId={info.youtubeVideoId} alt="" showPlay className="w-full h-full" />
          </button>
        )}
        <button type="button" className="ed-card-main" onClick={toggle} aria-expanded={expanded} aria-controls={`editor-${item.id}`}>
          <b data-removed={aiPrev?.removed || undefined}>{aiPrev?.name ? <PreviewDiff before={aiPrev.name.before} after={aiPrev.name.after} /> : info.name}</b>
          <span className="ed-card-sub">
            {zone && <span className="ed-zone-label">{zone.label}</span>}
            <span>{aiPrev?.sets ? <PreviewDiff before={aiPrev.sets.before} after={aiPrev.sets.after} /> : setsSummary(item.sets, item.perSide)}</span>
            {item.notes && <span>Con indicaciones</span>}
          </span>
        </button>
        <ChevronDownIcon className="ed-chev" aria-hidden />
        <CardTools
          label={info.name}
          onRemove={onRemove}
          removeTitle="¿Quitar este ejercicio?"
          removeBody={`"${info.name}" se quita del entrenamiento. Se aplica al guardar.`}
          onMove={onMove} canUp={canUp} canDown={canDown}
        />
      </div>

      {/* Cortina: grid-rows 0fr → 1fr anima la altura sin medirla; cerrada queda inerte */}
      <div id={`editor-${item.id}`} className="ed-curtain" data-open={expanded || undefined}>
        <div className="ed-curtain-in" inert={!expanded}>
          {!isEvaluation && (
            <div className="ed-quick">
              <span className="ed-quick-l">Rápido</span>
              <input className="wu-input wu-num ed-sm" type="number" min={1} max={20} value={quick.count} onChange={(e) => setQuick((q) => ({ ...q, count: e.target.value }))} aria-label="Número de series" />
              <span>series de</span>
              <input className="wu-input wu-num ed-sm" type="number" min={1} value={quick.value} placeholder={timeBased ? "30" : "10"} onChange={(e) => setQuick((q) => ({ ...q, value: e.target.value }))} aria-label={timeBased ? "Segundos por serie" : "Repeticiones por serie"} />
              <span>{timeBased ? "segundos" : "reps"}</span>
              <button type="button" className="cu-btn cu-btn-secondary ed-quick-btn" onClick={() => changeDrafts(quickDrafts(drafts, quick.count, quick.value))}>Aplicar a todas</button>
            </div>
          )}

          <ol className="ed-sets">
            {drafts.map((s, i) => (
              <SetEditorRow
                key={i}
                set={s}
                isEvaluation={isEvaluation}
                onUpdate={(patch) => changeDrafts(drafts.map((d, j) => (j === i ? { ...d, ...patch } : d)))}
                onRemove={() => changeDrafts(drafts.filter((_, j) => j !== i).map((d, j) => ({ ...d, setNumber: j + 1 })))}
                canRemove={drafts.length > 1}
              />
            ))}
          </ol>

          <div className="ed-sets-foot">
            <button type="button" className="wu-linkbtn" onClick={() => changeDrafts([...drafts, defaultDraft(drafts.length + 1, drafts[drafts.length - 1])])}>
              <PlusIcon aria-hidden />Agregar serie
            </button>
            <label className="wu-check" title="Las repeticiones o el tiempo de cada serie se hacen con cada lado (desplantes, isométricos a una pierna…)">
              <input type="checkbox" checked={!!item.perSide} onChange={(e) => onUpdate({ perSide: e.target.checked || undefined })} />
              Por cada lado
            </label>
          </div>

          {!isEvaluation && (
            <div className="ed-details">
              <p className="wu-h">Detalles para el atleta</p>
              <div className="ed-details-grid">
                <div className="wu-field">
                  <span className="ed-label-row">
                    <label className="wu-label" htmlFor={`tempo-${item.id}`}>Ritmo (tempo)</label>
                    <button type="button" className="ed-info" aria-expanded={tempoInfo} aria-label="Qué es el ritmo (tempo)" onClick={() => setTempoInfo((v) => !v)}><InfoIcon /></button>
                  </span>
                  {tempoInfo && <p className="wu-hint ed-tip"><b>Ejemplo: 3-1-2-0.</b> El atleta verá: “Baja en 3 s, pausa 1 s, sube en 2 s, pausa 0 s”.</p>}
                  <input id={`tempo-${item.id}`} className="wu-input" placeholder="3-1-2-0" value={meta.tempo} onChange={(e) => changeMeta({ ...meta, tempo: e.target.value })} />
                </div>
                <div className="wu-field">
                  <label className="wu-label" htmlFor={`goal-${item.id}`}>Objetivo</label>
                  <select id={`goal-${item.id}`} className="wu-select" value={meta.goal} onChange={(e) => changeMeta({ ...meta, goal: e.target.value })}>
                    <option value="">Sin objetivo</option>
                    <option value="strength">Fuerza</option>
                    <option value="hypertrophy">Hipertrofia</option>
                    <option value="endurance">Resistencia</option>
                    <option value="power">Potencia</option>
                    <option value="cardio">Cardio</option>
                    <option value="recovery">Recuperación</option>
                  </select>
                </div>
              </div>
              <div className="wu-field">
                <label className="wu-label" htmlFor={`notes-${item.id}`}>Indicaciones <span className="wu-small">(el atleta las ve destacadas)</span></label>
                <textarea id={`notes-${item.id}`} className="wu-textarea" rows={2} placeholder="Ej.: apóyate en la pared si pierdes el equilibrio" value={meta.notes} onChange={(e) => changeMeta({ ...meta, notes: e.target.value })} />
              </div>
              <p className="wu-hint">El descanso se edita en la fila “Descanso” debajo del ejercicio.</p>
            </div>
          )}

          <div className="ed-done">
            <button type="button" className="cu-btn cu-btn-ghost" onClick={toggle}>Listo</button>
          </div>
        </div>
      </div>
    </article>
  )
}

// ─── Serie ───────────────────────────────────────────────────────────────────

function SetEditorRow({ set, isEvaluation, onUpdate, onRemove, canRemove }: {
  set: DraftSet
  isEvaluation: boolean
  onUpdate: (patch: Partial<DraftSet>) => void
  onRemove: () => void
  canRemove: boolean
}) {
  const isTime = set.setType === "time"
  const remove = (
    <button type="button" className="wu-iconbtn ed-set-x" data-danger aria-label={`Quitar serie ${set.setNumber}`} disabled={!canRemove} onClick={onRemove}><Trash2Icon /></button>
  )
  if (isEvaluation) {
    return (
      <li className="ed-set">
        <span className="ed-set-n">Serie {set.setNumber}</span>
        <div className="ed-set-fields">
          <label className="ed-unit"><input className="wu-input wu-num ed-sm" type="number" min={1} value={set.targetReps} placeholder="libre" onChange={(e) => onUpdate({ targetReps: e.target.value, setType: "reps", loadType: "percent_rm" })} aria-label="Repeticiones" /><span>reps</span></label>
          <span className="ed-at">@</span>
          <label className="ed-unit"><input className="wu-input wu-num ed-sm" type="number" min={1} max={110} step={5} value={set.loadValue} placeholder="—" onChange={(e) => onUpdate({ loadValue: e.target.value, loadType: "percent_rm" })} aria-label="Porcentaje del RM" /><span>% RM</span></label>
        </div>
        {remove}
      </li>
    )
  }
  return (
    <li className="ed-set">
      <span className="ed-set-n">Serie {set.setNumber}</span>
      <div className="ed-set-fields">
        <div className="wu-seg ed-seg-sm" role="radiogroup" aria-label={`Tipo de la serie ${set.setNumber}`}>
          <button type="button" role="radio" aria-checked={!isTime} onClick={() => onUpdate({ setType: "reps" })}>Reps</button>
          <button type="button" role="radio" aria-checked={isTime} onClick={() => onUpdate({ setType: "time" })}><ClockIcon aria-hidden />Tiempo</button>
        </div>
        {isTime ? (
          <label className="ed-unit"><input className="wu-input wu-num ed-sm" type="number" min={1} value={set.targetDurationSeconds} placeholder="60" onChange={(e) => onUpdate({ targetDurationSeconds: e.target.value })} aria-label="Segundos" /><span>s</span></label>
        ) : (
          <>
            <label className="ed-unit"><input className="wu-input wu-num ed-sm" type="number" min={1} value={set.targetReps} placeholder="libre" onChange={(e) => onUpdate({ targetReps: e.target.value })} aria-label="Repeticiones" /><span>reps</span></label>
            <select className="wu-select ed-sm ed-load" value={set.loadType ?? ""} aria-label="Carga" onChange={(e) => onUpdate({ loadType: (e.target.value || null) as LoadType, loadValue: "" })}>
              <option value="">Peso corporal</option>
              <option value="rpe">RPE</option>
              <option value="percent_rm">% RM</option>
              <option value="fixed_kg">Peso fijo (lbs)</option>
            </select>
            {set.loadType && (
              <label className="ed-unit">
                <input
                  className="wu-input wu-num ed-sm" type="number" min={1}
                  max={set.loadType === "rpe" ? 10 : 999} step={set.loadType === "percent_rm" ? 5 : 1}
                  value={set.loadValue}
                  placeholder={set.loadType === "percent_rm" ? "75" : set.loadType === "rpe" ? "8" : "60"}
                  onChange={(e) => onUpdate({ loadValue: e.target.value })}
                  aria-label={set.loadType === "rpe" ? "RPE" : set.loadType === "percent_rm" ? "Porcentaje del RM" : "Peso en libras"}
                />
                <span>{set.loadType === "percent_rm" ? "%" : set.loadType === "fixed_kg" ? "lbs" : ""}</span>
              </label>
            )}
          </>
        )}
      </div>
      {remove}
    </li>
  )
}

// ─── Circuito ────────────────────────────────────────────────────────────────

export function BlockCard({
  item, label, infoFor, catalog, onUpdate, onPreview, onRemove, onMove, canUp, canDown, suggestedRest, onSuggestedRestChange, isDropTarget = false,
  openExerciseId, onToggleExercise, onAddExercise, onShiftExercise,
}: {
  item: RoutineItemBlock
  label: string
  infoFor: (id: string) => ExerciseInfo
  catalog: PickerExercise[]
  onUpdate: (patch: Partial<RoutineItemBlock>) => void
  onPreview: (info: ExerciseInfo) => void
  onRemove: () => void
  onMove: (d: -1 | 1) => void
  canUp: boolean
  canDown: boolean
  suggestedRest: number
  onSuggestedRestChange: (seconds: number) => void
  isDropTarget?: boolean
  openExerciseId: string | null
  onToggleExercise: (id: string) => void
  onAddExercise: (exerciseId: string) => void
  onShiftExercise: (exId: string, d: -1 | 1) => void
}) {
  const exercises = byOrder(item.exercises)
  const setExercises = (list: RoutineExerciseContent[]) => onUpdate({ exercises: renumber(list) })
  const patchEx = (id: string, patch: Partial<RoutineExerciseContent>) => setExercises(exercises.map((e) => (e.id === id ? { ...e, ...patch } : e)))
  const { setNodeRef } = useDroppable({ id: blockDropId(item.id) })
  const ai = useContext(AiPreviewContext)
  const aiPrev = ai.preview?.get(item.id)
  const name = item.name || "Circuito"

  return (
    <article className="ed-block" data-drop={isDropTarget || undefined} data-ai={aiPrev ? true : undefined} data-flash={ai.flash.has(item.id) || undefined}>
      <div className="ed-block-head">
        <span className="ed-n">{label}</span>
        <RepeatIcon className="ed-block-icon" aria-hidden />
        <input className="ed-block-name" value={item.name ?? ""} placeholder="Nombre del circuito" onChange={(e) => onUpdate({ name: e.target.value })} aria-label="Nombre del circuito" />
        <CardTools
          label={name}
          onRemove={onRemove}
          removeTitle="¿Quitar este circuito?"
          removeBody={exercises.length > 0 ? `"${name}" y sus ${exercises.length} ejercicio${exercises.length !== 1 ? "s" : ""} se quitan del entrenamiento.` : `"${name}" se quita del entrenamiento.`}
          onMove={onMove} canUp={canUp} canDown={canDown}
        />
      </div>
      <div className="ed-block-cfg">
        <div className="ed-stepper" role="group" aria-label="Vueltas">
          <button type="button" className="wu-iconbtn" aria-label="Menos vueltas" disabled={item.rounds <= 2} onClick={() => onUpdate({ rounds: Math.max(2, item.rounds - 1) })}><MinusIcon /></button>
          <span className="ed-stepper-v">{aiPrev?.rounds ? <PreviewDiff before={String(aiPrev.rounds.before)} after={`${aiPrev.rounds.after} vueltas`} /> : <><b className="cu-num">{item.rounds}</b> vueltas</>}</span>
          <button type="button" className="wu-iconbtn" aria-label="Más vueltas" disabled={item.rounds >= 20} onClick={() => onUpdate({ rounds: Math.min(20, item.rounds + 1) })}><PlusIcon /></button>
        </div>
        <label className="ed-unit ed-rounds-rest">
          <PauseIcon aria-hidden />
          <span>Descanso entre vueltas</span>
          <input
            className="wu-input wu-num ed-sm" type="number" min={0} placeholder="60"
            value={item.restBetweenRoundsSeconds ?? ""}
            onChange={(e) => onUpdate({ restBetweenRoundsSeconds: e.target.value ? Number(e.target.value) : undefined })}
            aria-label="Descanso entre vueltas del circuito, en segundos"
          />
          <span>s</span>
        </label>
      </div>

      <ol ref={setNodeRef} data-block-dropzone={item.id} className="ed-list ed-list-nested">
        {exercises.length === 0 && <li className="ed-block-empty">Agrega al menos un ejercicio a este circuito, o arrastra uno aquí.</li>}
        <SortableContext items={exercises.map((e) => e.id)} strategy={verticalListSortingStrategy}>
          {exercises.map((ex, i) => (
            <SortableItem key={ex.id} id={ex.id}>
              <ExerciseCard
                nested
                item={ex}
                label={`${label}.${i + 1}`}
                isEvaluation={false}
                info={infoFor(ex.exerciseId)}
                onPreview={onPreview}
                onUpdate={(patch) => patchEx(ex.id, patch)}
                onRemove={() => setExercises(exercises.filter((e) => e.id !== ex.id))}
                onMove={(d) => onShiftExercise(ex.id, d)}
                canUp={i > 0}
                canDown={i < exercises.length - 1}
                expanded={openExerciseId === ex.id}
                onToggle={() => onToggleExercise(ex.id)}
              />
              <RestRow
                itemId={ex.id}
                seconds={ex.restSeconds}
                onAdd={() => patchEx(ex.id, { restSeconds: suggestedRest })}
                onChange={(n) => { patchEx(ex.id, { restSeconds: n }); onSuggestedRestChange(n) }}
                onClear={() => patchEx(ex.id, { restSeconds: undefined })}
              />
            </SortableItem>
          ))}
        </SortableContext>
      </ol>
      <div className="ed-block-foot">
        <AddExerciseButton exercises={catalog} label="Agregar ejercicio al circuito" onAdd={onAddExercise} compact />
        {exercises.length > 0 && <p className="wu-hint">El circuito completo (todos los ejercicios en orden) se repite {item.rounds} veces.</p>}
      </div>
    </article>
  )
}

// ─── Agregar ─────────────────────────────────────────────────────────────────

export function AddExerciseButton({ exercises, onAdd, label = "Agregar ejercicio", compact = false, tour }: {
  exercises: PickerExercise[]
  onAdd: (id: string) => void
  label?: string
  compact?: boolean
  tour?: string
}) {
  const [value, setValue] = useState("")
  return (
    <ExercisePicker
      exercises={exercises}
      value={value}
      light
      onChange={(id) => { onAdd(id); setValue("") }}
      placeholder={label}
      trigger={(open) => (
        <button type="button" className={compact ? "wu-linkbtn" : "ed-add"} onClick={open} data-tour={tour}>
          <PlusIcon aria-hidden />{label}
        </button>
      )}
    />
  )
}
