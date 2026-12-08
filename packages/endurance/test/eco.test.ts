import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { eco, pickLoadModel, validateLoadModel, type EnduranceEstimate, type LoadModel } from "../src"

// Valores de ejemplo solo para pruebas (no son puntajes reales)
const model = (p: Partial<LoadModel> = {}): LoadModel => ({
  method: "eco",
  zoneCount: 5,
  zoneScores: [1, 2, 4, 8, 16],
  disciplineFactors: { swim: 1.5, bike: 1, run: 1 },
  effectiveFrom: "2026-01-01",
  ...p,
})
const est = (discipline: EnduranceEstimate["discipline"], byZone: Record<number, number>, extra: Partial<EnduranceEstimate> = {}): EnduranceEstimate => ({
  discipline,
  durationSeconds: 0,
  distanceMeters: 0,
  estimated: false,
  byZone: Object.fromEntries(Object.entries(byZone).map(([z, min]) => [z, { seconds: min * 60, meters: 0 }])),
  unzoned: { seconds: 0, meters: 0 },
  restSeconds: 0,
  openSteps: 0,
  ...extra,
})

describe("pickLoadModel", () => {
  const v1 = model({ effectiveFrom: "2026-01-01" })
  const v2 = model({ effectiveFrom: "2026-06-01" })
  it("antes de la primera versión → null (sRPE)", () => assert.equal(pickLoadModel([v2, v1], "2025-12-31"), null))
  it("fecha igual a effectiveFrom incluye esa versión", () => assert.equal(pickLoadModel([v1, v2], "2026-06-01"), v2))
  it("entre versiones usa la anterior", () => assert.equal(pickLoadModel([v2, v1], "2026-03-15"), v1))
  it("sin versiones → null", () => assert.equal(pickLoadModel([], "2026-03-15"), null))
})

describe("eco", () => {
  it("suma minutos × puntaje × factor", () => {
    const r = eco(est("swim", { 2: 10, 4: 5 }), model())!
    assert.equal(r.total, (10 * 2 + 5 * 8) * 1.5)
    assert.equal(r.estimated, false)
    assert.equal(r.byDiscipline?.swim, r.total)
  })
  it("zona fuera de tabla usa el último puntaje y marca estimated", () => {
    const r = eco(est("run", { 7: 2 }), model())!
    assert.equal(r.total, 2 * 16)
    assert.equal(r.estimated, true)
    assert.deepEqual(r.outOfTableZones, [7])
  })
  it("propaga estimated del estimado de entrada", () => {
    assert.equal(eco(est("run", { 1: 1 }, { estimated: true }), model())!.estimated, true)
  })
  it("fuerza sin factor no suma ni falla", () => {
    const r = eco(est("strength" as never, { 3: 30 }), model())!
    assert.equal(r.total, 0)
  })
  it("método srpe, sin modelo o sin tabla → null", () => {
    assert.equal(eco(est("run", { 3: 30 }), model({ method: "srpe" })), null)
    assert.equal(eco(est("run", { 3: 30 }), null), null)
    assert.equal(eco(est("run", { 3: 30 }), model({ zoneScores: [] })), null)
  })
})

describe("validateLoadModel", () => {
  const ok = (m: LoadModel) => assert.deepEqual(validateLoadModel(m), [])
  const bad = (m: LoadModel, path: string) => assert.ok(validateLoadModel(m).some((i) => i.path.startsWith(path)), path)
  it("modelo válido", () => ok(model()))
  it("zoneCount 7, 8 y 10 válidos; 6 y 9 no", () => {
    ok(model({ zoneCount: 7, zoneScores: [1, 2, 3, 4, 5, 6, 7] }))
    ok(model({ zoneCount: 8, zoneScores: [1, 2, 3, 4, 5, 6, 7, 8] }))
    ok(model({ zoneCount: 10, zoneScores: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }))
    bad(model({ zoneCount: 9 as never, zoneScores: [1, 2, 3, 4, 5, 6, 7, 8, 9] }), "zoneCount")
    bad(model({ zoneCount: 6 as never, zoneScores: [1, 2, 3, 4, 5, 6] }), "zoneCount")
  })
  it("longitud distinta de zoneCount", () => bad(model({ zoneScores: [1, 2, 3] }), "zoneScores"))
  it("límites de puntaje: 0 inválido, 50 válido, 50.01 inválido", () => {
    bad(model({ zoneScores: [0, 1, 2, 3, 4] }), "zoneScores.0")
    ok(model({ zoneScores: [1, 2, 3, 4, 50] }))
    bad(model({ zoneScores: [1, 2, 3, 4, 50.01] }), "zoneScores.4")
  })
  it("puntajes decrecientes", () => bad(model({ zoneScores: [1, 3, 2, 4, 5] }), "zoneScores.2"))
  it("factor: 2 válido, 2.01 y 0 inválidos", () => {
    ok(model({ disciplineFactors: { swim: 2, bike: 1, run: 1 } }))
    bad(model({ disciplineFactors: { swim: 2.01, bike: 1, run: 1 } }), "disciplineFactors.swim")
    bad(model({ disciplineFactors: { swim: 1, bike: 0, run: 1 } }), "disciplineFactors.bike")
  })
})
