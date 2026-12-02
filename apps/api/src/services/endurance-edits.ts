// Edición fina de rutinas de resistencia (v: 2) por operaciones sobre el árbol de pasos (P4b, D46).
// Módulo puro, sin base de datos: equivalente de ai-routine-edits.ts para fuerza. Lo usa la herramienta MCP
// edit_endurance_routine.
//
// Cada operación se identifica por `op` y referencia nodos (pasos o bloques repeat) por su id:
//   add_step     { parentId?, index?, step }        agrega un paso (al final si no hay index; en la raíz si no hay parentId)
//   add_repeat   { parentId?, index?, repeat }      agrega un bloque repeat con sus pasos
//   update_step  { nodeId, patch }                  merge parcial; null borra (target, swim, rest, label, notes)
//   update_repeat{ nodeId, patch }                  times, restAfterSeconds (null borra), label (null borra)
//   remove_node  { nodeId }                         quita un paso o un bloque (con todo lo que contiene)
//   move_node    { nodeId, parentId?, index }       lo lleva a otro lugar (index = posición final en el destino)
//   set_meta     { notes?, environment? }           notas y ambiente de la sesión (null borra)
// Las operaciones se aplican en orden sobre una copia y, tras cada una, el contenido completo se valida con
// enduranceContentSchema: si algo falla se lanza EnduranceEditError con el índice de la operación y nada se aplica.

import type { EnduranceContent, EnduranceNode, EnduranceRepeat, EnduranceStep } from "@atleta/db/schema"
import { z, type ZodIssue } from "zod"
import {
  enduranceContentSchema,
  enduranceStepSchema,
  MAX_REPEAT_DEPTH,
  MAX_REPEAT_TIMES,
  MAX_SESSION_SECONDS,
  MAX_TEXT_CHARS,
  MIN_REPEAT_TIMES,
} from "./endurance-content-schema"
import { deepestIssue, issueMessageEs } from "../mcp/errors"
import { outerRepeatInputSchema, stepInputSchema } from "./endurance-content-input"

/** Operaciones por llamada. */
export const MAX_ENDURANCE_EDIT_OPS = 25

export const ENDURANCE_EDIT_OP_NAMES = ["add_step", "add_repeat", "update_step", "update_repeat", "remove_node", "move_node", "set_meta"] as const

const nodeId = z.string().uuid().describe("Id de un paso o bloque (get_routine format \"detail\")")
const parentId = z.string().uuid().optional().describe("Id del bloque repeat destino; sin él, la raíz de la sesión")
const addIndex = z.number().int().min(0).optional().describe("Posición dentro del destino; sin ella, al final")
const text = z.string().max(MAX_TEXT_CHARS)
const looseObject = z.record(z.string(), z.unknown().nullable())

const stepPatchSchema = z
  .object({
    phase: enduranceStepSchema.shape.phase.optional(),
    measure: enduranceStepSchema.shape.measure.optional(),
    // Se mezclan campo a campo con los actuales (null en un campo lo borra; null en todo el objeto lo quita).
    // Se validan al final con el schema real del paso, que da los errores por ruta.
    target: looseObject.nullable().optional(),
    swim: looseObject.nullable().optional(),
    rest: enduranceStepSchema.shape.rest.unwrap().nullable().optional(),
    label: text.nullable().optional(),
    notes: text.nullable().optional(),
  })
  .strict()
  .refine((p) => Object.keys(p).length > 0, "El patch no cambia nada: indica al menos un campo")

const repeatPatchSchema = z
  .object({
    times: z.number().int().min(MIN_REPEAT_TIMES).max(MAX_REPEAT_TIMES).optional(),
    restAfterSeconds: z.number().int().positive().max(MAX_SESSION_SECONDS).nullable().optional(),
    label: text.nullable().optional(),
  })
  .strict()
  .refine((p) => Object.keys(p).length > 0, "El patch no cambia nada: indica al menos un campo")

// `type` es opcional en el paso/bloque de nivel superior de la operación (la operación ya lo dice)
const stepOpInput = stepInputSchema.extend({ type: z.literal("step").default("step") })
const repeatOpInput = outerRepeatInputSchema.extend({ type: z.literal("repeat").default("repeat") })

