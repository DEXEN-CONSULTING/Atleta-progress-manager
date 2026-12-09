"use client"

// Flujo de fuerza (docs/diseno/editor-entrenamientos.md §4.1): línea de tiempo con tarjetas de ejercicio, descansos
// en línea y circuitos con vueltas. Una sola tarjeta abierta a la vez; se reordena arrastrando o con Subir/Bajar.

import { MenuButton, type MenuEntry } from "@/components/coach-ui/menu"
import type { PickerExercise } from "@/components/exercise-picker"
import { YouTubeThumb } from "@/components/youtube-player"
import { ZONE_CHIP_LABEL } from "./catalog-logic"
import { CatalogPopoverButton } from "./catalog"
import { InlineSeconds, NumInput, Segmented } from "./atoms"
import { EndDrop, useNodeDrag, useRowDrop } from "./dnd"
import { ExerciseReadOnly } from "./readonly-detail"
import { flowIsOpen, flowToggle } from "./readonly-logic"
import {
  blockLetter, duplicateStrength, exerciseSummary, formatStart, newStrengthExercise, restText, ROOT, shiftStrength, strengthStarts, updateStrengthBlock, updateStrengthExercise,
  insertStrength, type DropTarget,
} from "./flow-logic"
import type { BodyZone } from "@/lib/body-zones"
import type { RoutineContent, RoutineExerciseContent, RoutineItemBlock, RoutineSet } from "@atleta/db/schema"
import { formatDuration } from "@atleta/endurance"
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, CopyIcon, GripVerticalIcon, PlayIcon, PlusIcon, RepeatIcon, ReplaceIcon, Trash2Icon, VideoIcon, MinusIcon } from "lucide-react"
import { useMemo } from "react"

export type ExerciseInfo = { name: string; youtubeVideoId: string | null; videoOrientation: "horizontal" | "vertical"; zone: BodyZone | null }

export type StrengthFlowProps = {
  content: RoutineContent
  mutate: (fn: (c: RoutineContent) => RoutineContent) => void
  infoFor: (exerciseId: string) => ExerciseInfo
  isEvaluation: boolean
  readOnly: boolean
  compact: boolean
  openId: string | null
  setOpenId: (id: string | null) => void
  /** Vista previa: varias tarjetas abiertas a la vez (manda este conjunto y `onToggle`). */
  openIds?: ReadonlySet<string>
  onToggle?: (id: string) => void
  onPreview: (info: ExerciseInfo) => void
  onRemove: (id: string) => void
  onReplace: (id: string) => void
  newId: () => string
  /** Para "+ Ejercicio en el circuito" (popover con el catálogo). */
  exercises: PickerExercise[]
  routineName: string
  onAddBlock: () => void
  onRestChange: (seconds: number) => void
  errorIds: Set<string>
}

export function StrengthFlow(p: StrengthFlowProps) {
  const items = useMemo(() => [...p.content.items].sort((a, b) => a.order - b.order), [p.content])
  const starts = useMemo(() => new Map(strengthStarts(p.content).map((s) => [s.id, s.startSeconds])), [p.content])
  return (
    <ol className="we-flow" aria-label="Flujo del entrenamiento">
      {items.map((item, idx) => (
        <FlowRow key={item.id} id={item.id} start={starts.get(item.id) ?? 0} compact={p.compact} last={idx === items.length - 1}>
          {item.type === "exercise" ? (
            <>
              <ExerciseCard p={p} ex={item} index={idx} total={items.length} />
              {!p.isEvaluation && (
                <div className="we-rest-line">
                  <InlineSeconds seconds={item.restSeconds} format={restText} label="Descanso" addLabel="Descanso" disabled={p.readOnly}
                    onChange={(s) => { p.mutate((c) => updateStrengthExercise(c, item.id, { restSeconds: s })); p.onRestChange(s) }}
                    onClear={() => p.mutate((c) => updateStrengthExercise(c, item.id, { restSeconds: undefined }))} />
                </div>
              )}
            </>
          ) : (
            <BlockCard p={p} block={item} index={idx} total={items.length} />
          )}
        </FlowRow>
      ))}
      <li className="we-row we-row-end">
        <span className="we-time" />
        <span className="we-rail" aria-hidden />
        <EndDrop container={ROOT} className="we-end">
          <span className="we-end-hint">{p.readOnly ? "" : "Suelta aquí para agregar al final"}</span>
        </EndDrop>
      </li>
    </ol>
  )
}

