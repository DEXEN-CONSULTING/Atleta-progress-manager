// Lógica pura del editor de entrenamientos de fuerza: borradores de series, reordenar/arrastrar entre la raíz y
// los circuitos, descanso automático y altas. Sin React; probada con node:test (test/editor-logic.test.ts).

import type { RoutineContent, RoutineExerciseContent, RoutineItemBlock, RoutineItemExercise, RoutineSet } from "@atleta/db/schema"

export const DEFAULT_SUGGESTED_REST_SECONDS = 60
export const ROOT_CONTAINER_ID = "root-container"
export const blockDropId = (blockId: string) => `block-drop-${blockId}`

export type SetType = "reps" | "time"
export type LoadType = "fixed_kg" | "percent_rm" | "rpe" | null
export type Item = RoutineItemExercise | RoutineItemBlock

/** Serie en edición: los números viajan como texto para poder vaciar un campo sin forzarlo a 0. */
export type DraftSet = {
  setNumber: number
  setType: SetType
  targetReps: string
  targetDurationSeconds: string
  loadType: LoadType
  loadValue: string
}

export const EMPTY_CONTENT: RoutineContent = { v: 1, items: [] }

export function defaultDraft(setNumber: number, from?: DraftSet): DraftSet {
  return from
    ? { ...from, setNumber }
    : { setNumber, setType: "reps", targetReps: "", targetDurationSeconds: "", loadType: null, loadValue: "" }
}

export function draftFromSet(s: RoutineSet): DraftSet {
  return {
    setNumber: s.setNumber,
    setType: s.setType === "time" ? "time" : "reps",
    targetReps: s.targetReps?.toString() ?? "",
    targetDurationSeconds: s.targetDurationSeconds?.toString() ?? "",
    loadType: (s.loadType ?? null) as LoadType,
    loadValue: s.loadValue?.toString() ?? "",
  }
}

export function draftToSet(d: DraftSet): RoutineSet {
  return {
    setNumber: d.setNumber,
    setType: d.setType,
    ...(d.setType === "reps" && d.targetReps !== "" ? { targetReps: Number(d.targetReps) } : {}),
    ...(d.setType === "time" && d.targetDurationSeconds !== "" ? { targetDurationSeconds: Number(d.targetDurationSeconds) } : {}),
    ...(d.setType === "reps" && d.loadType ? { loadType: d.loadType } : {}),
    ...(d.setType === "reps" && d.loadType && d.loadValue !== "" ? { loadValue: Number(d.loadValue) } : {}),
  }
}

/** "3 series de 10": misma serie base repetida `count` veces (1–20), con el valor si se da. */
export function quickDrafts(drafts: DraftSet[], countText: string, valueText: string): DraftSet[] {
  const count = Math.max(1, Math.min(20, Number(countText) || 1))
  const base = drafts[0] ?? defaultDraft(1)
  const value = valueText.trim()
  return Array.from({ length: count }, (_, i) => ({
    ...base,
    setNumber: i + 1,
    ...(value !== "" ? (base.setType === "time" ? { targetDurationSeconds: value } : { targetReps: value }) : {}),
  }))
}

export const renumber = <T extends { order: number }>(items: T[]): T[] => items.map((it, i) => ({ ...it, order: i }))
export const byOrder = <T extends { order: number }>(items: T[]): T[] => [...items].sort((a, b) => a.order - b.order)

export const repsSets = (count: number, value: number): RoutineSet[] =>
  Array.from({ length: count }, (_, i) => ({ setNumber: i + 1, setType: "reps", targetReps: value }))

/** Series por defecto de un ejercicio nuevo: 3 × 10 en entrenamiento; escalera al RM en evaluación. */
export function defaultSets(isEvaluation: boolean): RoutineSet[] {
  return isEvaluation
    ? [
        { setNumber: 1, setType: "reps", targetReps: 5, loadType: "percent_rm", loadValue: 80 },
        { setNumber: 2, setType: "reps", targetReps: 3, loadType: "percent_rm", loadValue: 90 },
        { setNumber: 3, setType: "reps", loadType: "percent_rm", loadValue: 100 },
      ]
    : repsSets(3, 10)
}

/** Cuántos ejercicios hay en total (sueltos y dentro de circuitos). */
export const exerciseCount = (c: RoutineContent): number =>
  c.items.reduce((n, i) => n + (i.type === "exercise" ? 1 : i.exercises.length), 0)