export const enduranceEditOpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add_step"), parentId, index: addIndex, step: stepOpInput }).strict(),
  z.object({ op: z.literal("add_repeat"), parentId, index: addIndex, repeat: repeatOpInput }).strict(),
  z.object({ op: z.literal("update_step"), nodeId, patch: stepPatchSchema }).strict(),
  z.object({ op: z.literal("update_repeat"), nodeId, patch: repeatPatchSchema }).strict(),
  z.object({ op: z.literal("remove_node"), nodeId }).strict(),
  z.object({ op: z.literal("move_node"), nodeId, parentId, index: z.number().int().min(0).describe("Posición final dentro del destino") }).strict(),
  z
    .object({
      op: z.literal("set_meta"),
      notes: z.string().max(2000).nullable().optional(),
      environment: z.enum(["pool_25", "pool_50", "open_water", "indoor", "outdoor", "track", "trail"]).nullable().optional(),
    })
    .strict(),
])

export const enduranceEditOpsSchema = z.array(enduranceEditOpSchema).min(1).max(MAX_ENDURANCE_EDIT_OPS)
export type EnduranceEditOp = z.infer<typeof enduranceEditOpSchema>

export type EnduranceChange = { opIndex: number; type: EnduranceEditOp["op"]; nodeId?: string; summary: string }

/** Error de una operación (opIndex base 0, igual que la ruta `ops.N`); no se aplica ninguna. */
export class EnduranceEditError extends Error {
  constructor(message: string, readonly opIndex: number) {
    super(message)
    this.name = "EnduranceEditError"
  }
}

// ─── Árbol ────────────────────────────────────────────────────────────────────

type Found = { node: EnduranceNode; list: EnduranceNode[]; index: number; parent: EnduranceRepeat | null; depth: number }

/** Busca un nodo por id. `depth` = niveles de repeat que lo contienen (0 en la raíz). */
function find(nodes: EnduranceNode[], id: string, parent: EnduranceRepeat | null = null, depth = 0): Found | undefined {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!
    if (node.id === id) return { node, list: nodes, index: i, parent, depth }
    if (node.type === "repeat") {
      const hit = find(node.steps, id, node, depth + 1)
      if (hit) return hit
    }
  }
  return undefined
}

function allIds(nodes: readonly EnduranceNode[], out = new Set<string>()): Set<string> {
  for (const n of nodes) {
    out.add(n.id)
    if (n.type === "repeat") allIds(n.steps, out)
  }
  return out
}

/** Niveles de repeat que ocupa el nodo (un paso 0, un bloque con pasos 1, con un bloque dentro 2). */
const repeatHeight = (n: EnduranceNode): number => (n.type === "step" ? 0 : 1 + Math.max(0, ...n.steps.map(repeatHeight)))

function describe(n: EnduranceNode): string {
  if (n.type === "repeat") return `bloque ${n.times} ×${n.label ? ` "${n.label}"` : ""}`
  const m = n.measure
  const size = m.kind === "distance" ? `${m.meters} m` : m.kind === "time" ? `${m.seconds} s` : "abierto"
  return `paso ${n.phase} ${size}${n.label ? ` "${n.label}"` : ""}`
}

/** Mensajes en español de un ZodError (los mismos que la validación de entrada del MCP; uniones → rama más específica). */
export function formatIssues(issues: readonly ZodIssue[], limit = 3): string {
  return issues
    .map(deepestIssue)
    .slice(0, limit)
    .map((i) => `${i.path.length > 0 ? `${i.path.join(".")}: ` : ""}${issueMessageEs(i)}`)
    .join("; ")
}

// ─── Aplicación ───────────────────────────────────────────────────────────────

export type ApplyOptions = { newId?: () => string }

/** Quita las claves `null` de un objeto mezclado; devuelve undefined si queda vacío. */
function mergeOptional(current: object | undefined, patch: Record<string, unknown> | null | undefined): Record<string, unknown> | undefined {
  if (patch === undefined) return current as Record<string, unknown> | undefined
  if (patch === null) return undefined
  const merged: Record<string, unknown> = { ...(current ?? {}), ...patch }
  for (const k of Object.keys(merged)) if (merged[k] === null) delete merged[k]
  return Object.keys(merged).length > 0 ? merged : undefined
}

