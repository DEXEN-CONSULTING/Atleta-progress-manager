import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { pickLoadModel } from "@atleta/endurance"
import { loadModelInputSchema, reinterpolateScores } from "../../src/services/load-model-schema"

const base = { method: "eco", zoneCount: 5, zoneScores: [1, 2, 4, 8, 16], disciplineFactors: { swim: 1, bike: 0.8, run: 1.1 } }
const ok = (v: unknown) => loadModelInputSchema.safeParse(v).success

describe("reinterpolateScores", () => {
  it("conserva extremos y es no decreciente", () => {
    const out = reinterpolateScores([1, 2, 4, 8, 16], 8)
    assert.equal(out.length, 8)
    assert.equal(out[0], 1)
    assert.equal(out[7], 16)
    for (let i = 1; i < out.length; i++) assert.ok(out[i]! >= out[i - 1]!)
  })
  it("mismo nº de zonas devuelve la misma curva", () => {
    assert.deepEqual(reinterpolateScores([1, 2, 4, 8, 16], 5), [1, 2, 4, 8, 16])
  })
  it("5 → 7 interpola por posición relativa", () => {
    assert.deepEqual(reinterpolateScores([1, 2, 3, 4, 5], 7), [1, 1.67, 2.33, 3, 3.67, 4.33, 5])
  })
  it("8 → 5 toma puntos de la curva", () => {
    const out = reinterpolateScores([1, 2, 3, 4, 5, 6, 7, 8], 5)
    assert.equal(out.length, 5)
    assert.equal(out[0], 1)
    assert.equal(out[4], 8)
  })
})

describe("pickLoadModel", () => {
  const v = [{ effectiveFrom: "2026-03-01" }, { effectiveFrom: "2026-01-01" }, { effectiveFrom: "2026-06-01" }]
  it("elige la más reciente que no supera la fecha, sin importar el orden", () => {
    assert.equal(pickLoadModel(v, "2026-03-01")?.effectiveFrom, "2026-03-01")
    assert.equal(pickLoadModel(v, "2026-05-31")?.effectiveFrom, "2026-03-01")
    assert.equal(pickLoadModel(v, "2027-01-01")?.effectiveFrom, "2026-06-01")
  })
  it("null si todas son futuras", () => assert.equal(pickLoadModel(v, "2025-12-31"), null))
})

describe("loadModelInputSchema", () => {
  it("acepta un modelo válido", () => assert.ok(ok(base)))
  it("rechaza nº de zonas fuera de 5/7/8/10 y longitud distinta", () => {
    assert.ok(ok({ ...base, zoneCount: 10, zoneScores: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }))
    assert.ok(!ok({ ...base, zoneCount: 9, zoneScores: [1, 2, 3, 4, 5, 6, 7, 8, 9] }))
    assert.ok(!ok({ ...base, zoneCount: 10 }))
    assert.ok(!ok({ ...base, zoneCount: 6, zoneScores: [1, 2, 3, 4, 5, 6] }))
    assert.ok(!ok({ ...base, zoneCount: 7 }))
  })
  it("rechaza puntajes fuera de (0, 50] o decrecientes", () => {
    assert.ok(!ok({ ...base, zoneScores: [0, 2, 4, 8, 16] }))
    assert.ok(!ok({ ...base, zoneScores: [1, 2, 4, 8, 51] }))
    assert.ok(!ok({ ...base, zoneScores: [1, 4, 2, 8, 16] }))
  })
  it("rechaza factores fuera de (0, 2] o con fuerza", () => {
    assert.ok(!ok({ ...base, disciplineFactors: { swim: 0, bike: 1, run: 1 } }))
    assert.ok(!ok({ ...base, disciplineFactors: { swim: 2.1, bike: 1, run: 1 } }))
    assert.ok(!ok({ ...base, disciplineFactors: { swim: 1, bike: 1, run: 1, strength: 1 } }))
  })
})
