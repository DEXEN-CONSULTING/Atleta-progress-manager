// Lógica pura del flujo del editor unificado (docs/diseno/editor-entrenamientos.md §4): insertar y mover elementos
// con la línea de inserción (arrastrar del catálogo o reordenar), duplicar, horas de inicio y resúmenes en la
// notación del producto. Sin React; probada con node:test (test/workout-editor-logic.test.ts).

import { MAX_REPEAT_DEPTH } from "@atleta/api/endurance-schema"
import type {
  EnduranceContent, EnduranceNode, EnduranceRepeat, EnduranceStep, RoutineContent, RoutineExerciseContent, RoutineItemBlock, RoutineItemExercise, RoutineSet,
} from "@atleta/db/schema"
import { estimate, formatDuration, render, renderStep } from "@atleta/endurance"
import { itemSeconds } from "@/lib/ai-routine-diff"

// ─── Destinos de soltar ──────────────────────────────────────────────────────

export const ROOT = "root"
/** Dónde cae lo que se arrastra: justo antes del elemento `before`, o al final de un contenedor (`root` o un circuito / bloque). */
export type DropTarget = { before: string } | { end: string }

const renumber = <T extends { order: number }>(list: T[]): T[] => list.map((x, i) => ({ ...x, order: i }))
const sortByOrder = <T extends { order: number }>(list: T[]): T[] => [...list].sort((a, b) => a.order - b.order)

// ─── Fuerza ──────────────────────────────────────────────────────────────────

type StrengthItem = RoutineContent["items"][number]

/** Ejercicio nuevo con las series por defecto (3 × 10; en evaluación, la escalera al RM). */
export function newStrengthExercise(id: string, exerciseId: string, isEvaluation: boolean): RoutineExerciseContent {
  const sets: RoutineSet[] = isEvaluation
    ? [
        { setNumber: 1, setType: "reps", targetReps: 5, loadType: "percent_rm", loadValue: 80 },
        { setNumber: 2, setType: "reps", targetReps: 3, loadType: "percent_rm", loadValue: 90 },
        { setNumber: 3, setType: "reps", loadType: "percent_rm", loadValue: 100 },
      ]
    : Array.from({ length: 3 }, (_, i) => ({ setNumber: i + 1, setType: "reps" as const, targetReps: 10 }))
  return { id, exerciseId, order: 0, sets }
}

export const newStrengthBlock = (id: string): RoutineItemBlock => ({ type: "block", id, order: 0, name: "Circuito", rounds: 3, exercises: [] })

const bare = (it: RoutineItemExercise): RoutineExerciseContent => {
  const { type: _t, ...rest } = it
  return rest
}

/** En qué contenedor está un id: `root`, el id del circuito, o null si no existe. */
export function strengthContainerOf(c: RoutineContent, id: string): string | null {
  if (c.items.some((i) => i.id === id)) return ROOT
  for (const it of c.items) if (it.type === "block" && it.exercises.some((e) => e.id === id)) return it.id
  return null
}

/** Inserta un ejercicio (o un circuito, solo en la raíz) en `target`. Un destino inválido deja el contenido igual. */
export function insertStrength(c: RoutineContent, node: RoutineExerciseContent | RoutineItemBlock, target: DropTarget): RoutineContent {
  const isBlock = "rounds" in node && "exercises" in node && (node as RoutineItemBlock).type === "block"
  const container = "end" in target ? target.end : strengthContainerOf(c, target.before)
  if (!container) return c
  if (container === ROOT) {
    const items = sortByOrder(c.items)
    const entry: StrengthItem = isBlock ? (node as RoutineItemBlock) : ({ type: "exercise", ...(node as RoutineExerciseContent) } as RoutineItemExercise)
    const at = "end" in target ? items.length : items.findIndex((i) => i.id === target.before)
    if (at < 0) return c
    items.splice(at, 0, entry)
    return { ...c, items: renumber(items).map((i) => (i.type === "block" ? { ...i, exercises: renumber(sortByOrder(i.exercises)) } : i)) }
  }
  if (isBlock) return c // un circuito no se anida
  const ex = node as RoutineExerciseContent
  return {
    ...c,
    items: sortByOrder(c.items).map((i) => {
      if (i.type !== "block" || i.id !== container) return i
      const list = sortByOrder(i.exercises)
      const at = "end" in target ? list.length : list.findIndex((e) => e.id === target.before)
      if (at < 0) return i
      list.splice(at, 0, ex)
      return { ...i, exercises: renumber(list) }
    }),
  }
}

