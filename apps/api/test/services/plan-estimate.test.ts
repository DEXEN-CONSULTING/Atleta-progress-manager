import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import type { AthleteZones } from "@atleta/endurance"
import { estimatePlanLoad, type PlanEstimateWorkout } from "../../src/services/plan-estimate"

const run: EnduranceContent = {
  v: 2, format: "endurance", discipline: "run",
  steps: [{ type: "step", id: "a", phase: "main", measure: { kind: "distance", meters: 1000 }, target: { zone: 3 } }],
} as EnduranceContent

const zonesA: AthleteZones = [{ zone: 3, paceMin: 300, paceMax: 300 }]
const zonesB: AthleteZones = [{ zone: 3, paceMin: 240, paceMax: 240 }]
const w = (week: number, weekday: number, discipline: "run" | "strength" = "run"): PlanEstimateWorkout => ({
  week, weekday, routine: { discipline, endurance: discipline === "run" ? run : null },
})

describe("estimatePlanLoad", () => {
  it("cuenta por semana y disciplina; fuerza solo sesiones", () => {
    const e = estimatePlanLoad({ weeks: 2, startDate: "2026-12-02", workouts: [w(1, 1), w(1, 3, "strength"), w(2, 2)], zonesFor: () => zonesA })
    assert.equal(e.weeks[0]!.from, "2026-11-30")
    assert.equal(e.weeks[0]!.to, "2026-12-06")
    assert.equal(e.weeks[0]!.sessions, 2)
    const run1 = e.weeks[0]!.disciplines.find((d) => d.discipline === "run")!
    assert.equal(run1.minutes, 5)
    assert.equal(run1.meters, 1000)
    assert.equal(run1.estimated, false)
    assert.deepEqual(run1.byZone, [{ zone: 3, minutes: 5, meters: 1000 }])
    assert.deepEqual(e.weeks[0]!.disciplines.find((d) => d.discipline === "strength"), { discipline: "strength", sessions: 1 })
    assert.equal(e.totals.sessions, 3)
    assert.equal(e.totals.disciplines.find((d) => d.discipline === "run")!.minutes, 10)
  })

  it("sin zonas usa ritmos por defecto y marca estimated", () => {
    const e = estimatePlanLoad({ weeks: 1, startDate: "2026-12-02", workouts: [w(1, 1)], zonesFor: () => null })
    assert.equal(e.estimated, true)
    assert.equal(e.weeks[0]!.disciplines[0]!.minutes, 6)
  })

  it("las zonas cambian a mitad del plan según la fecha de cada sesión", () => {
    const e = estimatePlanLoad({
      weeks: 2, startDate: "2026-12-02", workouts: [w(1, 1), w(2, 1)],
      zonesFor: (_d, date) => (date < "2026-12-07" ? zonesA : zonesB),
    })
    assert.equal(e.weeks[0]!.disciplines[0]!.minutes, 5)
    assert.equal(e.weeks[1]!.disciplines[0]!.minutes, 4)
  })

  it("huecos sin rutina se reportan", () => {
    const e = estimatePlanLoad({ weeks: 1, startDate: "2026-12-02", workouts: [{ week: 1, weekday: 1, routine: null }], zonesFor: () => null })
    assert.equal(e.withoutRoutine, 1)
    assert.equal(e.totals.sessions, 0)
  })

  it("reparte los minutos de resistencia por día (lun = índice 0); fuerza cuenta 0", () => {
    const e = estimatePlanLoad({ weeks: 1, startDate: "2026-12-02", workouts: [w(1, 1), w(1, 1), w(1, 7), w(1, 3, "strength")], zonesFor: () => zonesA })
    assert.equal(e.weeks[0]!.days.length, 7)
    assert.equal(e.weeks[0]!.days[0]! > 0, true)
    assert.equal(e.weeks[0]!.days[2], 0)
    assert.equal(e.weeks[0]!.days[6]! > 0, true)
    const sum = e.weeks[0]!.days.reduce((s, m) => s + m, 0)
    assert.ok(Math.abs(sum - e.weeks[0]!.disciplines[0]!.minutes!) < 0.5)
  })
})
