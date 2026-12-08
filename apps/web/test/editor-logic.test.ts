import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { RoutineContent } from "@atleta/db/schema"
import {
  addBlock, addExercise, addExerciseToBlock, applyAutoRestOnLastItem, containerIdOf, draftFromSet, draftToSet, emptyBlockCount, exerciseCount,
  moveDraggedItem, quickDrafts, ROOT_CONTAINER_ID, shiftBlockExercise, shiftRootItem,
} from "../src/app/(app)/teams/[teamId]/plantillas/[routineId]/editor/logic"
import { effortText, loadText, relativeDay, safeInternalPath, secondsText, setsLine } from "../src/components/workout-ui/workout-logic"

const base = (): RoutineContent => ({
  v: 1,
  items: [
    { type: "exercise", id: "a", exerciseId: "ex-a", order: 0, sets: [{ setNumber: 1, setType: "reps", targetReps: 10 }] },
    { type: "block", id: "b", order: 1, rounds: 3, exercises: [
      { id: "b1", exerciseId: "ex-b1", order: 0, sets: [] },
      { id: "b2", exerciseId: "ex-b2", order: 1, sets: [] },
    ] },
    { type: "exercise", id: "c", exerciseId: "ex-c", order: 2, sets: [] },
  ],
})
const rootIds = (c: RoutineContent) => [...c.items].sort((a, b) => a.order - b.order).map((i) => i.id)
const blockIds = (c: RoutineContent) => {
  const b = c.items.find((i) => i.id === "b")
  return b && b.type === "block" ? [...b.exercises].sort((x, y) => x.order - y.order).map((e) => e.id) : []
}

describe("editor de fuerza: lógica", () => {
  it("borradores ida y vuelta (repeticiones con carga y tiempo sin carga)", () => {
    const d = draftFromSet({ setNumber: 1, setType: "reps", targetReps: 8, loadType: "rpe", loadValue: 8 })
    assert.deepEqual(draftToSet(d), { setNumber: 1, setType: "reps", targetReps: 8, loadType: "rpe", loadValue: 8 })
    assert.deepEqual(draftToSet({ ...d, setType: "time", targetDurationSeconds: "30" }), { setNumber: 1, setType: "time", targetDurationSeconds: 30 })
  })
  it("series rápidas: cuenta acotada y valor aplicado", () => {
    const d = draftFromSet({ setNumber: 1, setType: "reps", targetReps: 8 })
    const q = quickDrafts([d], "4", "12")
    assert.equal(q.length, 4)
    assert.deepEqual(q.map((x) => x.targetReps), ["12", "12", "12", "12"])
    assert.equal(quickDrafts([d], "99", "").length, 20)
  })
  it("agregar ejercicio pone el descanso sugerido al último sin descanso", () => {
    const c = addExercise(base(), "n", "ex-n", false, 75)
    assert.equal(rootIds(c).at(-1), "n")
    const c2 = c.items.find((i) => i.id === "c")
    assert.equal(c2?.type === "exercise" ? c2.restSeconds : null, 75)
    assert.equal(exerciseCount(c), 5)
  })
  it("evaluación: escalera al RM", () => {
    const c = addExercise({ v: 1, items: [] }, "n", "ex-n", true, 60)
    const n = c.items[0]
    assert.equal(n?.type === "exercise" ? n.sets.length : 0, 3)
  })
  it("circuito vacío cuenta para no guardar; agregar dentro", () => {
    let c = addBlock({ v: 1, items: [] }, "k", 60)
    assert.equal(emptyBlockCount(c), 1)
    c = addExerciseToBlock(c, "k", "k1", "ex", 60)
    assert.equal(emptyBlockCount(c), 0)
  })
  it("descanso automático en el último del circuito", () => {
    const items = applyAutoRestOnLastItem(base().items.slice(0, 2), 45)
    const b = items.find((i) => i.id === "b")
    assert.equal(b?.type === "block" ? b.exercises.find((e) => e.id === "b2")?.restSeconds : null, 45)
  })
  it("mover con flechas en la raíz y en el circuito", () => {
    assert.deepEqual(rootIds(shiftRootItem(base(), "c", -1)), ["a", "c", "b"])
    assert.deepEqual(rootIds(shiftRootItem(base(), "a", -1)), ["a", "b", "c"])
    const b = base().items[1]
    assert.ok(b && b.type === "block")
    assert.deepEqual(shiftBlockExercise(b, "b2", -1).map((e) => e.id), ["b2", "b1"])
  })
  it("arrastrar: reordenar, entrar y salir de un circuito; un circuito no se anida", () => {
    assert.deepEqual(rootIds(moveDraggedItem(base(), "c", "a")), ["c", "a", "b"])
    const into = moveDraggedItem(base(), "a", "b1")
    assert.deepEqual(rootIds(into), ["b", "c"])
    assert.deepEqual(blockIds(into), ["a", "b1", "b2"])
    const out = moveDraggedItem(base(), "b2", ROOT_CONTAINER_ID)
    assert.deepEqual(rootIds(out), ["a", "b", "c", "b2"])
    assert.deepEqual(blockIds(out), ["b1"])
    assert.deepEqual(rootIds(moveDraggedItem(base(), "b", "b1")), ["a", "b", "c"])
    assert.equal(containerIdOf(base().items, "b1"), "b")
    assert.equal(containerIdOf(base().items, "c"), ROOT_CONTAINER_ID)
  })
})

describe("textos de entrenamiento", () => {
  it("series y carga", () => {
    assert.equal(secondsText(90), "1 min 30 s")
    assert.equal(secondsText(45), "45 s")
    assert.equal(loadText({ loadType: "percent_rm", loadValue: 80 }), "80 % RM")
    assert.equal(effortText({ setType: "reps", targetReps: 10 }, true), "10 reps por lado")
    assert.equal(setsLine([{ setNumber: 1, setType: "reps", targetReps: 10, loadType: "rpe", loadValue: 8 }, { setNumber: 2, setType: "reps", targetReps: 10, loadType: "rpe", loadValue: 8 }]), "2 × 10 reps · RPE 8")
    assert.equal(setsLine([{ setNumber: 1, setType: "reps", targetReps: 10 }, { setNumber: 2, setType: "reps", targetReps: 8 }]), "2 series")
  })
  it("día relativo", () => {
    assert.equal(relativeDay("2026-12-07", "2026-12-07"), "Hoy")
    assert.equal(relativeDay("2026-12-08", "2026-12-07"), "Mañana")
    assert.equal(relativeDay("2026-12-06", "2026-12-07"), "Ayer")
  })
  it("?from= solo acepta rutas internas", () => {
    assert.equal(safeInternalPath("/teams/x/coach"), "/teams/x/coach")
    assert.equal(safeInternalPath("//evil.com"), null)
    assert.equal(safeInternalPath("https://evil.com"), null)
    assert.equal(safeInternalPath(null), null)
  })
})
