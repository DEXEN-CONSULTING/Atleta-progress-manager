"use client"

// Flujo de natación, ciclismo y carrera (docs/diseno/editor-entrenamientos.md §4.2): mismo riel y tarjetas que
// fuerza; la tarjeta cerrada muestra la zona y la notación del paso, y la abierta es el editor del paso en dos
// columnas. Los bloques de repetición llevan un contorno discontinuo y contienen sus pasos (máximo 2 niveles).

import { MenuButton, type MenuEntry } from "@/components/coach-ui/menu"
import { zoneColorVar, zoneInkIsLight } from "@/components/coach-ui/logic"
import { canNestRepeat, MAX_REPEAT_TIMES, MIN_REPEAT_TIMES, newRepeat, newStep, updateNode, moveNode, duplicateNode, addNode } from "@/app/(app)/teams/[teamId]/coach/constructor/endurance-logic"
import { DurationInput, NumInput, Segmented } from "./atoms"
import { asZoneCount } from "./catalog"
import { EndDrop, useNodeDrag, useRowDrop } from "./dnd"
import { StepReadOnly } from "./readonly-detail"
import { flowIsOpen, flowToggle } from "./readonly-logic"
import { formatStart, nodeSeconds, nodeText, nodeZone, phaseName, ROOT } from "./flow-logic"
import {
  changeMeasureKind, EQUIPMENT, setProgressive, setProgressiveTo, setRest, setStepText, setSwim, setTargetField, STROKES, toggleEquipment, VARIANTS,
} from "./step-logic"
import { setStepZone } from "./profile-logic"
import { FlowRow } from "./strength-flow"
import type { EnduranceContent, EnduranceNode, EnduranceRepeat, EnduranceStep } from "@atleta/db/schema"
import { formatDuration } from "@atleta/endurance"
import { ArrowDownIcon, ArrowUpIcon, BookmarkPlusIcon, ChevronDownIcon, CopyIcon, GripVerticalIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { useMemo, type ReactNode } from "react"

export type EnduranceFlowProps = {
  content: EnduranceContent
  mutate: (fn: (c: EnduranceContent) => EnduranceContent) => void
  zoneCount: number
  readOnly: boolean
  compact: boolean
  openId: string | null
  setOpenId: (id: string | null) => void
  /** Vista previa: varias tarjetas abiertas a la vez (manda este conjunto y `onToggle`). */
  openIds?: ReadonlySet<string>
  onToggle?: (id: string) => void
  onRemove: (id: string) => void
  newId: () => string
  errorIds: Set<string>
  /** Botones "+ Paso" y "+ Bloque" bajo el flujo (el modo compacto agrega el menú del catálogo). */
  addBar: ReactNode
  /** Guardar un paso o bloque como pieza del equipo (solo si el editor conoce el equipo). */
  onSavePiece?: (id: string) => void
}

const PHASE_ORDER: EnduranceStep["phase"][] = ["warmup", "main", "drills", "cooldown", "recovery"]

const containsId = (n: EnduranceNode, id: string): boolean => n.id === id || (n.type === "repeat" && n.steps.some((c) => containsId(c, id)))
/** El punto del riel se rellena si la tarjeta (o algo dentro de ella) está abierta. */
const rowHasOpen = (p: EnduranceFlowProps, n: EnduranceNode): boolean => (p.openIds ? [...p.openIds].some((id) => containsId(n, id)) : p.openId !== null && containsId(n, p.openId))

export function EnduranceFlow(p: EnduranceFlowProps) {
  const rows = useMemo(() => {
    let at = 0
    return p.content.steps.map((n) => {
      const seconds = nodeSeconds(p.content, n)
      const row = { node: n, start: at }
      at += seconds
      return row
    })
  }, [p.content])
  const count = asZoneCount(p.zoneCount)
  return (
    <ol className="we-flow" aria-label="Pasos del entrenamiento">
      {rows.map(({ node, start }, idx) => (
        <FlowRow key={node.id} id={node.id} start={start} compact={p.compact} last={idx === rows.length - 1} open={rowHasOpen(p, node)}
          color={zoneBorder(count, nodeZone(node), p.zoneCount)}>
          <NodeCard p={p} node={node} index={idx} total={rows.length} start={start} />
        </FlowRow>
      ))}
      <li className="we-row we-row-end">
        <span className="we-time" />
        <span className="we-rail" aria-hidden />
        <EndDrop container={ROOT} className="we-end">{p.addBar}</EndDrop>
      </li>
    </ol>
  )
}

const zoneBorder = (count: ReturnType<typeof asZoneCount>, zone: number | null, total: number) => (zone === null ? undefined : zoneColorVar(count, Math.min(zone, total)))

function ZoneBox({ zone, zoneCount }: { zone: number | null; zoneCount: number }) {
  const count = asZoneCount(zoneCount)
  if (zone === null) return <span className="we-zonebox we-zonebox-none" aria-label="Sin zona">—</span>
  const z = Math.min(zone, zoneCount)
  return <span className="we-zonebox" style={{ background: zoneColorVar(count, z), color: zoneInkIsLight(count, z) ? "#fff" : "var(--cu-ink)" }}>Z{zone}</span>
}

function nodeMenu(p: EnduranceFlowProps, id: string, canUp: boolean, canDown: boolean): MenuEntry[] {
  return [
    { label: "Subir", icon: <ArrowUpIcon />, disabled: !canUp, onSelect: () => p.mutate((c) => ({ ...c, steps: moveNode(c.steps, id, -1) })) },
    { label: "Bajar", icon: <ArrowDownIcon />, disabled: !canDown, onSelect: () => p.mutate((c) => ({ ...c, steps: moveNode(c.steps, id, 1) })) },
    "sep",
    { label: "Duplicar", icon: <CopyIcon />, onSelect: () => p.mutate((c) => ({ ...c, steps: duplicateNode(c.steps, id, p.newId) })) },
    p.onSavePiece && { label: "Guardar como pieza del equipo", icon: <BookmarkPlusIcon />, onSelect: () => p.onSavePiece?.(id) },
    "sep",
    { label: "Quitar", icon: <Trash2Icon />, danger: true, onSelect: () => p.onRemove(id) },
  ]
}

function NodeCard({ p, node, index, total, start }: { p: EnduranceFlowProps; node: EnduranceNode; index: number; total: number; start: number }) {
  return node.type === "repeat"
    ? <RepeatCard p={p} node={node} index={index} total={total} start={start} />
    : <StepCard p={p} step={node} index={index} total={total} start={start} />
}

// ─── Paso (raíz) ─────────────────────────────────────────────────────────────

function StepCard({ p, step, index, total, start }: { p: EnduranceFlowProps; step: EnduranceStep; index: number; total: number; start: number }) {
  const open = flowIsOpen(p, step.id)
  const drag = useNodeDrag(step.id, p.readOnly)
  const text = nodeText(p.content, step)
  const meta = [p.compact ? formatStart(start) : null, text.meta].filter(Boolean).join(" · ")
  return (
    <article id={`we-node-${step.id}`} ref={drag.setNodeRef} className="we-card" data-open={open || undefined} data-bad={p.errorIds.has(step.id) || undefined} data-dragging={drag.isDragging || undefined}>
      <div className="we-card-head">
        {!p.readOnly && <button type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} className="we-grip" aria-label={`Arrastrar paso ${index + 1}`}><GripVerticalIcon aria-hidden /></button>}
        <button type="button" className="we-card-main" aria-expanded={open} aria-controls={`we-ed-${step.id}`} onClick={() => flowToggle(p, step.id)}>
          <ZoneBox zone={step.target?.zone ?? null} zoneCount={p.zoneCount} />
          <span className="we-card-text"><em>{phaseName(step.phase)}</em><b>{text.main}</b></span>
          {meta && <span className="we-meta">{meta}</span>}
          <ChevronDownIcon className="we-chev" aria-hidden />
        </button>
        {!p.readOnly && <MenuButton label={`Acciones del paso ${index + 1}`} className="we-icon" items={nodeMenu(p, step.id, index > 0, index < total - 1)} />}
      </div>
      <div id={`we-ed-${step.id}`} className="we-curtain" data-open={open || undefined}>
        <div className="we-curtain-in" inert={!open}>{open && (p.readOnly ? <StepReadOnly step={step} discipline={p.content.discipline} /> : <StepEditor p={p} step={step} />)}</div>
      </div>
    </article>
  )
}

