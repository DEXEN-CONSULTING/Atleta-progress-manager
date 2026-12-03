import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { formatEstimateInline, isEndurance } from "../src/lib/discipline"

describe("isEndurance", () => {
  it("fuerza no es resistencia, aunque no tenga items", () => {
    assert.equal(isEndurance({ discipline: "strength", endurance: null }), false)
    assert.equal(isEndurance("strength"), false)
    assert.equal(isEndurance({}), false)
    assert.equal(isEndurance(null), false)
  })
  it("swim, bike y run son resistencia", () => {
    for (const d of ["swim", "bike", "run"]) {
      assert.equal(isEndurance(d), true)
      assert.equal(isEndurance({ discipline: d }), true)
    }
  })
  it("endurance presente basta", () => {
    assert.equal(isEndurance({ endurance: { v: 2 } }), true)
  })
})

describe("formatEstimateInline", () => {
  it("duración y distancia, con ≈ si es estimada", () => {
    assert.equal(formatEstimateInline({ durationSeconds: 2700, distanceMeters: 8500, estimated: true }), "≈ 45 min · 8,5 km")
    assert.equal(formatEstimateInline({ durationSeconds: 5400, distanceMeters: 400, estimated: false }), "1 h 30 min · 400 m")
  })
  it("vacío sin datos", () => {
    assert.equal(formatEstimateInline(null), "")
    assert.equal(formatEstimateInline({ durationSeconds: 0, distanceMeters: 0 }), "")
  })
})
