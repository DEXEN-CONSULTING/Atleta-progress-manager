import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import type { EnduranceContent, EnduranceNode, EnduranceStep } from "@atleta/db/schema"
import { content as strengthFixture } from "./ai-routine-editor/helpers"
import {
  assertDisciplineMatchesContent,
  enduranceContentSchema,
  MAX_ENDURANCE_EXPANDED_STEPS,
  MAX_ENDURANCE_NODES,
  MAX_REPEAT_TIMES,
  MAX_SESSION_METERS,
  MAX_SESSION_SECONDS,
  routineAnyContentSchema,
} from "../../src/services/endurance-content-schema"

let n = 0
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
const step = (p: Partial<EnduranceStep> = {}): EnduranceStep => ({ type: "step", id: id(), phase: "main", measure: { kind: "distance", meters: 100 }, ...p })
const rep = (times: number, steps: EnduranceNode[], extra: object = {}): EnduranceNode => ({ type: "repeat", id: id(), times, steps, ...extra })
const content = (steps: EnduranceNode[], extra: Partial<EnduranceContent> = {}): EnduranceContent => ({
  v: 2,
  format: "endurance",
  discipline: "swim",
  steps,
  ...extra,
})
const ok = (c: unknown) => assert.equal(enduranceContentSchema.safeParse(c).success, true, JSON.stringify(enduranceContentSchema.safeParse(c)))
const bad = (c: unknown, msg?: RegExp) => {
  const r = enduranceContentSchema.safeParse(c)
  assert.equal(r.success, false)
  if (msg && !r.success) assert.match(r.error.issues.map((i) => i.message).join("|"), msg)
}

describe("enduranceContentSchema", () => {
  it("acepta una sesión válida con bloques anidados a 2 niveles", () => {
    ok(content([
      step({ phase: "warmup", measure: { kind: "distance", meters: 400 }, target: { zone: 1 }, label: "Pre-nado" }),
      rep(2, [rep(5, [step({ measure: { kind: "distance", meters: 300 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 60 } })])], { restAfterSeconds: 180 }),
      step({ measure: { kind: "open" }, label: "Estiramientos" }),
    ], { environment: "pool_25", notes: "Sesión de umbral" }))
  })

  it("rechaza más de 2 niveles de anidación", () => {
    bad(content([rep(2, [rep(2, [rep(2, [step()])])])]))
  })

  it("times debe estar entre 2 y 50", () => {
    bad(content([rep(1, [step()])]))
    bad(content([rep(MAX_REPEAT_TIMES + 1, [step()])]))
    ok(content([rep(2, [step()])]))
    ok(content([rep(MAX_REPEAT_TIMES, [step()])]))
  })

  it("zonas entre 1 y 10, y zoneTo mayor que zone", () => {
    bad(content([step({ target: { zone: 0 } })]))
    bad(content([step({ target: { zone: 11 } })]))
    ok(content([step({ target: { zone: 10 } })]))
    bad(content([step({ target: { zone: 4, zoneTo: 3 } })]), /zoneTo/)
    bad(content([step({ target: { zone: 4, zoneTo: 4 } })]), /zoneTo/)
    bad(content([step({ target: { zoneTo: 4 } })]), /zone/)
    bad(content([step({ target: { zone: 3, progressive: true } })]), /progressive/)
    ok(content([step({ target: { zone: 3, zoneTo: 4, progressive: true } })]))
  })

  it("una sola medida por paso", () => {
    bad(content([step({ measure: { kind: "distance", meters: 100, seconds: 30 } as never })]))
    bad(content([step({ measure: { kind: "time", meters: 100 } as never })]))
    bad(content([{ ...step(), meters: 100 } as never]))
    bad(content([step({ measure: { kind: "distance", meters: 0 } })]))
  })

  it("ids únicos en toda la sesión", () => {
    const a = step()
    bad(content([a, { ...step(), id: a.id }]), /únicos/)
    const b = step()
    bad(content([rep(2, [b]), { ...step(), id: b.id }]), /únicos/)
  })

  it("ids deben ser uuid", () => {
    bad(content([{ ...step(), id: "no-uuid" }]))
  })

  it("objetivos propios de cada disciplina", () => {
    bad(content([step({ target: { powerPctFtp: 90 } })]), /ciclismo/)
    bad(content([step({ target: { paceSecondsPerKm: 300 } })]), /carrera/)
    bad(content([step({ swim: { stroke: "free" } })], { discipline: "run" }), /natación/)
    ok(content([step({ target: { powerPctFtp: 90, cadenceRpm: [90, 100] } })], { discipline: "bike" }))
    bad(content([step({ target: { cadenceRpm: [100, 90] } })], { discipline: "bike" }))
    ok(content([step({ target: { paceSecondsPer100m: 105 }, swim: { stroke: "back", variant: "kick", equipment: ["fins"] } })]))
  })

  it("ambiente compatible con la disciplina", () => {
    bad(content([step()], { environment: "trail" }))
    ok(content([step()], { discipline: "run", environment: "trail" }))
  })

  it("topes por sesión: nodos, pasos expandidos, distancia y tiempo", () => {
    bad(content(Array.from({ length: MAX_ENDURANCE_NODES + 1 }, () => step({ measure: { kind: "open" } }))))
    // 50 × 50 = 2500 pasos expandidos > tope
    bad(content([rep(MAX_REPEAT_TIMES, [rep(MAX_REPEAT_TIMES, [step()])])]), new RegExp(String(MAX_ENDURANCE_EXPANDED_STEPS)))
    bad(content([rep(20, [step({ measure: { kind: "distance", meters: 1000 } })])]), /m por sesión de swim/)
    ok(content([rep(10, [step({ measure: { kind: "distance", meters: 1000 } })])]))
    bad(content([step({ measure: { kind: "time", seconds: MAX_SESSION_SECONDS + 1 } })]))
    bad(content([rep(10, [step({ measure: { kind: "time", seconds: 5000 } })])], { discipline: "bike" }), /h de pasos/)
    assert.ok(MAX_SESSION_METERS.bike > MAX_SESSION_METERS.run && MAX_SESSION_METERS.run > MAX_SESSION_METERS.swim)
  })

  it("sendoff no aplica a pasos abiertos, el descanso fijo sí", () => {
    bad(content([step({ measure: { kind: "open" }, rest: { kind: "sendoff", seconds: 60 } })]), /sendoff/)
    ok(content([step({ measure: { kind: "open" }, rest: { kind: "rest", seconds: 60 } })]))
  })

  it("el tope de tiempo cuenta de la salida solo el descanso real", () => {
    // 40 × (4 min c/5:00) = 12 h exactas de reloj: no excede; contar trabajo + salida (24 h) sí lo haría
    ok(content([rep(40, [step({ measure: { kind: "time", seconds: 240 }, rest: { kind: "sendoff", seconds: 300 } })])], { discipline: "run" }))
  })

  it("rechaza claves desconocidas y versiones incorrectas", () => {
    bad({ ...content([step()]), extra: 1 })
    bad({ ...content([step()]), v: 1 })
    bad({ ...content([step()]), discipline: "strength" })
  })
})