// ─── Bloque de repeticiones ──────────────────────────────────────────────────

function RepeatCard({ p, node, index, total, start }: { p: EnduranceFlowProps; node: EnduranceRepeat; index: number; total: number; start: number }) {
  // En la vista previa (varias abiertas) el bloque se abre y se cierra por sí mismo; en el editor sigue a su paso abierto
  const expanded = p.openIds ? p.openIds.has(node.id) : p.openId !== null && containsId(node, p.openId)
  const drag = useNodeDrag(node.id, p.readOnly)
  const text = nodeText(p.content, node)
  const meta = [p.compact ? formatStart(start) : null, text.meta].filter(Boolean).join(" · ")
  const patch = (x: Partial<EnduranceRepeat>) => p.mutate((c) => ({ ...c, steps: updateNode(c.steps, node.id, (n) => ({ ...(n as EnduranceRepeat), ...x })) }))
  const nest = canNestRepeat(p.content.steps, node.id)
  return (
    <article id={`we-node-${node.id}`} ref={drag.setNodeRef} className="we-card we-card-repeat" data-open={expanded || undefined} data-bad={p.errorIds.has(node.id) || undefined} data-dragging={drag.isDragging || undefined}>
      <div className="we-card-head">
        {!p.readOnly && <button type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} className="we-grip" aria-label={`Arrastrar bloque ${index + 1}`}><GripVerticalIcon aria-hidden /></button>}
        <button type="button" className="we-card-main" aria-expanded={expanded} aria-controls={`we-ed-${node.id}`} onClick={() => flowToggle(p, node.id)}>
          <ZoneBox zone={nodeZone(node)} zoneCount={p.zoneCount} />
          <span className="we-card-text"><em>Bloque de repeticiones</em><b>{text.main}</b></span>
          {meta && <span className="we-meta">{meta}</span>}
          <ChevronDownIcon className="we-chev" aria-hidden />
        </button>
        {!p.readOnly && <MenuButton label={`Acciones del bloque ${index + 1}`} className="we-icon" items={nodeMenu(p, node.id, index > 0, index < total - 1)} />}
      </div>
      <div id={`we-ed-${node.id}`} className="we-curtain" data-open={expanded || undefined}>
        <div className="we-curtain-in" inert={!expanded}>
          {expanded && (
            <div className="we-ed">
              {p.readOnly ? (
                <dl className="we-ro-list">
                  <div><dt>Repetir el bloque</dt><dd>{node.times} veces</dd></div>
                  {node.restAfterSeconds ? <div><dt>Descanso entre series</dt><dd>{formatDuration(node.restAfterSeconds)}</dd></div> : null}
                </dl>
              ) : (
              <div className="we-strip">
                <label className="we-inline">Repetir el bloque
                  <NumInput label="Veces que se repite el bloque" value={node.times} min={MIN_REPEAT_TIMES} max={MAX_REPEAT_TIMES} disabled={p.readOnly} width={56} onCommit={(v) => { if (v !== null) patch({ times: Math.round(v) }) }} />
                  veces
                </label>
                <label className="we-inline">Descanso entre series
                  <DurationInput label="Descanso entre series" seconds={node.restAfterSeconds} allowEmpty placeholder="sin descanso" disabled={p.readOnly}
                    onCommit={(s) => { const { restAfterSeconds: _r, ...rest } = node; p.mutate((c) => ({ ...c, steps: updateNode(c.steps, node.id, () => (s ? { ...rest, restAfterSeconds: s } : rest)) })) }} />
                </label>
              </div>
              )}
              <ol className="we-block-rows" aria-label={`Pasos del bloque ${index + 1}`}>
                {node.steps.map((c, i) => (
                  <ChildRow key={c.id} p={p} node={c} index={i} total={node.steps.length} />
                ))}
              </ol>
              {!p.readOnly && (
                <EndDrop container={node.id} className="we-block-end">
                  <div className="we-addbar">
                    <button type="button" className="we-add we-add-dashed" onClick={() => { const s = newStep({ newId: p.newId }); p.mutate((c) => ({ ...c, steps: addNode(c.steps, node.id, s) })); p.setOpenId(s.id) }}><PlusIcon aria-hidden />Paso en el bloque</button>
                    {nest && <button type="button" className="we-add we-add-dashed" onClick={() => { const r = newRepeat({ newId: p.newId }); p.mutate((c) => ({ ...c, steps: addNode(c.steps, node.id, r) })); p.setOpenId(r.id) }}><PlusIcon aria-hidden />Bloque anidado</button>}
                  </div>
                </EndDrop>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

/** Hijo de un bloque: fila compacta (zona, notación, ▾) que al abrirse muestra el editor del paso. Un bloque anidado se pinta como bloque. */
function ChildRow({ p, node, index, total }: { p: EnduranceFlowProps; node: EnduranceNode; index: number; total: number }) {
  const drop = useRowDrop(node.id)
  const drag = useNodeDrag(node.id, p.readOnly)
  if (node.type === "repeat") {
    return (
      <li ref={drop.setNodeRef} className="we-brow-wrap">
        {drop.line && <span className="we-dropline" aria-hidden />}
        <RepeatCard p={p} node={node} index={index} total={total} start={0} />
      </li>
    )
  }
  const open = flowIsOpen(p, node.id)
  const text = nodeText(p.content, node)
  return (
    <li ref={drop.setNodeRef} className="we-brow-wrap" id={`we-node-${node.id}`}>
      {drop.line && <span className="we-dropline" aria-hidden />}
      <div ref={drag.setNodeRef} className="we-brow" data-open={open || undefined} data-bad={p.errorIds.has(node.id) || undefined} data-dragging={drag.isDragging || undefined}>
        {!p.readOnly && <button type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} className="we-grip" aria-label={`Arrastrar paso ${index + 1} del bloque`}><GripVerticalIcon aria-hidden /></button>}
        <button type="button" className="we-brow-main" aria-expanded={open} aria-controls={`we-ed-${node.id}`} onClick={() => flowToggle(p, node.id)}>
          <ZoneBox zone={node.target?.zone ?? null} zoneCount={p.zoneCount} />
          <span className="we-card-text"><em>{phaseName(node.phase)}</em><b>{text.main}</b></span>
          {text.meta && <span className="we-meta">{text.meta}</span>}
          <ChevronDownIcon className="we-chev" aria-hidden />
        </button>
        {!p.readOnly && <MenuButton label={`Acciones del paso ${index + 1} del bloque`} className="we-icon" items={nodeMenu(p, node.id, index > 0, index < total - 1)} />}
      </div>
      <div id={`we-ed-${node.id}`} className="we-curtain" data-open={open || undefined}>
        <div className="we-curtain-in" inert={!open}>{open && (p.readOnly ? <StepReadOnly step={node} discipline={p.content.discipline} /> : <StepEditor p={p} step={node} />)}</div>
      </div>
    </li>
  )
}

// ─── Editor del paso (tarjeta abierta) ───────────────────────────────────────

function StepEditor({ p, step }: { p: EnduranceFlowProps; step: EnduranceStep }) {
  const d = p.content.discipline
  const ro = p.readOnly
  const patch = (fn: (s: EnduranceStep) => EnduranceStep) => p.mutate((c) => ({ ...c, steps: updateNode(c.steps, step.id, (n) => fn(n as EnduranceStep)) }))
  const t = step.target
  const m = step.measure
  const count = asZoneCount(p.zoneCount)
  const zones = Array.from({ length: p.zoneCount }, (_, i) => i + 1)

  return (
    <div className="we-ed">
      <div className="we-grid2">
        <section className="we-sec">
          <h4 className="we-lbl">Fase</h4>
          <div className="we-chips" role="radiogroup" aria-label="Fase">
            {PHASE_ORDER.map((ph) => <button key={ph} type="button" role="radio" aria-checked={step.phase === ph} disabled={ro} className="we-chip" onClick={() => patch((s) => ({ ...s, phase: ph }))}>{phaseName(ph)}</button>)}
          </div>
        </section>
        <section className="we-sec">
          <h4 className="we-lbl">Se mide por</h4>
          <div className="we-ed-row">
            <Segmented<"distance" | "time" | "open"> label="Se mide por" value={m.kind} disabled={ro}
              options={[{ key: "distance", label: "Distancia" }, { key: "time", label: "Tiempo" }, { key: "open", label: "Sin medida" }]}
              onChange={(k) => patch((s) => changeMeasureKind(s, k, d))} />
            {m.kind === "distance" && <><NumInput label="Distancia en metros" value={m.meters} min={1} disabled={ro} width={84} onCommit={(v) => { if (v !== null) patch((s) => ({ ...s, measure: { kind: "distance", meters: Math.round(v) } })) }} /><span className="we-hint">m</span></>}
            {m.kind === "time" && <><DurationInput label="Duración en minutos o m:ss" seconds={m.seconds} unit="min" disabled={ro} width={84} onCommit={(s2) => { if (s2) patch((s) => ({ ...s, measure: { kind: "time", seconds: s2 } })) }} /><span className="we-hint">min</span></>}
          </div>
        </section>
      </div>

      <section className="we-sec">
        <h4 className="we-lbl">Intensidad</h4>
        <div className="we-zones" role="radiogroup" aria-label="Zona">
          {zones.map((z) => (
            <button key={z} type="button" role="radio" aria-checked={t?.zone === z} aria-label={`Zona ${z}`} disabled={ro} className="we-zone" data-on={t?.zone === z || undefined}
              style={{ background: zoneColorVar(count, z), color: zoneInkIsLight(count, z) ? "#fff" : "var(--cu-ink)" }}
              onClick={() => patch((s) => (s.target?.zone === z ? setStepZone2(s, null) : setStepZone(s, z)))}>Z{z}</button>
          ))}
          <span className="we-zones-sep" aria-hidden />
          <button type="button" className="we-chip" aria-pressed={!!t?.progressive} disabled={ro || t?.zone === undefined} title={t?.zone === undefined ? "Elige una zona primero" : undefined}
            onClick={() => patch((s) => setProgressive(s, !s.target?.progressive, p.zoneCount))}>Progresivo</button>
          {t?.progressive && t.zone !== undefined && (
            <label className="we-inline">hasta
              <select className="we-input" aria-label="Zona final del progresivo" value={t.zoneTo ?? ""} disabled={ro} onChange={(e) => patch((s) => setProgressiveTo(s, Number(e.target.value)))}>
                {zones.filter((z) => z > t.zone!).map((z) => <option key={z} value={z}>Z{z}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="we-ed-row we-alt">
          <label className="we-inline">RPE
            <NumInput label="RPE de 1 a 10" value={t?.rpe} min={1} max={10} allowEmpty placeholder="—" disabled={ro} width={52} onCommit={(v) => patch((s) => setTargetField(s, "rpe", v === null ? null : Math.round(v)))} />
          </label>
          {d === "swim" && (
            <label className="we-inline">Ritmo /100 m
              <DurationInput label="Ritmo por 100 metros (m:ss)" seconds={t?.paceSecondsPer100m} allowEmpty placeholder="1:45" disabled={ro} onCommit={(v) => patch((s) => setTargetField(s, "paceSecondsPer100m", v))} />
            </label>
          )}
          {d === "run" && (
            <label className="we-inline">Ritmo min/km
              <DurationInput label="Ritmo por kilómetro (m:ss)" seconds={t?.paceSecondsPerKm} allowEmpty placeholder="5:30" disabled={ro} onCommit={(v) => patch((s) => setTargetField(s, "paceSecondsPerKm", v))} />
            </label>
          )}
          {d === "bike" && (
            <>
              <label className="we-inline">% FTP
                <NumInput label="Porcentaje del FTP" value={t?.powerPctFtp} min={20} max={250} allowEmpty placeholder="90" disabled={ro} width={60} onCommit={(v) => patch((s) => setTargetField(s, "powerPctFtp", v))} />
              </label>
              <label className="we-inline">Cadencia
                <NumInput label="Cadencia mínima en rpm" value={t?.cadenceRpm?.[0]} min={20} max={220} allowEmpty placeholder="90" disabled={ro} width={52}
                  onCommit={(v) => patch((s) => setTargetField(s, "cadenceRpm", v === null ? null : [Math.round(v), Math.max(Math.round(v), s.target?.cadenceRpm?.[1] ?? Math.round(v))]))} />
                –
                <NumInput label="Cadencia máxima en rpm" value={t?.cadenceRpm?.[1]} min={20} max={220} allowEmpty placeholder="100" disabled={ro || !t?.cadenceRpm} width={52}
                  onCommit={(v) => patch((s) => (v === null || !s.target?.cadenceRpm ? s : setTargetField(s, "cadenceRpm", [Math.min(s.target.cadenceRpm[0], Math.round(v)), Math.round(v)])))} />
                rpm
              </label>
            </>
          )}
        </div>
      </section>

      <div className="we-grid2">
        <section className="we-sec">
          <h4 className="we-lbl">Descanso</h4>
          <div className="we-ed-row">
            <Segmented<"none" | "rest" | "sendoff"> label="Descanso" value={step.rest?.kind ?? "none"} disabled={ro}
              options={[
                { key: "none", label: "Sin descanso" }, { key: "rest", label: "Fijo" },
                ...(d === "swim" ? [{ key: "sendoff" as const, label: "Salida c/", disabled: m.kind === "open", title: m.kind === "open" ? "La salida necesita una medida" : undefined }] : []),
              ]}
              onChange={(k) => patch((s) => setRest(s, k === "none" ? null : k, s.rest?.seconds))} />
            {step.rest && <DurationInput label={step.rest.kind === "rest" ? "Descanso en segundos o m:ss" : "Salida cada (m:ss)"} seconds={step.rest.seconds} disabled={ro}
              onCommit={(v) => { if (v) patch((s) => setRest(s, s.rest?.kind ?? "rest", v)) }} />}
          </div>
        </section>
        {d === "swim" && (
          <section className="we-sec">
            <h4 className="we-lbl">Estilo y material</h4>
            <div className="we-chips" role="group" aria-label="Estilo">
              {STROKES.map((o) => <button key={o.key} type="button" className="we-chip" aria-pressed={step.swim?.stroke === o.key} disabled={ro} onClick={() => patch((s) => setSwim(s, { stroke: s.swim?.stroke === o.key ? null : o.key }))}>{o.label}</button>)}
            </div>
            <div className="we-chips" role="group" aria-label="Variante">
              {VARIANTS.map((o) => <button key={o.key} type="button" className="we-chip" aria-pressed={step.swim?.variant === o.key} disabled={ro} onClick={() => patch((s) => setSwim(s, { variant: s.swim?.variant === o.key ? null : o.key }))}>{o.label}</button>)}
            </div>
            <div className="we-chips" role="group" aria-label="Material">
              {EQUIPMENT.map((o) => <button key={o.key} type="button" className="we-chip" aria-pressed={!!step.swim?.equipment?.includes(o.key)} disabled={ro} onClick={() => patch((s) => toggleEquipment(s, o.key))}>{o.label}</button>)}
            </div>
          </section>
        )}
      </div>

      <div className="we-ed-row we-ed-meta">
        <label className="we-field we-grow"><span className="we-lbl">Indicaciones</span>
          <input className="we-input" placeholder="Ej.: nada largo y relajado" maxLength={500} value={step.notes ?? ""} disabled={ro} onChange={(e) => patch((s) => setStepText(s, "notes", e.target.value))} />
        </label>
        <label className="we-field" style={{ width: 200 }}><span className="we-lbl">Etiqueta (opcional)</span>
          <input className="we-input" maxLength={500} value={step.label ?? ""} disabled={ro} onChange={(e) => patch((s) => setStepText(s, "label", e.target.value))} />
        </label>
      </div>
    </div>
  )
}

/** Quita la zona (y el rango/progresivo) conservando el resto del objetivo. */
function setStepZone2(step: EnduranceStep, _zone: null): EnduranceStep {
  const { target, ...rest } = step
  if (!target) return step
  const { zone: _z, zoneTo: _t, progressive: _p, ...others } = target
  return Object.keys(others).length ? { ...rest, target: others } : rest
}

