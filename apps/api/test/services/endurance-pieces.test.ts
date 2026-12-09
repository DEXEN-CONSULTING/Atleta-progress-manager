import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceNode } from "@atleta/db/schema"
import { MAX_PIECE_NAME, pieceNameSchema, pieceNodesError } from "../../src/services/endurance-pieces"

const step = (id: string, over: Partial<EnduranceNode> = {}): EnduranceNode => ({ type: "step", id, phase: "main", measure: { kind: "time", seconds: 600 }, target: { zone: 3 }, ...over }) as EnduranceNode
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`

describe("piezas del equipo · validación", () => {
  it("acepta pasos y bloques válidos", () => {
    assert.equal(pieceNodesError("run", [step(uuid(1))]), null)
    assert.equal(pieceNodesError("swim", [{ type: "repeat", id: uuid(2), times: 8, steps: [step(uuid(3), { measure: { kind: "distance", meters: 100 } })] } as EnduranceNode]), null)
  })
  it("rechaza vacío, ids repetidos y excesos de la disciplina", () => {
    assert.ok(pieceNodesError("run", []))
    assert.ok(pieceNodesError("run", [step(uuid(1)), step(uuid(1))]))
    assert.ok(pieceNodesError("swim", [step(uuid(1), { measure: { kind: "distance", meters: 16_000 } })]))
  })
  it("el nombre se recorta y tiene tope", () => {
    assert.equal(pieceNameSchema.parse("  6 × 400  "), "6 × 400")
    assert.equal(pieceNameSchema.safeParse("   ").success, false)
    assert.equal(pieceNameSchema.safeParse("x".repeat(MAX_PIECE_NAME + 1)).success, false)
  })
})
