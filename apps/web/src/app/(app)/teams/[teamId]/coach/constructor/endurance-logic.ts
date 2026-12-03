// Lógica pura del editor manual de resistencia (V6, D17). Opera sobre `EnduranceContent` (v: 2) y valida con el
// schema que ya usa la API (`enduranceContentSchema`), así lo que se guarda desde la web es lo mismo que acepta el MCP.

import { ENDURANCE_ENVIRONMENTS, enduranceContentSchema, MAX_REPEAT_DEPTH, MAX_REPEAT_TIMES, MAX_SESSION_SECONDS, MIN_REPEAT_TIMES } from "@atleta/api/endurance-schema"
import { estimate, type EnduranceEstimate } from "@atleta/endurance"
import type { EnduranceContent, EnduranceNode, EnduranceRepeat, EnduranceStep } from "@atleta/db/schema"

export type EnduranceDiscipline = EnduranceContent["discipline"]
export type Phase = EnduranceStep["phase"]
export type MeasureKind = EnduranceStep["measure"]["kind"]

export const PHASES: { key: Phase; label: string }[] = [
  { key: "warmup", label: "Calentamiento" },
  { key: "main", label: "Principal" },
  { key: "drills", label: "Técnica" },
  { key: "recovery", label: "Recuperación" },
  { key: "cooldown", label: "Vuelta a la calma" },
]
export const phaseLabel = (p: Phase) => PHASES.find((x) => x.key === p)?.label ?? p

export const MEASURES: { key: MeasureKind; label: string }[] = [
  { key: "time", label: "Tiempo" },
  { key: "distance", label: "Distancia" },
  { key: "open", label: "Libre" },
]

const ENV_LABELS: Record<string, string> = {
  pool_25: "Alberca 25 m", pool_50: "Alberca 50 m", open_water: "Aguas abiertas", indoor: "Interior", outdoor: "Exterior", track: "Pista", trail: "Montaña",
}
export const environmentOptions = (d: EnduranceDiscipline) => ENDURANCE_ENVIRONMENTS[d].map((key) => ({ key, label: ENV_LABELS[key] ?? key }))

export { MAX_REPEAT_TIMES, MIN_REPEAT_TIMES }

type IdGen = () => string
const defaultId: IdGen = () => crypto.randomUUID()

export const emptyContent = (discipline: EnduranceDiscipline): EnduranceContent => ({ v: 2, format: "endurance", discipline, steps: [] })

export function newStep(opts: { phase?: Phase; seconds?: number; zone?: number; newId?: IdGen } = {}): EnduranceStep {
  return {
    type: "step",
    id: (opts.newId ?? defaultId)(),
    phase: opts.phase ?? "main",
    measure: { kind: "time", seconds: opts.seconds ?? 600 },
    ...(opts.zone !== undefined ? { target: { zone: opts.zone } } : {}),
  }
}

export function newRepeat(opts: { newId?: IdGen } = {}): EnduranceRepeat {
  const newId = opts.newId ?? defaultId
  return { type: "repeat", id: newId(), times: 4, steps: [newStep({ newId, seconds: 180, zone: 4 }), { ...newStep({ newId, seconds: 120, zone: 1, phase: "recovery" }) }] }
}

// ---------- Operaciones sobre el árbol (inmutables, por id) ----------

function mapNodes(nodes: EnduranceNode[], fn: (n: EnduranceNode) => EnduranceNode | null): EnduranceNode[] {
  const out: EnduranceNode[] = []
  for (const n of nodes) {
    const r = fn(n)
    if (!r) continue
    out.push(r.type === "repeat" ? { ...r, steps: mapNodes(r.steps, fn) } : r)
  }
  return out
}

export const updateNode = (nodes: EnduranceNode[], id: string, patch: (n: EnduranceNode) => EnduranceNode): EnduranceNode[] =>
  mapNodes(nodes, (n) => (n.id === id ? patch(n) : n))

export const removeNode = (nodes: EnduranceNode[], id: string): EnduranceNode[] => mapNodes(nodes, (n) => (n.id === id ? null : n))

/** Agrega al final de la raíz (`parentId` null) o dentro del bloque `parentId`. */
export function addNode(nodes: EnduranceNode[], parentId: string | null, node: EnduranceNode): EnduranceNode[] {
  if (parentId === null) return [...nodes, node]
  return mapNodes(nodes, (n) => (n.type === "repeat" && n.id === parentId ? { ...n, steps: [...n.steps, node] } : n))
}

/** Sube (-1) o baja (+1) un nodo dentro de su lista. */
export function moveNode(nodes: EnduranceNode[], id: string, delta: -1 | 1): EnduranceNode[] {
  const swap = (list: EnduranceNode[]): EnduranceNode[] => {
    const i = list.findIndex((n) => n.id === id)
    if (i >= 0) {
      const j = i + delta
      if (j < 0 || j >= list.length) return list
      const copy = [...list]
      ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
      return copy
    }
    return list.map((n) => (n.type === "repeat" ? { ...n, steps: swap(n.steps) } : n))
  }
  return swap(nodes)
}

/** Copia de un nodo con ids nuevos, justo después del original. */
export function duplicateNode(nodes: EnduranceNode[], id: string, newId: IdGen = defaultId): EnduranceNode[] {
  const clone = (n: EnduranceNode): EnduranceNode => (n.type === "repeat" ? { ...n, id: newId(), steps: n.steps.map(clone) } : { ...n, id: newId() })
  const dup = (list: EnduranceNode[]): EnduranceNode[] =>
    list.flatMap((n) => {
      const inner = n.type === "repeat" ? { ...n, steps: dup(n.steps) } : n
      return n.id === id ? [inner, clone(n)] : [inner]
    })
  return dup(nodes)
}

