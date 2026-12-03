import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { isEndurance } from "../src/lib/discipline"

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
