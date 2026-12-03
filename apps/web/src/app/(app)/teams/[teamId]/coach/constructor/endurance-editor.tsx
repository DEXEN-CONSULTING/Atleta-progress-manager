"use client"

// Editor manual de resistencia (V6): pasos y bloques de repetición con duración/distancia, zona y fase.
// La disciplina es la de la rutina (no se cambia). Valida con el schema compartido; guardar lo hace el panel.

import { useEffect, useState } from "react"
import type { EnduranceContent, EnduranceNode, EnduranceRepeat, EnduranceStep } from "@atleta/db/schema"
import { ChevronDownIcon, ChevronUpIcon, CopyIcon, PlusIcon, Trash2Icon } from "lucide-react"
import {
  MAX_REPEAT_TIMES, MEASURES, MIN_REPEAT_TIMES, PHASES, addNode, canNestRepeat, contentTotals, duplicateNode, environmentOptions, measureValue,
  moveNode, newRepeat, newStep, removeNode, setMeasure, setZone, stepSummary, updateNode, zoneOptions, type MeasureKind, type Phase, type Validation,
} from "./endurance-logic"
import { formatMinutes } from "./logic"

type Props = {
  content: EnduranceContent
  onChange: (next: EnduranceContent) => void
  zoneCount: number
  validation: Validation
  disabled?: boolean
}