/** Profundidad del bloque `id` (1 = raíz); 0 si no existe. Sirve para no ofrecer repeticiones más allá del tope. */
export function repeatDepth(nodes: EnduranceNode[], id: string, depth = 1): number {
  for (const n of nodes) {
    if (n.id === id) return depth
    if (n.type === "repeat") {
      const d = repeatDepth(n.steps, id, depth + 1)
      if (d) return d
    }
  }
  return 0
}
export const canNestRepeat = (nodes: EnduranceNode[], parentId: string | null) => (parentId === null ? true : repeatDepth(nodes, parentId) < MAX_REPEAT_DEPTH)

// ---------- Campos de un paso ----------

/** Valor mostrado del paso: minutos si es por tiempo, metros si es por distancia, null si es libre. */
export function measureValue(step: EnduranceStep): number | null {
  const m = step.measure
  if (m.kind === "time") return Math.round((m.seconds / 60) * 100) / 100
  if (m.kind === "distance") return m.meters
  return null
}

/** Cambia el tipo de medida conservando un valor razonable; `value` en minutos (tiempo) o metros (distancia). */
export function setMeasure(step: EnduranceStep, kind: MeasureKind, value?: number): EnduranceStep {
  if (kind === "open") return { ...step, measure: { kind: "open" } }
  if (kind === "time") return { ...step, measure: { kind: "time", seconds: Math.round((value ?? 10) * 60) } }
  return { ...step, measure: { kind: "distance", meters: Math.round(value ?? 1000) } }
}

/** Cambia el objetivo de zona: `zone` null lo quita; `zoneTo` solo si es mayor que `zone`. Conserva el resto del objetivo. */
export function setZone(step: EnduranceStep, zone: number | null, zoneTo?: number | null): EnduranceStep {
  const { zone: _z, zoneTo: _t, progressive: _p, ...rest } = step.target ?? {}
  if (zone === null) {
    const { target: _target, ...noTarget } = step
    return Object.keys(rest).length ? { ...noTarget, target: rest } : noTarget
  }
  const range = zoneTo != null && zoneTo > zone
  return { ...step, target: { ...rest, zone, ...(range ? { zoneTo } : {}) } }
}

export const zoneOptions = (zoneCount: number) => Array.from({ length: Math.min(10, Math.max(1, zoneCount)) }, (_, i) => i + 1)

// ---------- Validación ----------

export type Issue = { path: string; message: string }

/** Revisión propia (mensajes claros por paso) antes del schema compartido. */
function ownChecks(nodes: EnduranceNode[], prefix: string, out: Issue[]) {
  nodes.forEach((n, i) => {
    const where = `${prefix}${n.type === "repeat" ? "Bloque" : "Paso"} ${i + 1}`
    if (n.type === "repeat") {
      if (!Number.isInteger(n.times) || n.times < MIN_REPEAT_TIMES || n.times > MAX_REPEAT_TIMES) out.push({ path: n.id, message: `${where}: repeticiones de ${MIN_REPEAT_TIMES} a ${MAX_REPEAT_TIMES}` })
      if (n.steps.length === 0) out.push({ path: n.id, message: `${where}: agrega al menos un paso` })
      ownChecks(n.steps, `${where} › `, out)
      return
    }
    const m = n.measure
    if (m.kind === "time" && (!(m.seconds > 0) || m.seconds > MAX_SESSION_SECONDS)) out.push({ path: n.id, message: `${where}: la duración debe ser mayor que 0 y de máximo ${MAX_SESSION_SECONDS / 3600} h` })
    if (m.kind === "distance" && !(m.meters > 0)) out.push({ path: n.id, message: `${where}: la distancia debe ser mayor que 0` })
  })
}

export type Validation = { ok: true; content: EnduranceContent } | { ok: false; issues: Issue[] }

export function validateContent(content: EnduranceContent): Validation {
  const own: Issue[] = []
  ownChecks(content.steps, "", own)
  if (own.length) return { ok: false, issues: own }
  const res = enduranceContentSchema.safeParse(content)
  if (res.success) return { ok: true, content: res.data }
  return {
    ok: false,
    issues: res.error.issues.map((i) => ({ path: i.path.join("."), message: i.code === "custom" ? i.message : `Valor no válido en ${i.path.join(" › ") || "la sesión"}` })),
  }
}

// ---------- Resumen ----------

export type Totals = { durationSeconds: number; distanceMeters: number; estimated: boolean; estimate: EnduranceEstimate }

export function contentTotals(content: EnduranceContent): Totals {
  const e = estimate(content)
  return { durationSeconds: e.durationSeconds, distanceMeters: e.distanceMeters, estimated: e.estimated, estimate: e }
}

export function stepSummary(step: EnduranceStep): string {
  const m = step.measure
  const measure = m.kind === "time" ? `${measureValue(step)} min` : m.kind === "distance" ? `${m.meters} m` : "libre"
  const t = step.target
  const zone = t?.zone !== undefined ? ` · Z${t.zone}${t.zoneTo !== undefined ? `–Z${t.zoneTo}` : ""}` : ""
  return `${measure}${zone}`
}

export const isEnduranceDiscipline = (d: string | null | undefined): d is EnduranceDiscipline => d === "swim" || d === "bike" || d === "run"
