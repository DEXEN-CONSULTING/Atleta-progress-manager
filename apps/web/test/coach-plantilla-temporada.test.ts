import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  athleteChoices, buildAnchor, canApply, canSaveTemplate, describeTemplateError, hasAnchorEvent, previewApply, resultSummary, sortTemplates, structureSummary,
  suggestedTemplateName, type TemplateRow,
} from "../src/app/(app)/teams/[teamId]/coach/temporada/plantilla-logic"

const tpl = (over: Partial<TemplateRow> = {}): TemplateRow => ({
  id: "t1", name: "Medio maratón", description: null, weeksCount: 10, visibility: "personal", level: null,
  structure: {
    phases: [{ kind: "base", startWeek: 0, weeks: 4 }, { kind: "build", startWeek: 4, weeks: 6 }],
    blocks: [{ planId: "p1", startWeek: 0 }],
    events: [{ label: "Final", weekOffset: 9, priority: "A" }, { label: "Previa", weekOffset: 5, priority: "B" }],
  },
  ...over,
})

describe("plantilla de temporada · guardar", () => {
  it("nombre obligatorio y acotado", () => {
    assert.equal(canSaveTemplate("   ").ok, false)
    assert.equal(canSaveTemplate("x".repeat(121)).ok, false)
    assert.equal(canSaveTemplate(" Base ").ok, true)
    assert.equal(suggestedTemplateName("  Temporada 2027 "), "Temporada 2027")
  })
  it("resumen de estructura con plurales", () => {
    assert.equal(structureSummary(tpl()), "10 semanas · 2 fases · 2 competencias · 1 bloque de plan")
    assert.equal(structureSummary(tpl({ weeksCount: 1, structure: { phases: [], blocks: [], events: [] } })), "1 semana · 0 fases · 0 competencias · 0 bloques de plan")
  })
})

describe("plantilla de temporada · aplicar", () => {
  it("ancla por inicio o por la A", () => {
    assert.deepEqual(buildAnchor("start", "2027-01-04", "2027-06-13"), { startDate: "2027-01-04" })
    assert.deepEqual(buildAnchor("competition", "2027-01-04", "2027-06-13"), { competitionADate: "2027-06-13" })
    assert.equal(buildAnchor("competition", "2027-01-04", ""), null)
  })
  it("por inicio: fechas, fin y fecha de la A", () => {
    const p = previewApply(tpl(), { startDate: "2027-01-04" })!
    assert.equal(p.endDate, "2027-03-14")
    assert.equal(p.aDate, "2027-03-08")
    assert.deepEqual(p.errors, [])
  })
  it("por la A: el inicio sale hacia atrás y la A cae en su fecha", () => {
    const p = previewApply(tpl(), { competitionADate: "2027-06-13" })!
    assert.equal(p.startDate, "2027-04-11")
    assert.equal(p.aDate, "2027-06-13")
  })
  it("sin A no ancla; más de 380 días y fases malas se rechazan", () => {
    const noA = tpl({ structure: { phases: [], blocks: [], events: [] } })
    assert.equal(hasAnchorEvent(noA), false)
    assert.match(canApply({ template: noA, athleteIds: ["a"], mode: "competition", startDate: "", competitionADate: "2027-06-13" }).reason!, /competencia A/)
    assert.match(previewApply(tpl({ weeksCount: 55 }), { startDate: "2027-01-04" })!.errors.join(), /380/)
    const bad = tpl({ structure: { ...tpl().structure, phases: [{ kind: "base", startWeek: 0, weeks: 6 }, { kind: "build", startWeek: 5, weeks: 2 }] } })
    assert.match(previewApply(bad, { startDate: "2027-01-04" })!.errors.join(), /traslapan/)
    const out = tpl({ structure: { ...tpl().structure, phases: [{ kind: "base", startWeek: 8, weeks: 5 }] } })
    assert.match(previewApply(out, { startDate: "2027-01-04" })!.errors.join(), /fuera/)
  })
  it("canApply exige plantilla, atletas y fecha", () => {
    const base = { template: tpl(), athleteIds: ["a"], mode: "start" as const, startDate: "2027-01-04", competitionADate: "" }
    assert.equal(canApply({ ...base, template: null }).ok, false)
    assert.equal(canApply({ ...base, athleteIds: [] }).ok, false)
    assert.equal(canApply({ ...base, startDate: "" }).ok, false)
    assert.equal(canApply({ ...base, athleteIds: Array.from({ length: 31 }, (_, i) => `a${i}`) }).ok, false)
    const ok = canApply(base)
    assert.equal(ok.ok, true)
    assert.equal(ok.preview!.startDate, "2027-01-04")
  })
  it("resultado por atleta", () => {
    const r = [
      { athleteId: "a", status: "created" as const, seasonId: "s", assignmentIds: [] },
      { athleteId: "b", status: "error" as const, message: "x" },
    ]
    assert.deepEqual(resultSummary(r), { created: 1, failed: 1, text: "Se creó para 1 atleta; 1 falló." })
    assert.match(resultSummary([r[1]!]).text, /No se creó ninguna/)
    assert.match(resultSummary([r[0]!]).text, /1 atleta/)
  })
  it("errores, orden y atletas", () => {
    assert.match(describeTemplateError({ data: { code: "NOT_FOUND" } }), /ya no existe/)
    assert.equal(describeTemplateError(Object.assign(new Error("Falta la A"), { data: { code: "BAD_REQUEST" } })), "Falta la A")
    assert.deepEqual(sortTemplates([{ name: "B", visibility: "personal" }, { name: "Z", visibility: "team" }, { name: "A", visibility: "personal" }]).map((t) => t.name), ["Z", "A", "B"])
    assert.deepEqual(
      athleteChoices([
        { userId: "1", userName: "Zoe", role: "athlete", selfAthlete: false },
        { userId: "2", userName: "Coach", role: "coach", selfAthlete: false },
        { userId: "3", userName: "Ana", role: "coach", selfAthlete: true },
      ]).map((a) => a.name),
      ["Ana", "Zoe"],
    )
  })
})