export const emptyBlockCount = (c: RoutineContent): number =>
  c.items.filter((i) => i.type === "block" && i.exercises.length === 0).length

export const usedExerciseIds = (c: RoutineContent): Set<string> =>
  new Set(c.items.flatMap((i) => (i.type === "exercise" ? [i.exerciseId] : i.exercises.map((e) => e.exerciseId))))

// ─── Descanso automático ─────────────────────────────────────────────────────

/** Al agregar algo nuevo, el último ejercicio sin descanso recibe el sugerido para separarlo del que llega. */
export function applyAutoRestOnLastExercise(exercises: RoutineExerciseContent[], suggestedSeconds: number): RoutineExerciseContent[] {
  if (exercises.length === 0) return exercises
  const last = byOrder(exercises)[exercises.length - 1]!
  if (last.restSeconds != null) return exercises
  return exercises.map((e) => (e.id === last.id ? { ...e, restSeconds: suggestedSeconds } : e))
}

export function applyAutoRestOnLastItem(items: Item[], suggestedSeconds: number): Item[] {
  if (items.length === 0) return items
  const last = byOrder(items)[items.length - 1]!
  if (last.type === "exercise") {
    if (last.restSeconds != null) return items
    return items.map((i) => (i.id === last.id ? { ...i, restSeconds: suggestedSeconds } : i))
  }
  const updated = applyAutoRestOnLastExercise(last.exercises, suggestedSeconds)
  if (updated === last.exercises) return items
  return items.map((i) => (i.id === last.id ? { ...i, exercises: updated } : i))
}

/** Agrega un ejercicio suelto al final. */
export function addExercise(c: RoutineContent, id: string, exerciseId: string, isEvaluation: boolean, suggestedRest: number): RoutineContent {
  const existing = applyAutoRestOnLastItem(byOrder(c.items), suggestedRest)
  const ex: RoutineItemExercise = { type: "exercise", id, exerciseId, order: existing.length, sets: defaultSets(isEvaluation) }
  return { ...c, items: renumber([...existing, ex]) }
}

/** Agrega un circuito vacío (3 vueltas) al final. */
export function addBlock(c: RoutineContent, id: string, suggestedRest: number): RoutineContent {
  const existing = applyAutoRestOnLastItem(byOrder(c.items), suggestedRest)
  const block: RoutineItemBlock = { type: "block", id, order: existing.length, name: "Circuito", rounds: 3, exercises: [] }
  return { ...c, items: renumber([...existing, block]) }
}

/** Agrega un ejercicio al final de un circuito (1 serie de 10). */
export function addExerciseToBlock(c: RoutineContent, blockId: string, id: string, exerciseId: string, suggestedRest: number): RoutineContent {
  return {
    ...c,
    items: c.items.map((i) => {
      if (i.id !== blockId || i.type !== "block") return i
      const withRest = applyAutoRestOnLastExercise(byOrder(i.exercises), suggestedRest)
      return { ...i, exercises: renumber([...withRest, { id, exerciseId, order: withRest.length, sets: repsSets(1, 10) }]) }
    }),
  }
}

export function removeItem(c: RoutineContent, id: string): RoutineContent {
  return { ...c, items: renumber(byOrder(c.items).filter((i) => i.id !== id)) }
}

export function updateItem(c: RoutineContent, id: string, patch: Partial<RoutineItemExercise> | Partial<RoutineItemBlock>): RoutineContent {
  return { ...c, items: c.items.map((i) => (i.id === id ? ({ ...i, ...patch } as Item) : i)) }
}

/** Mueve un elemento de la raíz una posición arriba (-1) o abajo (+1). Alternativa al arrastre (teclado, accesible). */
export function shiftRootItem(c: RoutineContent, id: string, delta: -1 | 1): RoutineContent {
  const items = byOrder(c.items)
  const from = items.findIndex((i) => i.id === id)
  const to = from + delta
  if (from === -1 || to < 0 || to >= items.length) return c
  return { ...c, items: renumber(arrayMove(items, from, to)) }
}

/** Igual que shiftRootItem, dentro de un circuito. */
export function shiftBlockExercise(block: RoutineItemBlock, exId: string, delta: -1 | 1): RoutineExerciseContent[] {
  const exs = byOrder(block.exercises)
  const from = exs.findIndex((e) => e.id === exId)
  const to = from + delta
  if (from === -1 || to < 0 || to >= exs.length) return block.exercises
  return renumber(arrayMove(exs, from, to))
}

// ─── Arrastrar y soltar ──────────────────────────────────────────────────────