describe("routineAnyContentSchema (unión v1 | v2)", () => {
  const v1 = { v: 1, items: [] }

  it("despacha por v", () => {
    assert.equal(routineAnyContentSchema.safeParse(v1).success, true)
    const real = routineAnyContentSchema.safeParse(strengthFixture())
    assert.equal(real.success, true, JSON.stringify(real))
    assert.deepEqual(real.success && real.data, strengthFixture())
    assert.equal(routineAnyContentSchema.safeParse(content([step()])).success, true)
  })

  it("errores del schema que corresponde y v desconocida", () => {
    assert.equal(routineAnyContentSchema.safeParse({ v: 3 }).success, false)
    assert.equal(routineAnyContentSchema.safeParse(null).success, false)
    const r = routineAnyContentSchema.safeParse(content([rep(1, [step()])]))
    assert.equal(r.success, false)
    if (!r.success) assert.deepEqual(r.error.issues[0]?.path.slice(0, 2), ["steps", 0])
  })
})

describe("assertDisciplineMatchesContent", () => {
  const v2 = content([step()])
  const throwsBad = (fn: () => void) => assert.throws(fn, (e) => e instanceof TRPCError && e.code === "BAD_REQUEST")

  it("strength solo v1", () => {
    assertDisciplineMatchesContent("strength", { v: 1 })
    throwsBad(() => assertDisciplineMatchesContent("strength", v2))
  })

  it("resistencia solo v2 de su misma disciplina", () => {
    assertDisciplineMatchesContent("swim", v2)
    throwsBad(() => assertDisciplineMatchesContent("swim", { v: 1 }))
    throwsBad(() => assertDisciplineMatchesContent("bike", v2))
  })
})
