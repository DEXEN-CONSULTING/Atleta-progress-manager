import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceRepeat, EnduranceStep } from "@atleta/db/schema"
import {
  addNode, canNestRepeat, contentTotals, duplicateNode, emptyContent, measureValue, moveNode, newRepeat, newStep, removeNode, repeatDepth,
  setMeasure, setZone, stepSummary, updateNode, validateContent, zoneOptions,
} from "../src/app/(app)/teams/[teamId]/coach/constructor/endurance-logic"

let n = 0
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`

describe("editor de resistencia · árbol", () => {
  it("agrega, mueve, duplica y quita por id", () => {
    n = 0
    const a = newStep({ newId: id, phase: "warmup", seconds: 600 })
    const b = newStep({ newId: id, zone: 3 })
    let steps = addNode(addNode([], null, a), null, b)
    steps = moveNode(steps, b.id, -1)
    assert.deepEqual(steps.map((s) => s.id), [b.id, a.id])
    assert.deepEqual(moveNode(steps, b.id, -1).map((s) => s.id), [b.id, a.id])
    steps = duplicateNode(steps, a.id, id)
    assert.equal(steps.length, 3)
    assert.notEqual(steps[1]!.id, steps[2]!.id)
    steps = removeNode(steps, b.id)
    assert.equal(steps.length, 2)
  })

  it("bloques repeat: agregar dentro, profundidad y mover interno", () => {
    n = 0
    const r = newRepeat({ newId: id })
    let steps = addNode([], null, r)
    const extra = newStep({ newId: id })
    steps = addNode(steps, r.id, extra)
    assert.equal((steps[0] as EnduranceRepeat).steps.length, 3)
    steps = moveNode(steps, extra.id, -1)
    assert.equal((steps[0] as EnduranceRepeat).steps[1]!.id, extra.id)
    assert.equal(repeatDepth(steps, r.id), 1)
    assert.equal(canNestRepeat(steps, null), true)
    assert.equal(canNestRepeat(steps, r.id), true)
    const inner = newRepeat({ newId: id })
    steps = addNode(steps, r.id, inner)
    assert.equal(repeatDepth(steps, inner.id), 2)
    assert.equal(canNestRepeat(steps, inner.id), false)
  })

  it("edita medida y zona sin perder el resto del objetivo", () => {
    n = 0
    const s = { ...newStep({ newId: id }), target: { rpe: 6 } } as EnduranceStep
    const z = setZone(s, 3, 4)
    assert.deepEqual(z.target, { rpe: 6, zone: 3, zoneTo: 4 })
    assert.deepEqual(setZone(z, 3, 2).target, { rpe: 6, zone: 3 })
    assert.deepEqual(setZone(z, null).target, { rpe: 6 })
    assert.equal(setZone({ ...s, target: { zone: 2 } }, null).target, undefined)
    assert.equal(measureValue(setMeasure(s, "time", 12.5)), 12.5)
    assert.deepEqual(setMeasure(s, "distance", 800).measure, { kind: "distance", meters: 800 })
    assert.deepEqual(setMeasure(s, "open").measure, { kind: "open" })
    assert.equal(stepSummary(z), "10 min · Z3–Z4")
    assert.deepEqual(zoneOptions(5), [1, 2, 3, 4, 5])
  })
})

describe("editor de resistencia · validación y resumen", () => {
  it("contenido válido pasa por el schema de la API", () => {
    n = 0
    const c = { ...emptyContent("run"), steps: [newStep({ newId: id, phase: "warmup", seconds: 600, zone: 1 }), newRepeat({ newId: id })] }
    const v = validateContent(c)
    assert.equal(v.ok, true)
    const t = contentTotals(c)
    // 10 min + 4 × (3 + 2) min
    assert.equal(t.durationSeconds, 600 + 4 * 300)
    assert.equal(t.estimate.byZone[4]!.seconds, 4 * 180)
  })

  it("sesión vacía es válida (se puede guardar sin pasos)", () => {
    assert.equal(validateContent(emptyContent("bike")).ok, true)
  })

  it("rechaza con mensajes por paso", () => {
    n = 0
    const bad = { ...emptyContent("run"), steps: [{ ...newStep({ newId: id }), measure: { kind: "time", seconds: 0 } } as EnduranceStep] }
    const v = validateContent(bad)
    assert.equal(v.ok, false)
    if (!v.ok) assert.match(v.issues[0]!.message, /Paso 1: la duración/)

    const rep = { ...emptyContent("run"), steps: [{ ...newRepeat({ newId: id }), times: 1 }] }
    const r = validateContent(rep)
    assert.equal(r.ok, false)
    if (!r.ok) assert.match(r.issues[0]!.message, /repeticiones/)
  })

  it("reglas del schema: ambiente y disciplina", () => {
    n = 0
    const c = { ...emptyContent("bike"), environment: "pool_25" as const, steps: [newStep({ newId: id })] }
    const v = validateContent(c)
    assert.equal(v.ok, false)
    if (!v.ok) assert.match(v.issues[0]!.message, /no aplica/)
    const dup = { ...emptyContent("run"), steps: [newStep({ newId: () => "00000000-0000-4000-8000-000000000999" }), newStep({ newId: () => "00000000-0000-4000-8000-000000000999" })] }
    assert.equal(validateContent(dup).ok, false)
  })

  it("actualiza un nodo anidado", () => {
    n = 0
    const r = newRepeat({ newId: id })
    const target = (r.steps[0] as EnduranceStep).id
    const steps = updateNode([r], target, (s) => setMeasure(s as EnduranceStep, "time", 5))
    assert.equal(measureValue(((steps[0] as EnduranceRepeat).steps[0]) as EnduranceStep), 5)
  })
})
