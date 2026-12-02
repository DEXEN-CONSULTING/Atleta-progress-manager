import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { isEnduranceContent, type EnduranceContent, type RoutineContent } from "@atleta/db/schema"
import { cloneEnduranceContent, cloneRoutineContent } from "../../src/services/routine-content"
import { toRoutineOutput } from "../../src/services/routine-output"

const uuid = () => crypto.randomUUID()

const v2: EnduranceContent = {
  v: 2,
  format: "endurance",
  discipline: "swim",
  notes: "n",
  steps: [
    { type: "step", id: uuid(), phase: "warmup", measure: { kind: "distance", meters: 200 }, target: { zone: 1, cadenceRpm: [80, 90] }, swim: { equipment: ["fins"] }, rest: { kind: "rest", seconds: 10 } },
    {
      type: "repeat", id: uuid(), times: 3,
      steps: [{ type: "repeat", id: uuid(), times: 2, steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "open" } }] }],
    },
  ],
}
const v1: RoutineContent = { v: 1, items: [] }

const ids = (nodes: EnduranceContent["steps"]): string[] => nodes.flatMap((n) => (n.type === "repeat" ? [n.id, ...ids(n.steps)] : [n.id]))

describe("isEnduranceContent", () => {
  it("solo es verdadero para v: 2", () => {
    assert.equal(isEnduranceContent(v2), true)
    assert.equal(isEnduranceContent(v1), false)
    assert.equal(isEnduranceContent(null), false)
    assert.equal(isEnduranceContent(undefined), false)
    assert.equal(isEnduranceContent("x"), false)
    assert.equal(isEnduranceContent({}), false)
  })
})

describe("toRoutineOutput", () => {
  it("resistencia: content placeholder y endurance con el contenido real", () => {
    const out = toRoutineOutput({ id: "r", discipline: "swim", content: v2 as unknown as RoutineContent })
    assert.deepEqual(out.content, { v: 1, items: [] })
    assert.equal(out.endurance, v2)
    assert.equal(out.discipline, "swim")
  })
  it("fuerza: content igual y endurance null", () => {
    const content: RoutineContent = { v: 1, items: [] }
    const out = toRoutineOutput({ id: "r", discipline: "strength", content })
    assert.equal(out.content, content)
    assert.equal(out.endurance, null)
  })
})

describe("cloneEnduranceContent", () => {
  it("cambia todos los ids recursivamente y conserva el resto sin compartir referencias", () => {
    const copy = cloneEnduranceContent(v2)
    const before = new Set(ids(v2.steps))
    const after = ids(copy.steps)
    assert.equal(after.length, before.size)
    assert.ok(after.every((id) => !before.has(id)))
    const strip = (nodes: EnduranceContent["steps"]): unknown => JSON.parse(JSON.stringify(nodes, (k, v) => (k === "id" ? undefined : v)))
    assert.deepEqual(strip(copy.steps), strip(v2.steps))
    const first = copy.steps[0]!
    assert.ok(first.type === "step" && first.target?.cadenceRpm !== (v2.steps[0] as { target: { cadenceRpm: number[] } }).target.cadenceRpm)
  })
  it("cloneRoutineContent no revienta con v2 y lo clona como resistencia", () => {
    const copy = cloneRoutineContent(v2 as unknown as RoutineContent) as unknown as EnduranceContent
    assert.equal(copy.v, 2)
    assert.notEqual(copy.steps[0]!.id, v2.steps[0]!.id)
  })
})