/** Quita un elemento (de la raíz o de un circuito) y lo devuelve. */
function detachStrength(c: RoutineContent, id: string): { content: RoutineContent; node: RoutineExerciseContent | RoutineItemBlock } | null {
  const root = sortByOrder(c.items)
  const i = root.findIndex((x) => x.id === id)
  if (i >= 0) {
    const [it] = root.splice(i, 1)
    return { content: { ...c, items: renumber(root) }, node: it!.type === "exercise" ? bare(it!) : it! }
  }
  for (const it of root) {
    if (it.type !== "block") continue
    const list = sortByOrder(it.exercises)
    const j = list.findIndex((e) => e.id === id)
    if (j < 0) continue
    const [ex] = list.splice(j, 1)
    return { content: { ...c, items: root.map((x) => (x.id === it.id ? { ...it, exercises: renumber(list) } : x)) }, node: ex! }
  }
  return null
}

/** Mueve un ejercicio o circuito a `target` (entre la raíz y los circuitos). Un circuito solo se reordena en la raíz. */
export function moveStrength(c: RoutineContent, activeId: string, target: DropTarget): RoutineContent {
  if ("before" in target && target.before === activeId) return c
  const found = detachStrength(c, activeId)
  if (!found) return c
  // Si el destino ya no existe o es inválido, se conserva el contenido original
  const next = insertStrength(found.content, found.node, target)
  return next === found.content ? c : next
}

/** Copia de un ejercicio o circuito, con ids nuevos, justo después del original. */
export function duplicateStrength(c: RoutineContent, id: string, newId: () => string): RoutineContent {
  const root = sortByOrder(c.items)
  const i = root.findIndex((x) => x.id === id)
  if (i >= 0) {
    const it = root[i]!
    const copy: StrengthItem = it.type === "exercise"
      ? { ...it, id: newId(), sets: it.sets.map((s) => ({ ...s })) }
      : { ...it, id: newId(), exercises: it.exercises.map((e) => ({ ...e, id: newId(), sets: e.sets.map((s) => ({ ...s })) })) }
    root.splice(i + 1, 0, copy)
    return { ...c, items: renumber(root) }
  }
  return {
    ...c,
    items: root.map((it) => {
      if (it.type !== "block") return it
      const list = sortByOrder(it.exercises)
      const j = list.findIndex((e) => e.id === id)
      if (j < 0) return it
      list.splice(j + 1, 0, { ...list[j]!, id: newId(), sets: list[j]!.sets.map((s) => ({ ...s })) })
      return { ...it, exercises: renumber(list) }
    }),
  }
}

/** Sube (-1) o baja (+1) un elemento dentro de su contenedor (alternativa accesible al arrastre). */
export function shiftStrength(c: RoutineContent, id: string, delta: -1 | 1): RoutineContent {
  const swap = <T extends { id: string; order: number }>(list: T[]): T[] | null => {
    const sorted = sortByOrder(list)
    const i = sorted.findIndex((x) => x.id === id)
    const j = i + delta
    if (i < 0 || j < 0 || j >= sorted.length) return null
    ;[sorted[i], sorted[j]] = [sorted[j]!, sorted[i]!]
    return renumber(sorted)
  }
  const root = swap(c.items)
  if (root) return { ...c, items: root }
  return {
    ...c,
    items: c.items.map((it) => {
      if (it.type !== "block") return it
      const list = swap(it.exercises)
      return list ? { ...it, exercises: list } : it
    }),
  }
}

export function updateStrengthExercise(c: RoutineContent, id: string, patch: Partial<RoutineExerciseContent>): RoutineContent {
  return {
    ...c,
    items: c.items.map((it) => {
      if (it.type === "exercise") return it.id === id ? ({ ...it, ...patch } as RoutineItemExercise) : it
      return { ...it, exercises: it.exercises.map((e) => (e.id === id ? { ...e, ...patch } : e)) }
    }),
  }
}

export function updateStrengthBlock(c: RoutineContent, id: string, patch: Partial<RoutineItemBlock>): RoutineContent {
  return { ...c, items: c.items.map((it) => (it.type === "block" && it.id === id ? { ...it, ...patch } : it)) }
}

export function removeStrength(c: RoutineContent, id: string): RoutineContent {
  const found = detachStrength(c, id)
  return found ? found.content : c
}

/** Cuenta de series de todo el contenido (circuitos: series de cada ejercicio por sus vueltas no se multiplican; es la prescripción escrita). */
export function setCount(c: RoutineContent): number {
  return c.items.reduce((n, i) => n + (i.type === "exercise" ? i.sets.length : i.exercises.reduce((m, e) => m + e.sets.length, 0) * i.rounds), 0)
}