export function EnduranceEditor({ content, onChange, zoneCount, validation, disabled }: Props) {
  const set = (steps: EnduranceNode[]) => onChange({ ...content, steps })
  const totals = contentTotals(content)
  const bad = new Set(validation.ok ? [] : validation.issues.map((i) => i.path))
  const envs = environmentOptions(content.discipline)

  return (
    <div className="cons-end">
      <div className="cons-end-top">
        <label className="cons-field">
          <span>Ambiente</span>
          <select
            value={content.environment ?? ""}
            disabled={disabled}
            onChange={(e) => {
              const { environment: _e, ...rest } = content
              onChange(e.target.value ? { ...rest, environment: e.target.value as EnduranceContent["environment"] } : rest)
            }}
          >
            <option value="">Sin indicar</option>
            {envs.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
        <p className="cons-end-total" aria-live="polite">
          {totals.durationSeconds > 0 ? <>≈ {formatMinutes(totals.durationSeconds / 60)}{totals.estimated ? " (aprox.)" : ""}</> : "Sin duración"}
          {totals.distanceMeters > 0 && <> · {(totals.distanceMeters / 1000).toFixed(1).replace(".", ",")} km</>}
        </p>
      </div>

      {content.steps.length === 0 ? (
        <p className="cons-muted">Esta sesión aún no tiene pasos. Agrega un paso o un bloque de repeticiones.</p>
      ) : (
        <ol className="cons-nodes" aria-label="Pasos de la sesión">
          {content.steps.map((n, i) => (
            <NodeRow key={n.id} node={n} index={i} depth={1} root={content.steps} set={set} zoneCount={zoneCount} bad={bad} disabled={disabled} />
          ))}
        </ol>
      )}

      <div className="cons-end-add">
        <button type="button" className="cons-btn" disabled={disabled} onClick={() => set(addNode(content.steps, null, newStep({ phase: content.steps.length === 0 ? "warmup" : "main" })))}>
          <PlusIcon aria-hidden /> Paso
        </button>
        <button type="button" className="cons-btn" disabled={disabled} onClick={() => set(addNode(content.steps, null, newRepeat()))}>
          <PlusIcon aria-hidden /> Bloque de repeticiones
        </button>
      </div>

      {!validation.ok && (
        <ul className="cons-issues" role="alert">
          {validation.issues.map((i, k) => <li key={k}>{i.message}</li>)}
        </ul>
      )}
    </div>
  )
}

function NodeRow({ node, index, depth, root, set, zoneCount, bad, disabled }: {
  node: EnduranceNode
  index: number
  depth: number
  root: EnduranceNode[]
  set: (steps: EnduranceNode[]) => void
  zoneCount: number
  bad: Set<string>
  disabled?: boolean
}) {
  const tools = (
    <div className="cons-tools">
      <button type="button" className="cons-ico" aria-label={`Subir ${node.type === "repeat" ? "bloque" : "paso"} ${index + 1}`} disabled={disabled} onClick={() => set(moveNode(root, node.id, -1))}><ChevronUpIcon aria-hidden /></button>
      <button type="button" className="cons-ico" aria-label={`Bajar ${node.type === "repeat" ? "bloque" : "paso"} ${index + 1}`} disabled={disabled} onClick={() => set(moveNode(root, node.id, 1))}><ChevronDownIcon aria-hidden /></button>
      <button type="button" className="cons-ico" aria-label={`Duplicar ${node.type === "repeat" ? "bloque" : "paso"} ${index + 1}`} disabled={disabled} onClick={() => set(duplicateNode(root, node.id))}><CopyIcon aria-hidden /></button>
      <button type="button" className="cons-ico" aria-label={`Quitar ${node.type === "repeat" ? "bloque" : "paso"} ${index + 1}`} disabled={disabled} onClick={() => set(removeNode(root, node.id))}><Trash2Icon aria-hidden /></button>
    </div>
  )

  if (node.type === "repeat") {
    const r: EnduranceRepeat = node
    return (
      <li className={`cons-node cons-repeat${bad.has(r.id) ? " is-bad" : ""}`}>
        <div className="cons-node-head">
          <span className="cons-node-n">Bloque {index + 1}</span>
          <NumField label="Repeticiones" value={r.times} min={MIN_REPEAT_TIMES} max={MAX_REPEAT_TIMES} step={1} disabled={disabled}
            onCommit={(v) => set(updateNode(root, r.id, (x) => ({ ...(x as EnduranceRepeat), times: v })))} />
          <NumField label="Pausa entre repeticiones (s)" value={r.restAfterSeconds ?? null} min={0} step={5} optional disabled={disabled}
            onCommit={(v) => set(updateNode(root, r.id, (x) => {
              const { restAfterSeconds: _r, ...rest } = x as EnduranceRepeat
              return v ? { ...rest, restAfterSeconds: v } : rest
            }))} />
          {tools}
        </div>
        <ol className="cons-nodes" aria-label={`Pasos del bloque ${index + 1}`}>
          {r.steps.map((c, i) => (
            <NodeRow key={c.id} node={c} index={i} depth={depth + 1} root={root} set={set} zoneCount={zoneCount} bad={bad} disabled={disabled} />
          ))}
        </ol>
        <div className="cons-end-add">
          <button type="button" className="cons-btn" disabled={disabled} onClick={() => set(addNode(root, r.id, newStep()))}><PlusIcon aria-hidden /> Paso en el bloque</button>
          {canNestRepeat(root, r.id) && (
            <button type="button" className="cons-btn" disabled={disabled} onClick={() => set(addNode(root, r.id, newRepeat()))}><PlusIcon aria-hidden /> Bloque anidado</button>
          )}
        </div>
      </li>
    )
  }

  const s: EnduranceStep = node
  const patch = (fn: (x: EnduranceStep) => EnduranceStep) => set(updateNode(root, s.id, (x) => fn(x as EnduranceStep)))
  const zones = zoneOptions(zoneCount)
  const m = s.measure
  return (
    <li className={`cons-node${bad.has(s.id) ? " is-bad" : ""}`}>
      <div className="cons-node-head">
        <span className="cons-node-n">Paso {index + 1}</span>
        <span className="cons-node-sum">{stepSummary(s)}</span>
        {tools}
      </div>
      <div className="cons-grid">
        <label className="cons-field">
          <span>Fase</span>
          <select value={s.phase} disabled={disabled} onChange={(e) => patch((x) => ({ ...x, phase: e.target.value as Phase }))}>
            {PHASES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </label>
        <label className="cons-field">
          <span>Medida</span>
          <select value={m.kind} disabled={disabled} onChange={(e) => patch((x) => setMeasure(x, e.target.value as MeasureKind, measureValue(x) ?? undefined))}>
            {MEASURES.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
        {m.kind !== "open" && (
          <NumField label={m.kind === "time" ? "Duración (min)" : "Distancia (m)"} value={measureValue(s)} min={m.kind === "time" ? 0.5 : 1} step={m.kind === "time" ? 0.5 : 25} disabled={disabled}
            onCommit={(v) => patch((x) => setMeasure(x, m.kind, v))} />
        )}
        <label className="cons-field">
          <span>Zona</span>
          <select value={s.target?.zone ?? ""} disabled={disabled}
            onChange={(e) => patch((x) => setZone(x, e.target.value ? Number(e.target.value) : null, x.target?.zoneTo))}>
            <option value="">Sin zona</option>
            {zones.map((z) => <option key={z} value={z}>Z{z}</option>)}
          </select>
        </label>
        {s.target?.zone !== undefined && (
          <label className="cons-field">
            <span>Hasta zona</span>
            <select value={s.target.zoneTo ?? ""} disabled={disabled}
              onChange={(e) => patch((x) => setZone(x, x.target!.zone!, e.target.value ? Number(e.target.value) : null))}>
              <option value="">Una sola</option>
              {zones.filter((z) => z > s.target!.zone!).map((z) => <option key={z} value={z}>Z{z}</option>)}
            </select>
          </label>
        )}
        <label className="cons-field cons-wide">
          <span>Nota del paso</span>
          <input type="text" maxLength={500} value={s.label ?? ""} disabled={disabled} placeholder="Opcional"
            onChange={(e) => patch((x) => {
              const { label: _l, ...rest } = x
              return e.target.value ? { ...rest, label: e.target.value } : rest
            })} />
        </label>
      </div>
    </li>
  )
}

/** Campo numérico con texto local: acepta coma decimal y borrar sin saltos; confirma solo valores dentro del rango y al salir vuelve al valor guardado. */
function NumField({ label, value, onCommit, min, max, optional, disabled }: {
  label: string
  value: number | null
  onCommit: (v: number) => void
  min?: number
  max?: number
  step?: number
  optional?: boolean
  disabled?: boolean
}) {
  const [text, setText] = useState(value === null ? "" : String(value))
  useEffect(() => { setText(value === null ? "" : String(value)) }, [value])
  const t = text.trim().replace(",", ".")
  const invalid = t !== "" && (!Number.isFinite(Number(t)) || (min !== undefined && Number(t) < min && !(optional && Number(t) === 0)) || (max !== undefined && Number(t) > max))
  return (
    <label className="cons-field">
      <span>{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        disabled={disabled}
        aria-invalid={invalid}
        onBlur={() => setText(value === null ? "" : String(value))}
        onChange={(e) => {
          setText(e.target.value)
          const v = e.target.value.trim().replace(",", ".")
          if (v === "") { if (optional) onCommit(0); return }
          const n = Number(v)
          if (!Number.isFinite(n)) return
          if (min !== undefined && n < min && !(optional && n === 0)) return
          if (max !== undefined && n > max) return
          onCommit(n)
        }}
      />
    </label>
  )
}