/**
 * Aplica las operaciones (ya validadas o `unknown`: se parsean aquí con enduranceEditOpsSchema, lo que lanza
 * ZodError si no cumplen) sobre una copia del contenido. Devuelve el contenido nuevo (válido) y los cambios
 * legibles. Lanza EnduranceEditError con el índice de la operación que falla; no hay aplicación parcial.
 */
export function applyEnduranceEdits(content: EnduranceContent, rawOps: unknown, opts: ApplyOptions = {}): { content: EnduranceContent; changes: EnduranceChange[] } {
  const ops = enduranceEditOpsSchema.parse(rawOps)
  const newId = opts.newId ?? (() => crypto.randomUUID())
  const working = structuredClone(content)
  const changes: EnduranceChange[] = []

  ops.forEach((op, i) => {
    const fail = (message: string): never => {
      throw new EnduranceEditError(`ops.${i} (${op.op}): ${message}`, i)
    }
    const need = (id: string, what = "nodo"): Found => find(working.steps, id) ?? fail(`${what} ${id} no existe en la rutina (usa los ids de get_routine format "detail")`)
    const target = (pid: string | undefined): { list: EnduranceNode[]; parent: EnduranceRepeat | null; depth: number } => {
      if (pid === undefined) return { list: working.steps, parent: null, depth: 0 }
      const p = need(pid, "bloque")
      if (p.node.type !== "repeat") return fail(`${pid} es un paso, no un bloque repeat: solo un bloque admite pasos dentro`)
      return { list: p.node.steps, parent: p.node, depth: p.depth + 1 }
    }
    const insertAt = (list: EnduranceNode[], index: number | undefined, node: EnduranceNode) => {
      if (index !== undefined && index > list.length) fail(`index ${index} fuera de rango (0..${list.length})`)
      list.splice(index ?? list.length, 0, node)
    }
    // Ids de los nodos nuevos: se respeta el que traigan (si no choca) y se genera el que falte
    const used = allIds(working.steps)
    const claim = (id: string | undefined): string => {
      if (id !== undefined) {
        if (used.has(id)) fail(`el id ${id} ya existe en la rutina; omite el id para que se genere uno nuevo`)
        used.add(id)
        return id
      }
      let next = newId()
      while (used.has(next)) next = newId()
      used.add(next)
      return next
    }
    const withIds = (n: EnduranceNode): EnduranceNode =>
      n.type === "step" ? ({ ...n, id: claim(n.id) } as EnduranceStep) : ({ ...n, id: claim(n.id), steps: n.steps.map(withIds) } as EnduranceRepeat)
    const checkStep = (step: EnduranceStep) => {
      const r = enduranceStepSchema.safeParse(step)
      if (!r.success) fail(formatIssues(r.error.issues))
    }
    const checkDepth = (dest: { depth: number }, node: EnduranceNode) => {
      if (dest.depth + repeatHeight(node) > MAX_REPEAT_DEPTH) {
        fail(`máximo ${MAX_REPEAT_DEPTH} niveles de bloques repeat (un repeat dentro de otro dentro de otro); aplana la estructura`)
      }
    }

    switch (op.op) {
      case "add_step": {
        const dest = target(op.parentId)
        const step = withIds(op.step as EnduranceNode) as EnduranceStep
        checkStep(step)
        insertAt(dest.list, op.index, step)
        changes.push({ opIndex: i, type: op.op, nodeId: step.id, summary: `Agregó ${describe(step)}${dest.parent ? ` dentro de ${describe(dest.parent)}` : ""}` })
        break
      }
      case "add_repeat": {
        const dest = target(op.parentId)
        const rep = withIds(op.repeat as EnduranceNode) as EnduranceRepeat
        checkDepth(dest, rep)
        rep.steps.forEach((s) => s.type === "step" && checkStep(s))
        insertAt(dest.list, op.index, rep)
        changes.push({ opIndex: i, type: op.op, nodeId: rep.id, summary: `Agregó ${describe(rep)} con ${rep.steps.length} elemento${rep.steps.length === 1 ? "" : "s"}${dest.parent ? ` dentro de ${describe(dest.parent)}` : ""}` })
        break
      }
      case "update_step": {
        const { node } = need(op.nodeId)
        if (node.type !== "step") return fail(`${op.nodeId} es un bloque repeat: usa update_repeat`)
        const p = op.patch
        const next: Record<string, unknown> = { ...node }
        if (p.phase !== undefined) next.phase = p.phase
        if (p.measure !== undefined) next.measure = p.measure
        for (const k of ["label", "notes", "rest"] as const) {
          if (p[k] === undefined) continue
          if (p[k] === null) delete next[k]
          else next[k] = p[k]
        }
        for (const k of ["target", "swim"] as const) {
          if (p[k] === undefined) continue
          const merged = mergeOptional(node[k], p[k])
          if (merged) next[k] = merged
          else delete next[k]
        }
        checkStep(next as EnduranceStep)
        const before = describe(node)
        for (const k of Object.keys(node)) delete (node as Record<string, unknown>)[k]
        Object.assign(node, next)
        changes.push({ opIndex: i, type: op.op, nodeId: node.id, summary: `Actualizó ${before}: ${Object.keys(p).join(", ")}` })
        break
      }
      case "update_repeat": {
        const { node } = need(op.nodeId)
        if (node.type !== "repeat") return fail(`${op.nodeId} es un paso: usa update_step`)
        const p = op.patch
        if (p.times !== undefined) node.times = p.times
        for (const k of ["restAfterSeconds", "label"] as const) {
          if (p[k] === undefined) continue
          if (p[k] === null) delete node[k]
          else (node as Record<string, unknown>)[k] = p[k]
        }
        changes.push({ opIndex: i, type: op.op, nodeId: node.id, summary: `Actualizó ${describe(node)}: ${Object.keys(p).join(", ")}` })
        break
      }
      case "remove_node": {
        const f = need(op.nodeId)
        if (f.parent && f.list.length === 1) {
          fail(`el bloque ${f.parent.id} quedaría sin pasos; quita el bloque entero con remove_node`)
        }
        f.list.splice(f.index, 1)
        const inner = f.node.type === "repeat" ? ` (con ${f.node.steps.length} elemento${f.node.steps.length === 1 ? "" : "s"})` : ""
        changes.push({ opIndex: i, type: op.op, nodeId: f.node.id, summary: `Quitó ${describe(f.node)}${inner}` })
        break
      }
      case "move_node": {
        const f = need(op.nodeId)
        const dest = target(op.parentId)
        if (f.node.type === "repeat" && (op.parentId === f.node.id || find(f.node.steps, op.parentId ?? "") !== undefined)) {
          fail("no se puede mover un bloque dentro de sí mismo")
        }
        checkDepth(dest, f.node)
        if (f.parent && f.list.length === 1 && dest.list !== f.list) {
          fail(`el bloque ${f.parent.id} quedaría sin pasos; quita el bloque entero con remove_node`)
        }
        f.list.splice(f.index, 1)
        if (op.index > dest.list.length) fail(`index ${op.index} fuera de rango (0..${dest.list.length} una vez quitado el nodo de su lugar)`)
        dest.list.splice(op.index, 0, f.node)
        changes.push({ opIndex: i, type: op.op, nodeId: f.node.id, summary: `Movió ${describe(f.node)} a la posición ${op.index}${dest.parent ? ` de ${describe(dest.parent)}` : " de la sesión"}` })
        break
      }
      case "set_meta": {
        if (op.notes === undefined && op.environment === undefined) fail("set_meta necesita notes y/o environment")
        const parts: string[] = []
        for (const k of ["notes", "environment"] as const) {
          const v = op[k]
          if (v === undefined) continue
          if (v === null) delete working[k]
          else (working as Record<string, unknown>)[k] = v
          parts.push(v === null ? `quitó ${k}` : `${k} = ${k === "notes" ? "(texto)" : v}`)
        }
        changes.push({ opIndex: i, type: op.op, summary: `Sesión: ${parts.join(", ")}` })
        break
      }
    }

    // Cada operación debe dejar la sesión válida (topes, ambiente, ritmos por disciplina, ids únicos…)
    const check = enduranceContentSchema.safeParse(working)
    if (!check.success) fail(formatIssues(check.error.issues))
  })

  return { content: enduranceContentSchema.parse(working), changes }
}