/** El ejercicio de un circuito con clave A1, A2…: la letra sigue el orden de los circuitos de la raíz. */
export function blockLetter(c: RoutineContent, blockId: string): string {
  const blocks = sortByOrder(c.items).filter((i) => i.type === "block")
  const idx = blocks.findIndex((b) => b.id === blockId)
  return String.fromCharCode(65 + Math.max(0, idx) % 26)
}

/** "1:05:00" / "17:00" / "0:00": hora de inicio estimada (m:ss, o h:mm:ss pasada la hora). */
export function formatStart(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`
}

/** Hora de inicio estimada de cada elemento de la raíz (acumula la duración estimada de los anteriores). */
export function strengthStarts(c: RoutineContent): { id: string; startSeconds: number; seconds: number }[] {
  let at = 0
  return sortByOrder(c.items).map((it) => {
    const seconds = itemSeconds(it)
    const out = { id: it.id, startSeconds: at, seconds }
    at += seconds
    return out
  })
}

// ─── Resúmenes de fuerza ─────────────────────────────────────────────────────

/** "4 × 8 por lado · RPE 8 · desc. 90 s": series, carga común y descanso, con la notación del producto. */
export function exerciseSummary(ex: RoutineExerciseContent): string {
  const n = ex.sets.length
  if (n === 0) return "Sin series"
  const first = ex.sets[0]!
  const effort = (s: RoutineSet) =>
    s.setType === "time" ? (s.targetDurationSeconds ? `${s.targetDurationSeconds} s` : "tiempo libre")
      : s.setType === "distance" ? (s.targetDistanceMeters ? `${s.targetDistanceMeters} m` : "distancia libre")
        : s.targetReps ? String(s.targetReps) : "libre"
  const same = ex.sets.every((s) => s.setType === first.setType && effort(s) === effort(first))
  const parts: string[] = []
  parts.push(same ? `${n} × ${effort(first)}${ex.perSide ? " por lado" : ""}` : `${n} series${ex.perSide ? " por lado" : ""}`)
  const load = ex.sets.every((s) => s.loadType === first.loadType && s.loadValue === first.loadValue) ? first : null
  if (load?.loadType && load.loadValue != null) {
    parts.push(load.loadType === "rpe" ? `RPE ${load.loadValue}` : load.loadType === "percent_rm" ? `${load.loadValue} % RM` : `${load.loadValue} lb`)
  } else if (!load) parts.push("carga variable")
  if (ex.restSeconds) parts.push(`desc. ${formatDuration(ex.restSeconds)}`)
  return parts.join(" · ")
}

export function restText(seconds: number): string { return `Descanso ${formatDuration(seconds)}` }

/** Problemas que impiden guardar un entrenamiento de fuerza. */
export function strengthIssues(c: RoutineContent): string[] {
  const empty = c.items.filter((i) => i.type === "block" && i.exercises.length === 0).length
  const out: string[] = []
  if (empty > 0) out.push(empty === 1 ? "Hay un circuito vacío: agrégale ejercicios o quítalo" : `Hay ${empty} circuitos vacíos: agrégales ejercicios o quítalos`)
  return out
}

// ─── Resistencia: árbol de pasos y bloques ───────────────────────────────────

/** Niveles de bloques de repetición que contiene un nodo (paso = 0, bloque sin bloques dentro = 1). */
export function repeatLevels(n: EnduranceNode): number {
  return n.type === "step" ? 0 : 1 + Math.max(0, ...n.steps.map(repeatLevels))
}

/** En qué contenedor está un id: `root`, el id del bloque, o null. */
export function enduranceContainerOf(nodes: EnduranceNode[], id: string, parent = ROOT): string | null {
  for (const n of nodes) {
    if (n.id === id) return parent
    if (n.type === "repeat") {
      const r = enduranceContainerOf(n.steps, id, n.id)
      if (r) return r
    }
  }
  return null
}

/** Nivel de anidación de un contenedor: la raíz es 0; un bloque de la raíz, 1. */
function containerDepth(nodes: EnduranceNode[], containerId: string, depth = 0): number {
  if (containerId === ROOT) return 0
  for (const n of nodes) {
    if (n.type !== "repeat") continue
    if (n.id === containerId) return depth + 1
    const d = containerDepth(n.steps, containerId, depth + 1)
    if (d) return d
  }
  return 0
}

const hasRepeat = (list: EnduranceNode[], id: string): boolean => list.some((n) => n.type === "repeat" && (n.id === id || hasRepeat(n.steps, id)))

const containsId = (n: EnduranceNode, id: string): boolean => n.id === id || (n.type === "repeat" && n.steps.some((c) => containsId(c, id)))

/** Inserta un nodo en `target`. No cabe (más de 2 niveles de bloques) o destino inexistente: contenido igual. */
export function insertEndurance(nodes: EnduranceNode[], node: EnduranceNode, target: DropTarget): EnduranceNode[] {
  const container = "end" in target ? target.end : enduranceContainerOf(nodes, target.before)
  if (!container) return nodes
  if (node.type === "repeat" && containerDepth(nodes, container) + repeatLevels(node) > MAX_REPEAT_DEPTH) return nodes
  if (container !== ROOT && !hasRepeat(nodes, container)) return nodes
  const put = (list: EnduranceNode[]): EnduranceNode[] | null => {
    const at = "end" in target ? list.length : list.findIndex((n) => n.id === target.before)
    if (at < 0) return null
    const copy = [...list]
    copy.splice(at, 0, node)
    return copy
  }
  if (container === ROOT) return put(nodes) ?? nodes
  const walk = (list: EnduranceNode[]): EnduranceNode[] =>
    list.map((n) => {
      if (n.type !== "repeat") return n
      if (n.id === container) {
        const steps = put(n.steps)
        return steps ? { ...n, steps } : n
      }
      return { ...n, steps: walk(n.steps) }
    })
  return walk(nodes)
}

function detachEndurance(nodes: EnduranceNode[], id: string): { nodes: EnduranceNode[]; node: EnduranceNode } | null {
  const i = nodes.findIndex((n) => n.id === id)
  if (i >= 0) return { nodes: nodes.filter((_, k) => k !== i), node: nodes[i]! }
  for (let k = 0; k < nodes.length; k++) {
    const n = nodes[k]!
    if (n.type !== "repeat") continue
    const r = detachEndurance(n.steps, id)
    if (r) return { nodes: nodes.map((x, j) => (j === k ? { ...n, steps: r.nodes } : x)), node: r.node }
  }
  return null
}

/** Mueve un nodo a `target` (no dentro de sí mismo; máximo 2 niveles). Inválido: contenido igual. */
export function moveEndurance(nodes: EnduranceNode[], activeId: string, target: DropTarget): EnduranceNode[] {
  if ("before" in target && target.before === activeId) return nodes
  const found = detachEndurance(nodes, activeId)
  if (!found) return nodes
  const dest = "end" in target ? target.end : target.before
  if (containsId(found.node, dest)) return nodes // no se suelta un bloque dentro de sí mismo
  const next = insertEndurance(found.nodes, found.node, target)
  return next === found.nodes ? nodes : next
}

// ─── Resistencia: textos del flujo ───────────────────────────────────────────

const PHASE_NAMES = { warmup: "Calentamiento", main: "Principal", drills: "Técnica", recovery: "Recuperación", cooldown: "Enfriamiento" } as const
export const phaseName = (p: EnduranceStep["phase"]): string => PHASE_NAMES[p]

/** Zona principal de un nodo (la del paso, o la primera de sus pasos): colorea el cuadro de la tarjeta. */
export function nodeZone(n: EnduranceNode): number | null {
  if (n.type === "step") return n.target?.zone ?? null
  for (const c of n.steps) {
    const z = nodeZone(c)
    if (z !== null) return z
  }
  return null
}

/** Texto de una tarjeta cerrada en la notación de notacion.md ("400 m Z1", "4 × 50 m técnica · aletas") y su meta ("desc. 15 s"). */
export function nodeText(content: EnduranceContent, n: EnduranceNode): { main: string; meta: string | null } {
  if (n.type === "step") {
    const { rest: _r, label: _l, ...plain } = n
    const rest = n.rest ? (n.rest.kind === "rest" ? `desc. ${formatDuration(n.rest.seconds)}` : `c/${clock(n.rest.seconds)}`) : null
    return { main: renderStep(content, plain as EnduranceStep), meta: rest }
  }
  const line = render({ ...content, steps: [{ ...n, restAfterSeconds: undefined, label: undefined }] })[0] ?? ""
  return { main: line, meta: n.restAfterSeconds ? `${formatDuration(n.restAfterSeconds)} entre series` : null }
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`

export const isRepeat = (n: EnduranceNode): n is EnduranceRepeat => n.type === "repeat"

/** Duración estimada de un nodo (con ritmos por defecto si no hay zonas): para las horas de inicio del flujo. */
export function nodeSeconds(content: EnduranceContent, n: EnduranceNode): number {
  return estimate({ ...content, steps: [n] }).durationSeconds
}
