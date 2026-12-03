import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { buildEnduranceRows, buildSummary, fichaState } from "../src/components/coach-ui/ficha-sesion/logic"

const content: EnduranceContent = {
  v: 2, format: "endurance", discipline: "run",
  steps: [
    { type: "step", id: "a", phase: "warmup", measure: { kind: "time", seconds: 600 }, target: { zone: 2 } },
    { type: "repeat", id: "r", times: 4, restAfterSeconds: 60, steps: [
      { type: "step", id: "b", phase: "main", measure: { kind: "distance", meters: 1000 }, target: { zone: 4, zoneTo: 5 }, notes: " fuerte " },
    ] },
  ],
}

describe("ficha de sesión", () => {
  it("aplana pasos y repeat con profundidad, fase, zona y notas", () => {
    const rows = buildEnduranceRows(content)
    assert.deepEqual(rows.map((r) => [r.kind, r.depth]), [["step", 0], ["repeat", 0], ["step", 1]])
    assert.equal(rows[0]!.phaseLabel, "Calentamiento")
    assert.equal(rows[0]!.zone, "Z2")
    assert.match(rows[1]!.text, /^4 ×/)
    assert.equal(rows[2]!.zone, "Z4–Z5")
    assert.equal(rows[2]!.notes, "fuerte")
  })
  it("no inventa carga ni zonas", () => {
    const s = buildSummary(content, { durationSeconds: 0, distanceMeters: 0, byZone: {} })
    assert.equal(s.load, null)
    assert.equal(s.totals, "")
    assert.deepEqual(s.zones, [])
    assert.equal(buildSummary(content, null, 120).load, 120)
  })
  it("estima del contenido si no hay estimación", () => {
    const s = buildSummary(content)
    assert.ok(s.totals.length > 0)
    assert.ok(s.zones.length > 0)
  })
  it("estados", () => {
    assert.equal(fichaState({ error: true }), "error")
    assert.equal(fichaState({ loading: true }), "loading")
    assert.equal(fichaState({ endurance: { ...content, steps: [] } }), "empty")
    assert.equal(fichaState({ endurance: content }), "endurance")
    assert.equal(fichaState({ exercises: [{ name: "Sentadilla" }] }), "strength")
    assert.equal(fichaState({ exercises: [] }), "empty")
  })
})