export function arrayMove<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved as T)
  return next
}

type ItemLoc = { where: "root"; index: number } | { where: "block"; blockId: string; index: number }

export function locateItem(items: Item[], id: string): ItemLoc | null {
  const sorted = byOrder(items)
  const rootIdx = sorted.findIndex((i) => i.id === id)
  if (rootIdx !== -1) return { where: "root", index: rootIdx }
  for (const it of sorted) {
    if (it.type === "block") {
      const exIdx = byOrder(it.exercises).findIndex((e) => e.id === id)
      if (exIdx !== -1) return { where: "block", blockId: it.id, index: exIdx }
    }
  }
  return null
}

/** A qué contenedor pertenece (o apunta) un id: la raíz, o el circuito dueño del ejercicio o de la zona de soltar. */
export function containerIdOf(items: Item[], id: string): string | null {
  if (id === ROOT_CONTAINER_ID) return ROOT_CONTAINER_ID
  if (id.startsWith("block-drop-")) return id.slice("block-drop-".length)
  const loc = locateItem(items, id)
  if (!loc) return null
  return loc.where === "root" ? ROOT_CONTAINER_ID : loc.blockId
}

/**
 * Mueve el ejercicio o circuito arrastrado a su nueva posición. Un ejercicio puede moverse entre la raíz y
 * cualquier circuito (o entre circuitos); un circuito solo se reordena dentro de la raíz, nunca se anida.
 */
export function moveDraggedItem(content: RoutineContent, activeId: string, overId: string): RoutineContent {
  if (activeId === overId) return content
  const rootItems = byOrder(content.items)
  const activeLoc = locateItem(rootItems, activeId)
  if (!activeLoc) return content

  const blockExercises = new Map<string, RoutineExerciseContent[]>(
    rootItems.filter((i): i is RoutineItemBlock => i.type === "block").map((b) => [b.id, byOrder(b.exercises)]),
  )
  const rebuild = (list: Item[]) => renumber(list.map((i) => (i.type === "block" ? { ...i, exercises: renumber(blockExercises.get(i.id) ?? i.exercises) } : i)))

  if (activeLoc.where === "root" && rootItems[activeLoc.index]!.type === "block") {
    const toIdx = rootItems.findIndex((i) => i.id === overId)
    if (toIdx === -1) return content // un circuito no se suelta dentro de otro
    return { ...content, items: renumber(arrayMove(rootItems, activeLoc.index, toIdx)) }
  }

  // Mismo contenedor: arrayMove sobre los índices originales
  if (activeLoc.where === "root") {
    const toIdx = rootItems.findIndex((i) => i.id === overId)
    if (toIdx !== -1) return { ...content, items: renumber(arrayMove(rootItems, activeLoc.index, toIdx)) }
  } else {
    const exs = blockExercises.get(activeLoc.blockId)
    const toIdx = exs?.findIndex((e) => e.id === overId) ?? -1
    if (exs && toIdx !== -1) {
      blockExercises.set(activeLoc.blockId, arrayMove(exs, activeLoc.index, toIdx))
      return { ...content, items: rebuild(rootItems) }
    }
  }

  // Entre contenedores: se saca y se inserta donde se soltó
  let moving: RoutineExerciseContent | null = null
  if (activeLoc.where === "root") {
    const removed = rootItems.splice(activeLoc.index, 1)[0]
    if (!removed || removed.type !== "exercise") return content
    const { type: _type, ...bare } = removed
    moving = bare
  } else {
    const exs = blockExercises.get(activeLoc.blockId)
    if (!exs) return content
    moving = exs.splice(activeLoc.index, 1)[0] ?? null
  }
  if (!moving) return content

  if (overId === ROOT_CONTAINER_ID) {
    rootItems.push({ type: "exercise", ...moving })
  } else if (overId.startsWith("block-drop-")) {
    const exs = blockExercises.get(overId.slice("block-drop-".length))
    if (!exs) return content
    exs.push(moving)
  } else {
    const overRootIdx = rootItems.findIndex((i) => i.id === overId)
    if (overRootIdx !== -1) {
      rootItems.splice(overRootIdx, 0, { type: "exercise", ...moving })
    } else {
      let placed = false
      for (const exs of blockExercises.values()) {
        const idx = exs.findIndex((e) => e.id === overId)
        if (idx !== -1) { exs.splice(idx, 0, moving); placed = true; break }
      }
      if (!placed) return content
    }
  }
  return { ...content, items: rebuild(rootItems) }
}
