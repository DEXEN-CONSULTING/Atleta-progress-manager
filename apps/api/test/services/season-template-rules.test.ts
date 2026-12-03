import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { addDays, buildAppliedSeason, phasesToWeeks, resolveStartDate, seasonToStructure, seasonWeeks, templateAnchorSchema, templateStructureSchema, type TemplateStructure } from "../../src/services/season-template-rules"

const PLAN = "11111111-1111-4111-8111-111111111111"
const structure: TemplateStructure = {
  phases: [
    { kind: "base", startWeek: 0, weeks: 4 },
    { kind: "build", startWeek: 4, weeks: 4 },
    { kind: "specific", startWeek: 8, weeks: 2 },
  ],
  blocks: [{ planId: PLAN, startWeek: 0, phase: "base" }, { planId: PLAN, startWeek: 4 }],
  events: [{ label: "Sprint", weekOffset: 5, priority: "B" }, { label: "70.3", weekOffset: 9, priority: "A" }],
}

describe("fechas y semanas", () => {
  it("addDays y seasonWeeks", () => {
    assert.equal(addDays("2027-01-30", 3), "2027-02-02")
    assert.equal(addDays("2027-03-01", -1), "2027-02-28")
    assert.equal(seasonWeeks("2027-01-04", "2027-01-10"), 1)
    assert.equal(seasonWeeks("2027-01-04", "2027-01-11"), 2)
    assert.equal(seasonWeeks("2027-01-01", "2028-01-16"), 54)
  })
})

describe("seasonToStructure", () => {
  const snap = {
    season: { startDate: "2027-01-04", endDate: "2027-03-14" }, // 10 semanas
    phases: [
      { kind: "build" as const, startDate: "2027-02-01", endDate: "2027-03-14" },
      { kind: "base" as const, startDate: "2027-01-04", endDate: "2027-01-31" },
    ],
    events: [
      { name: "Final", eventDate: "2027-03-14", priority: "A" as const },
      { name: "Previa", eventDate: "2027-02-14", priority: "A" as const },
    ],
    blocks: [
      { planId: PLAN, startDate: "2027-02-01", phase: "build" as const },
      { planId: PLAN, startDate: "2026-12-01", phase: null }, // antes de la temporada: se omite
    ],
  }
  it("fases a semanas, eventos a offset, una sola A, bloques dentro", () => {
    const { weeksCount, structure: s } = seasonToStructure(snap)
    assert.equal(weeksCount, 10)
    assert.deepEqual(s.phases, [{ kind: "base", startWeek: 0, weeks: 4 }, { kind: "build", startWeek: 4, weeks: 6 }])
    assert.deepEqual(s.events, [{ label: "Previa", weekOffset: 5, priority: "A" }, { label: "Final", weekOffset: 9, priority: "B" }])
    assert.deepEqual(s.blocks, [{ planId: PLAN, startWeek: 4, phase: "build" }])
    assert.ok(templateStructureSchema.safeParse(s).success)
  })
  it("fases que comparten semana no se traslapan", () => {
    const out = phasesToWeeks("2027-01-04", [
      { kind: "base", startDate: "2027-01-04", endDate: "2027-01-20" },
      { kind: "build", startDate: "2027-01-21", endDate: "2027-02-28" },
    ], 8)
    assert.deepEqual(out, [{ kind: "base", startWeek: 0, weeks: 3 }, { kind: "build", startWeek: 3, weeks: 5 }])
    const s = { ...structure, phases: out }
    assert.deepEqual(buildAppliedSeason(s, 8, { startDate: "2027-01-04" }).errors, [])
  })
})

describe("buildAppliedSeason", () => {
  it("por fecha de inicio: fases, bloques y eventos", () => {
    const r = buildAppliedSeason(structure, 10, { startDate: "2027-01-04" })
    assert.ok(r.value)
    assert.equal(r.value.startDate, "2027-01-04")
    assert.equal(r.value.endDate, "2027-03-14")
    assert.deepEqual(r.value.phases[1], { kind: "build", startDate: "2027-02-01", endDate: "2027-02-28" })
    assert.deepEqual(r.value.blocks.map((b) => [b.startDate, b.phase]), [["2027-01-04", "base"], ["2027-02-01", "build"]])
    assert.deepEqual(r.value.events[1], { label: "70.3", eventDate: "2027-03-08", priority: "A" })
  })
  it("anclado a la A: el inicio sale hacia atrás y la A cae en su fecha", () => {
    const r = buildAppliedSeason(structure, 10, { competitionADate: "2027-06-13" })
    assert.ok(r.value)
    assert.equal(r.value.startDate, "2027-04-11")
    assert.equal(r.value.events.find((e) => e.priority === "A")!.eventDate, "2027-06-13")
    assert.deepEqual(resolveStartDate(structure, { competitionADate: "2027-06-13" }), { startDate: "2027-04-11" })
  })
  it("sin A no se puede anclar", () => {
    const noA = { ...structure, events: [{ label: "x", weekOffset: 1, priority: "B" as const }] }
    const r = buildAppliedSeason(noA, 10, { competitionADate: "2027-06-13" })
    assert.equal(r.value, null)
    assert.match(r.errors[0]!, /competencia A/)
  })
  it("rechaza fases traslapadas, fuera de la temporada, > 380 días y dos A", () => {
    const overlap = { ...structure, phases: [{ kind: "base" as const, startWeek: 0, weeks: 5 }, { kind: "build" as const, startWeek: 4, weeks: 2 }] }
    assert.match(buildAppliedSeason(overlap, 10, { startDate: "2027-01-04" }).errors.join(), /traslapan/)
    const outside = { ...structure, phases: [{ kind: "base" as const, startWeek: 8, weeks: 5 }] }
    assert.match(buildAppliedSeason(outside, 10, { startDate: "2027-01-04" }).errors.join(), /fuera de la temporada/)
    assert.match(buildAppliedSeason({ ...structure, phases: [] }, 55, { startDate: "2027-01-04" }).errors.join(), /380/)
    const twoA = { ...structure, events: [{ label: "a", weekOffset: 1, priority: "A" as const }, { label: "b", weekOffset: 2, priority: "A" as const }] }
    assert.match(buildAppliedSeason(twoA, 10, { startDate: "2027-01-04" }).errors.join(), /más de una/)
  })
})

describe("esquemas", () => {
  it("anchor acepta una sola forma", () => {
    assert.ok(templateAnchorSchema.safeParse({ startDate: "2027-01-04" }).success)
    assert.ok(templateAnchorSchema.safeParse({ competitionADate: "2027-06-13" }).success)
    assert.ok(!templateAnchorSchema.safeParse({ startDate: "2027-01-04", competitionADate: "2027-06-13" }).success)
    assert.ok(!templateAnchorSchema.safeParse({}).success)
  })
  it("estructura valida rangos", () => {
    assert.ok(!templateStructureSchema.safeParse({ phases: [{ kind: "base", startWeek: 54, weeks: 1 }], blocks: [], events: [] }).success)
    assert.ok(!templateStructureSchema.safeParse({ phases: [], blocks: [{ planId: "x", startWeek: 0 }], events: [] }).success)
  })
})