/** Fila de la línea de tiempo: hora, riel con punto y contenido; la línea de inserción aparece encima al arrastrar. */
export function FlowRow({ id, start, compact, last, children, color, open, startLabel }: {
  id: string
  start: number
  compact: boolean
  last?: boolean
  children: React.ReactNode
  /** Color del punto (por defecto el de la disciplina vía CSS). */
  color?: string
  open?: boolean
  startLabel?: string
}) {
  const drop = useRowDrop(id)
  return (
    <li ref={drop.setNodeRef} className="we-row" data-last={last || undefined} data-compact={compact || undefined}>
      {drop.line && <span className="we-dropline" aria-hidden />}
      <span className="we-time">{compact ? "" : (startLabel ?? formatStart(start))}</span>
      <span className="we-rail" aria-hidden><i className="we-dot" data-open={open || undefined} style={color ? { borderColor: color } : undefined} /></span>
      <div className="we-row-body">{children}</div>
    </li>
  )
}

// ─── Tarjeta de ejercicio ────────────────────────────────────────────────────

function ExerciseCard({ p, ex, index, total }: { p: StrengthFlowProps; ex: RoutineExerciseContent & { type: "exercise" }; index: number; total: number }) {
  const info = p.infoFor(ex.exerciseId)
  const open = flowIsOpen(p, ex.id)
  const drag = useNodeDrag(ex.id, p.readOnly)
  const bad = p.errorIds.has(ex.id)
  const menu = exerciseMenu(p, ex.id, info, index > 0, index < total - 1)
  return (
    <article ref={drag.setNodeRef} className="we-card" data-open={open || undefined} data-bad={bad || undefined} data-dragging={drag.isDragging || undefined}>
      <div className="we-card-head">
        {!p.readOnly && <button type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} className="we-grip" aria-label={`Arrastrar ${info.name}`}><GripVerticalIcon aria-hidden /></button>}
        <button type="button" className="we-card-main" aria-expanded={open} aria-controls={`we-ed-${ex.id}`} onClick={() => flowToggle(p, ex.id)}>
          <VideoThumb info={info} />
          <span className="we-card-text"><b>{info.name}</b><small>{exerciseSummary(ex)}</small></span>
          {info.zone && <span className="we-pill">{ZONE_CHIP_LABEL[info.zone]}</span>}
          <ChevronDownIcon className="we-chev" aria-hidden />
        </button>
        {!p.readOnly && <MenuButton label={`Acciones de ${info.name}`} items={menu} className="we-icon" />}
      </div>
      <div id={`we-ed-${ex.id}`} className="we-curtain" data-open={open || undefined}>
        <div className="we-curtain-in" inert={!open}>
          {open && (p.readOnly ? <ExerciseReadOnly ex={ex} /> : <ExerciseEditor p={p} ex={ex} />)}
        </div>
      </div>
    </article>
  )
}

function VideoThumb({ info }: { info: ExerciseInfo }) {
  return (
    <span className="we-vid" aria-hidden>
      {info.youtubeVideoId ? <YouTubeThumb videoId={info.youtubeVideoId} alt="" showPlay orientation={info.videoOrientation} className="w-full h-full" /> : <PlayIcon />}
    </span>
  )
}

function exerciseMenu(p: StrengthFlowProps, id: string, info: ExerciseInfo, canUp: boolean, canDown: boolean): MenuEntry[] {
  return [
    { label: "Subir", icon: <ArrowUpIcon />, disabled: !canUp, onSelect: () => p.mutate((c) => shiftStrength(c, id, -1)) },
    { label: "Bajar", icon: <ArrowDownIcon />, disabled: !canDown, onSelect: () => p.mutate((c) => shiftStrength(c, id, 1)) },
    "sep",
    { label: "Cambiar ejercicio", icon: <ReplaceIcon />, onSelect: () => p.onReplace(id) },
    info.youtubeVideoId ? { label: "Ver video", icon: <VideoIcon />, onSelect: () => p.onPreview(info) } : null,
    { label: "Duplicar", icon: <CopyIcon />, onSelect: () => p.mutate((c) => duplicateStrength(c, id, p.newId)) },
    "sep",
    { label: "Quitar", icon: <Trash2Icon />, danger: true, onSelect: () => p.onRemove(id) },
  ]
}

// ─── Editor de series (tarjeta abierta) ──────────────────────────────────────

type Kind = "reps" | "time"
const LOAD_OPTIONS = [
  { key: "", label: "Peso corporal" }, { key: "rpe", label: "RPE" }, { key: "percent_rm", label: "% RM" }, { key: "fixed_kg", label: "Peso fijo (lb)" },
] as const

