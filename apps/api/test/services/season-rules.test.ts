import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { conflictingA, cutOverwrittenMesocycles, phaseInputSchema, seasonDatesError, sortPhases, testBaseSchema, testResultError, validatePhases, zoneProposalError } from "../../src/services/season-rules"

const season = { startDate: "2027-01-01", endDate: "2027-12-31" }
const ph = (kind: "base" | "build" | "specific", startDate: string, endDate: string) => ({ kind, startDate, endDate })

describe("seasonDatesError", () => {
  it("fin antes de inicio y más de 380 días", () => {
    assert.ok(seasonDatesError("2027-05-02", "2027-05-01"))
    assert.ok(seasonDatesError("2027-01-01", "2028-01-27"))
    assert.equal(seasonDatesError("2027-01-01", "2028-01-16"), null)
  })
})

describe("validatePhases", () => {
  it("fases contiguas sin hueco ni traslape son válidas", () => {
    assert.deepEqual(validatePhases([ph("base", "2027-01-01", "2027-03-31"), ph("build", "2027-04-01", "2027-06-30")], season), [])
  })
  it("traslape (incluso de un solo día) y orden de entrada irrelevante", () => {
    const errs = validatePhases([ph("build", "2027-03-31", "2027-06-30"), ph("base", "2027-01-01", "2027-03-31")], season)
    assert.equal(errs.length, 1)
    assert.match(errs[0]!, /se traslapan/)
  })
  it("fuera del rango de la temporada y fin antes de inicio", () => {
    assert.equal(validatePhases([ph("base", "2026-12-31", "2027-02-01")], season).length, 1)
    assert.equal(validatePhases([ph("base", "2027-02-01", "2028-01-01")], season).length, 1)
    assert.match(validatePhases([ph("base", "2027-03-01", "2027-02-01")], season)[0]!, /antes de empezar/)
  })
  it("sortPhases ordena por fecha", () => {
    assert.deepEqual(sortPhases([ph("build", "2027-04-01", "2027-05-01"), ph("base", "2027-01-01", "2027-02-01")]).map((p) => p.kind), ["base", "build"])
  })
  it("zod rechaza fechas inexistentes y campos extra", () => {
    assert.equal(phaseInputSchema.safeParse({ kind: "base", startDate: "2027-02-30", endDate: "2027-03-01" }).success, false)
    assert.equal(phaseInputSchema.safeParse({ kind: "base", startDate: "2027-02-01", endDate: "2027-03-01", x: 1 }).success, false)
  })
})

describe("conflictingA", () => {
  const ex = [{ eventId: "e1", priority: "A" as const }, { eventId: "e2", priority: "B" as const }]
  it("otra A choca; la misma A (cambiar su evento a A de nuevo) no; B y C nunca", () => {
    assert.equal(conflictingA(ex, "e3", "A"), "e1")
    assert.equal(conflictingA(ex, "e2", "A"), "e1")
    assert.equal(conflictingA(ex, "e1", "A"), null)
    assert.equal(conflictingA(ex, "e3", "B"), null)
    assert.equal(conflictingA([], "e3", "A"), null)
  })
})

describe("tests", () => {
  it("fuerza prohibida en la disciplina", () => {
    assert.equal(testBaseSchema.safeParse({ discipline: "strength", kind: "other", testDate: "2027-03-01" }).success, false)
    assert.equal(testBaseSchema.safeParse({ discipline: "bike", kind: "ftp", testDate: "2027-03-01" }).success, true)
  })
  it("el resultado trae el dato del tipo", () => {
    assert.ok(testResultError("ftp", { hrMax: 190 }))
    assert.equal(testResultError("ftp", { ftp: 250 }), null)
    assert.equal(testResultError("css", { cssSecondsPer100m: 95 }), null)
    assert.ok(testResultError("other", {}))
    assert.equal(testResultError("other", { hrMax: 190 }), null)
  })
})

describe("zoneProposalError (T4.3)", () => {
  const ok = { status: "done" as const, kind: "ftp" as const, discipline: "bike", result: { ftp: 260 } }
  it("acepta un test hecho con su dato", () => assert.equal(zoneProposalError(ok), null))
  it("rechaza planeado, sin resultado, otro, fuerza y disciplina incompatible", () => {
    assert.ok(zoneProposalError({ ...ok, status: "planned" }))
    assert.ok(zoneProposalError({ ...ok, result: null }))
    assert.ok(zoneProposalError({ ...ok, kind: "other" }))
    assert.ok(zoneProposalError({ ...ok, discipline: "strength" }))
    assert.ok(zoneProposalError({ ...ok, discipline: "run" }))
    assert.ok(zoneProposalError({ ...ok, result: { hrMax: 190 } }))
  })
  it("hr_max sirve para cualquier disciplina", () => {
    assert.equal(zoneProposalError({ status: "done", kind: "hr_max", discipline: "swim", result: { hrMax: 190 } }), null)
  })
})

describe("cutOverwrittenMesocycles", () => {
  const m = (id: string, startDate: string, endDate: string) => ({ id, startDate, endDate })
  it("sin empalme no cambia nada", () => {
    const l = [m("a", "2026-12-07", "2027-01-03"), m("b", "2027-01-04", "2027-01-31")]
    assert.deepEqual(cutOverwrittenMesocycles(l), l)
  })
  it("el que empieza después manda y corta al anterior", () => {
    const r = cutOverwrittenMesocycles([m("b", "2026-12-21", "2027-01-17"), m("a", "2026-12-07", "2027-01-03")])
    assert.deepEqual(r.map((x) => [x.id, x.startDate, x.endDate]), [["a", "2026-12-07", "2026-12-20"], ["b", "2026-12-21", "2027-01-17"]])
  })
  it("con el mismo inicio el anterior desaparece", () => {
    const r = cutOverwrittenMesocycles([m("a", "2026-12-07", "2027-01-03"), m("b", "2026-12-07", "2026-12-20")])
    assert.deepEqual(r.map((x) => x.id), ["b"])
  })
})
