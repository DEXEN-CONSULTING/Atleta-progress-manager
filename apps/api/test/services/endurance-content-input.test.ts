import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { ZodError } from "zod"
import {
  enduranceContentInputSchema,
  MAX_ENDURANCE_INPUT_JSON_CHARS,
  normalizeEnduranceContent,
  toEnduranceInput,
  type EnduranceContentInput,
} from "../../src/services/endurance-content-input"
import { enduranceContentSchema } from "../../src/services/endurance-content-schema"

const ID_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

function seqIds() {
  let n = 0
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
}

const swim: EnduranceContentInput = {
  environment: "pool_25",
  notes: "Técnica y series",
  steps: [
    { type: "step", phase: "warmup", measure: { kind: "distance", meters: 400 }, target: { zone: 1 }, swim: { stroke: "free" } },
    {
      type: "repeat",
      times: 4,
      restAfterSeconds: 30,
      steps: [
        { type: "step", phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 20 } },
        { type: "repeat", times: 2, steps: [{ type: "step", phase: "drills", measure: { kind: "distance", meters: 25 }, swim: { variant: "kick" } }] },
      ],
    },
  ],
}

describe("normalizeEnduranceContent", () => {
  it("rellena ids y arma el contenido v2 de la disciplina", () => {
    const c = normalizeEnduranceContent(swim, "swim", { newId: seqIds() })
    assert.equal(c.v, 2)
    assert.equal(c.format, "endurance")
    assert.equal(c.discipline, "swim")
    assert.equal(c.environment, "pool_25")
    assert.equal(c.steps.length, 2)
    const ids: string[] = []
    const walk = (nodes: EnduranceContent["steps"]) => nodes.forEach((n) => { ids.push(n.id); if (n.type === "repeat") walk(n.steps) })
    walk(c.steps)
    assert.equal(ids.length, 5)
    assert.equal(new Set(ids).size, 5)
    assert.equal(ids[0], "00000000-0000-4000-8000-000000000001")
    // El resultado ya cumple el schema que se guarda
    assert.ok(enduranceContentSchema.safeParse(c).success)
  })

  it("conserva los ids dados y rechaza los repetidos diciendo cuál", () => {
    const c = normalizeEnduranceContent({ steps: [{ type: "step", id: ID_1, phase: "main", measure: { kind: "time", seconds: 600 } }] }, "run")
    assert.equal(c.steps[0]!.id, ID_1)
    assert.throws(
      () => normalizeEnduranceContent({ steps: [
        { type: "step", id: ID_1, phase: "main", measure: { kind: "time", seconds: 600 } },
        { type: "repeat", times: 2, steps: [{ type: "step", id: ID_1, phase: "cooldown", measure: { kind: "open" } }] },
      ] }, "run"),
      (e) => e instanceof ZodError && e.issues[0]!.message.includes(`El id ${ID_1} está repetido`) && e.issues[0]!.path.join(".") === "steps.1.steps.0.id",
    )
  })

  it("los errores señalan el campo real, no 'debe ser step/repeat'", () => {
    const issues = (input: unknown) => {
      try { normalizeEnduranceContent(input, "run") } catch (e) { return (e as ZodError).issues.map((i) => `${i.path.join(".")}: ${i.message}`) }
      return []
    }
    assert.deepEqual(issues({ steps: [{ type: "step", phase: "main" }] }).map((m) => m.split(":")[0]), ["steps.0.measure"])
    assert.deepEqual(issues({ steps: [{ type: "repeat", times: 3 }] }).map((m) => m.split(":")[0]), ["steps.0.steps"])
    const deep = issues({ steps: [{ type: "repeat", times: 2, steps: [{ type: "repeat", times: 2, steps: [{ type: "repeat", times: 2, steps: [{ type: "step", phase: "main", measure: { kind: "open" } }] }] }] }] })
    assert.equal(deep.length, 1)
    assert.match(deep[0]!, /^steps\.0\.steps\.0\.steps\.0\.type: Máximo 2 niveles/)
    assert.ok(!issues({ steps: [{ type: "otra" }] })[0]!.includes("debe ser"))
  })

  it("rechaza lo que el schema guardado no admite (ZodError)", () => {
    const bad = (input: unknown, discipline: "swim" | "bike" | "run", re: RegExp) =>
      assert.throws(() => normalizeEnduranceContent(input, discipline), (e) => e instanceof ZodError && re.test(JSON.stringify(e.issues)))
    bad({ steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 100 }, swim: { stroke: "free" } }] }, "run", /solo aplica a natación/)
    bad({ environment: "pool_25", steps: [] }, "run", /no aplica a run/)
    bad({ steps: [{ type: "repeat", times: 1, steps: [{ type: "step", phase: "main", measure: { kind: "open" } }] }] }, "run", /times|too_small/)
    bad({ steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 100 }, extra: 1 }] }, "run", /unrecognized_keys/)
    bad({ steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 20_000 }, target: { zone: 2 } }] }, "swim", /Máximo 15000 m/)
  })

  it("rechaza contenido demasiado grande antes de normalizar", () => {
    const step = { type: "step" as const, phase: "main" as const, measure: { kind: "open" as const }, notes: "y".repeat(500), label: "z".repeat(500) }
    const huge = { steps: Array.from({ length: 100 }, () => step) }
    assert.ok(JSON.stringify(huge).length > MAX_ENDURANCE_INPUT_JSON_CHARS)
    assert.equal(enduranceContentInputSchema.safeParse(huge).success, false)
    assert.throws(() => normalizeEnduranceContent(huge, "run"), ZodError)
  })
})

describe("toEnduranceInput", () => {
  it("es la inversa: conserva ids y vuelve a entrar sin cambios", () => {
    const c = normalizeEnduranceContent(swim, "swim", { newId: seqIds() })
    const input = toEnduranceInput(c)
    assert.equal("v" in input, false)
    assert.equal("discipline" in input, false)
    assert.deepEqual(input.steps, c.steps)
    assert.deepEqual(normalizeEnduranceContent(input, "swim", { newId: seqIds() }), c)
    // Es una copia: no comparte referencias con el contenido guardado
    assert.notEqual(input.steps, c.steps)
  })

  it("omite environment y notes ausentes", () => {
    const c = normalizeEnduranceContent({ steps: [] }, "bike")
    assert.deepEqual(toEnduranceInput(c), { steps: [] })
  })
})