function setKind(sets: RoutineSet[]): Kind { return sets[0]?.setType === "time" ? "time" : "reps" }

/** Pasa todas las series a repeticiones o a tiempo conservando lo razonable de cada una. */
export function convertSets(sets: RoutineSet[], kind: Kind): RoutineSet[] {
  return sets.map((s, i) => {
    if (kind === "time") return { setNumber: i + 1, setType: "time", targetDurationSeconds: s.targetDurationSeconds ?? 30 }
    return { setNumber: i + 1, setType: "reps", targetReps: s.targetReps ?? 10, ...(s.loadType ? { loadType: s.loadType } : {}), ...(s.loadType && s.loadValue != null ? { loadValue: s.loadValue } : {}) }
  })
}

function ExerciseEditor({ p, ex }: { p: StrengthFlowProps; ex: RoutineExerciseContent }) {
  const patch = (x: Partial<RoutineExerciseContent>) => p.mutate((c) => updateStrengthExercise(c, ex.id, x))
  const setSets = (sets: RoutineSet[]) => patch({ sets: sets.map((s, i) => ({ ...s, setNumber: i + 1 })) })
  const kind = setKind(ex.sets)
  const ro = p.readOnly
  const evaluation = p.isEvaluation
  const editSet = (i: number, x: Partial<RoutineSet>) => setSets(ex.sets.map((s, j) => (j === i ? { ...s, ...x } : s)))
  const dropKey = (s: RoutineSet, ...keys: (keyof RoutineSet)[]) => { const n = { ...s }; for (const k of keys) delete n[k]; return n }

  return (
    <div className="we-ed">
      {!evaluation && (
        <div className="we-ed-row">
          <span className="we-lbl">Cada serie por</span>
          <Segmented<"reps" | "time" | "distance"> label="Cada serie por" value={kind} disabled={ro}
            options={[
              { key: "reps", label: "Repeticiones" }, { key: "time", label: "Tiempo" },
              { key: "distance", label: "Distancia", disabled: true, title: "Aún no disponible: el ejecutor todavía no registra series por distancia" },
            ]}
            onChange={(k) => { if (k !== "distance" && k !== kind) setSets(convertSets(ex.sets, k)) }} />
          <label className="we-check we-right">
            <input type="checkbox" checked={!!ex.perSide} disabled={ro} onChange={(e) => patch({ perSide: e.target.checked || undefined })} />
            Por cada lado
          </label>
        </div>
      )}

      <table className="we-sets">
        <thead>
          <tr><th scope="col">Serie</th><th scope="col">{kind === "time" ? "Tiempo (s)" : "Repeticiones"}</th>{kind === "reps" && <th scope="col">{evaluation ? "% RM" : "Carga"}</th>}<th scope="col"><span className="sr-only">Quitar</span></th></tr>
        </thead>
        <tbody>
          {ex.sets.map((s, i) => (
            <tr key={i}>
              <th scope="row">{i + 1}</th>
              <td>
                {kind === "time"
                  ? <NumInput label={`Segundos de la serie ${i + 1}`} value={s.targetDurationSeconds} min={1} allowEmpty placeholder="60" disabled={ro} onCommit={(v) => editSet(i, v === null ? dropKey(s, "targetDurationSeconds") : { targetDurationSeconds: Math.round(v) })} />
                  : <NumInput label={`Repeticiones de la serie ${i + 1}`} value={s.targetReps} min={1} allowEmpty placeholder="libre" disabled={ro} onCommit={(v) => editSet(i, v === null ? dropKey(s, "targetReps") : { targetReps: Math.round(v) })} />}
              </td>
              {kind === "reps" && (
                <td>
                  {evaluation ? (
                    <span className="we-load"><NumInput label={`Porcentaje del RM de la serie ${i + 1}`} value={s.loadValue} min={1} max={110} allowEmpty placeholder="—" disabled={ro}
                      onCommit={(v) => editSet(i, v === null ? dropKey(s, "loadValue") : { loadType: "percent_rm", loadValue: v })} /><span>%</span></span>
                  ) : (
                    <span className="we-load">
                      <select className="we-input" aria-label={`Tipo de carga de la serie ${i + 1}`} value={s.loadType ?? ""} disabled={ro}
                        onChange={(e) => editSet(i, e.target.value ? { ...dropKey(s, "loadValue"), loadType: e.target.value as RoutineSet["loadType"] } : dropKey(s, "loadType", "loadValue"))}>
                        {LOAD_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                      </select>
                      {s.loadType && (
                        <NumInput label={s.loadType === "rpe" ? "RPE" : s.loadType === "percent_rm" ? "Porcentaje del RM" : "Peso en libras"} value={s.loadValue} min={1} max={s.loadType === "rpe" ? 10 : s.loadType === "percent_rm" ? 110 : 999} allowEmpty
                          placeholder={s.loadType === "rpe" ? "8" : s.loadType === "percent_rm" ? "75" : "60"} disabled={ro} width={64}
                          onCommit={(v) => editSet(i, v === null ? dropKey(s, "loadValue") : { loadValue: v })} />
                      )}
                    </span>
                  )}
                </td>
              )}
              <td className="we-x">
                <button type="button" className="we-icon" data-danger aria-label={`Quitar serie ${i + 1}`} disabled={ro || ex.sets.length <= 1} onClick={() => setSets(ex.sets.filter((_, j) => j !== i))}><Trash2Icon aria-hidden /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="we-ed-row">
        <button type="button" className="we-link" disabled={ro} onClick={() => setSets([...ex.sets, { ...(ex.sets[ex.sets.length - 1] ?? { setType: "reps" as const, targetReps: 10 }), setNumber: ex.sets.length + 1 }])}><PlusIcon aria-hidden />Serie</button>
        <button type="button" className="we-link" disabled={ro || ex.sets.length === 0} onClick={() => setSets([...ex.sets, { ...ex.sets[ex.sets.length - 1]!, setNumber: ex.sets.length + 1 }])}>Repetir la última</button>
      </div>

      {!evaluation && (
        <div className="we-ed-row we-ed-meta">
          <label className="we-field" style={{ width: 160 }}>
            <span className="we-lbl">Tempo</span>
            <input className="we-input" placeholder="3-1-1-0" value={ex.tempo ?? ""} disabled={ro} maxLength={20} onChange={(e) => patch({ tempo: e.target.value || undefined })} />
          </label>
          <label className="we-field" style={{ width: 110 }}>
            <span className="we-lbl">Descanso (s)</span>
            <NumInput label="Descanso después del ejercicio, en segundos" value={ex.restSeconds} min={1} allowEmpty disabled={ro} placeholder="sin descanso" onCommit={(v) => { patch({ restSeconds: v === null ? undefined : Math.round(v) }); if (v) p.onRestChange(Math.round(v)) }} width={96} />
          </label>
          <label className="we-field we-grow">
            <span className="we-lbl">Indicaciones</span>
            <input className="we-input" placeholder="Ej.: apóyate en la pared si pierdes el equilibrio" value={ex.notes ?? ""} disabled={ro} onChange={(e) => patch({ notes: e.target.value || undefined })} />
          </label>
        </div>
      )}
    </div>
  )
}

// ─── Circuito ────────────────────────────────────────────────────────────────

function BlockCard({ p, block, index, total }: { p: StrengthFlowProps; block: RoutineItemBlock; index: number; total: number }) {
  const drag = useNodeDrag(block.id, p.readOnly)
  const exercises = [...block.exercises].sort((a, b) => a.order - b.order)
  const letter = blockLetter(p.content, block.id)
  const patch = (x: Partial<RoutineItemBlock>) => p.mutate((c) => updateStrengthBlock(c, block.id, x))
  const name = block.name || "Circuito"
  const menu: MenuEntry[] = [
    { label: "Subir", icon: <ArrowUpIcon />, disabled: index === 0, onSelect: () => p.mutate((c) => shiftStrength(c, block.id, -1)) },
    { label: "Bajar", icon: <ArrowDownIcon />, disabled: index === total - 1, onSelect: () => p.mutate((c) => shiftStrength(c, block.id, 1)) },
    "sep",
    { label: "Duplicar", icon: <CopyIcon />, onSelect: () => p.mutate((c) => duplicateStrength(c, block.id, p.newId)) },
    "sep",
    { label: "Quitar circuito", icon: <Trash2Icon />, danger: true, onSelect: () => p.onRemove(block.id) },
  ]
  return (
    <article ref={drag.setNodeRef} className="we-block" data-bad={p.errorIds.has(block.id) || undefined} data-dragging={drag.isDragging || undefined}>
      <header className="we-block-head">
        {!p.readOnly && <button type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} className="we-grip" aria-label={`Arrastrar ${name}`}><GripVerticalIcon aria-hidden /></button>}
        <RepeatIcon className="we-block-icon" aria-hidden />
        {p.readOnly
          ? <span className="we-block-name we-block-name-ro">{name}</span>
          : <input className="we-block-name" value={block.name ?? ""} placeholder="Circuito" aria-label="Nombre del circuito" maxLength={60} onChange={(e) => patch({ name: e.target.value })} />}
        <div className="we-rounds" role="group" aria-label="Vueltas" data-ro={p.readOnly || undefined}>
          {!p.readOnly && <button type="button" aria-label="Menos vueltas" disabled={block.rounds <= 2} onClick={() => patch({ rounds: block.rounds - 1 })}><MinusIcon aria-hidden /></button>}
          <span><b>{block.rounds}</b> vueltas</span>
          {!p.readOnly && <button type="button" aria-label="Más vueltas" disabled={block.rounds >= 20} onClick={() => patch({ rounds: block.rounds + 1 })}><PlusIcon aria-hidden /></button>}
        </div>
        <InlineSeconds seconds={block.restBetweenRoundsSeconds} format={(s) => `${formatDuration(s)} entre vueltas`} label="Descanso entre vueltas" addLabel="Descanso entre vueltas" disabled={p.readOnly}
          onChange={(s) => patch({ restBetweenRoundsSeconds: s })} onClear={() => patch({ restBetweenRoundsSeconds: undefined })} />
        <span className="we-dots" aria-hidden>{Array.from({ length: block.rounds }, (_, i) => <i key={i} />)}</span>
        {!p.readOnly && <MenuButton label={`Acciones de ${name}`} items={menu} className="we-icon" />}
      </header>

      <ol className="we-block-rows" aria-label={`Ejercicios de ${name}`}>
        {exercises.map((ex, i) => <BlockExercise key={ex.id} p={p} ex={ex} blockId={block.id} key2={`${letter}${i + 1}`} last={i === exercises.length - 1} first={i === 0} />)}
      </ol>
      <EndDrop container={block.id} className="we-block-end">
        {!p.readOnly && (
          <CatalogPopoverButton kind="strength" label="Ejercicio en el circuito" className="we-add we-add-dashed" exercises={p.exercises} content={p.content} routineName={p.routineName} isEvaluation={p.isEvaluation}
            onAddExercise={(exerciseId) => p.mutate((c) => insertStrength(c, { ...newStrengthExercise(p.newId(), exerciseId, false), sets: [{ setNumber: 1, setType: "reps", targetReps: 10 }] }, { end: block.id }))}
            onAddBlock={p.onAddBlock} />
        )}
      </EndDrop>
    </article>
  )
}

function BlockExercise({ p, ex, blockId, key2, first, last }: { p: StrengthFlowProps; ex: RoutineExerciseContent; blockId: string; key2: string; first: boolean; last: boolean }) {
  const info = p.infoFor(ex.exerciseId)
  const drop = useRowDrop(ex.id)
  const drag = useNodeDrag(ex.id, p.readOnly)
  const open = flowIsOpen(p, ex.id)
  const next = ex.restSeconds ? `desc. ${formatDuration(ex.restSeconds)}` : last ? "fin de vuelta" : "sin descanso"
  void blockId
  return (
    <li ref={drop.setNodeRef} className="we-brow-wrap">
      {drop.line && <span className="we-dropline" aria-hidden />}
      <div ref={drag.setNodeRef} className="we-brow" data-open={open || undefined} data-bad={p.errorIds.has(ex.id) || undefined} data-dragging={drag.isDragging || undefined}>
        {!p.readOnly && <button type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} className="we-grip" aria-label={`Arrastrar ${info.name}`}><GripVerticalIcon aria-hidden /></button>}
        <button type="button" className="we-brow-main" aria-expanded={open} aria-controls={`we-ed-${ex.id}`} onClick={() => flowToggle(p, ex.id)}>
          <span className="we-key">{key2}</span>
          <span className="we-card-text"><b>{info.name}</b><small>{exerciseSummary({ ...ex, restSeconds: undefined })}</small></span>
          <span className="we-next">{next}</span>
          <ChevronDownIcon className="we-chev" aria-hidden />
        </button>
        {!p.readOnly && <MenuButton label={`Acciones de ${info.name}`} className="we-icon" items={exerciseMenu(p, ex.id, info, !first, !last)} />}
      </div>
      <div id={`we-ed-${ex.id}`} className="we-curtain" data-open={open || undefined}>
        <div className="we-curtain-in" inert={!open}>{open && (p.readOnly ? <ExerciseReadOnly ex={ex} /> : <ExerciseEditor p={p} ex={ex} />)}</div>
      </div>
    </li>
  )
}

export type { DropTarget }
