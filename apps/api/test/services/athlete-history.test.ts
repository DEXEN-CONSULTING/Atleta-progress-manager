import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { LoadModel } from "@atleta/endurance"
import { buildAthleteHistory, historyGranularity, historyPeriods } from "../../src/services/athlete-history"
import type { WeekSessionInput } from "../../src/services/athlete-week"

const est = (discipline: "run" | "bike", zone: number, seconds: number, estimated = false) => ({
  discipline, durationSeconds: seconds, distanceMeters: 1000, estimated, byZone: { [zone]: { seconds, meters: 1000 } },
  unzoned: { seconds: 0, meters: 0 }, restSeconds: 0, openSteps: 0,
})
let n = 0
const row = (o: Partial<WeekSessionInput>): WeekSessionInput => ({
  sessionId: `s${++n}`, name: "Sesión", discipline: "run", date: "2026-11-24", position: 0, athleteStatus: "scheduled", rpe: null, comment: null,
  estimate: est("run", 2, 1800), ...o,
})
const m1: LoadModel = { method: "eco", zoneCount: 5, zoneScores: [1, 2, 4, 8, 16], disciplineFactors: { swim: 1, bike: 1, run: 2 }, effectiveFrom: "2026-01-01" }
const m2: LoadModel = { ...m1, zoneScores: [1, 3, 6, 12, 24], effectiveFrom: "2026-11-30" }
const base = { from: "2026-11-16", to: "2026-12-06", today: "2026-12-03" }

describe("periodos", () => {
  it("semanas L–D, recortando los extremos; mes si pasa de 26 semanas", () => {
    assert.equal(historyGranularity("2026-06-08", "2026-12-06"), "week")
    assert.equal(historyGranularity("2026-01-01", "2026-12-06"), "month")
    assert.deepEqual(historyPeriods("2026-11-18", "2026-12-02", "week"), [
      { from: "2026-11-18", to: "2026-11-22" }, { from: "2026-11-23", to: "2026-11-29" }, { from: "2026-11-30", to: "2026-12-02" },
    ])
    assert.deepEqual(historyPeriods("2026-01-15", "2026-03-10", "month"), [
      { from: "2026-01-15", to: "2026-01-31" }, { from: "2026-02-01", to: "2026-02-28" }, { from: "2026-03-01", to: "2026-03-10" },
    ])
  })
})

describe("buildAthleteHistory", () => {
  it("incluye semanas vacías y marca la actual", () => {
    const h = buildAthleteHistory([row({ athleteStatus: "completed", rpe: 6 })], { ...base, versions: [m1] })
    assert.equal(h.granularity, "week")
    assert.equal(h.periods.length, 3)
    assert.deepEqual(h.periods.map((p) => p.current), [false, false, true])
    assert.equal(h.periods[0]!.sessions.planned, 0)
    assert.equal(h.periods[0]!.load.method, "eco")
    assert.equal(h.periods[0]!.load.completed, 0)
    assert.equal(h.periods[1]!.sessions.completed, 1)
  })

  it("ECO con el modelo vigente en la fecha de cada sesión", () => {
    const h = buildAthleteHistory([
      row({ date: "2026-11-24", athleteStatus: "completed", rpe: 5 }), // 30 min Z2 × 2 × 2 = 120
      row({ date: "2026-12-01", athleteStatus: "completed", rpe: 5 }), // v2: 30 × 3 × 2 = 180
      row({ date: "2026-12-05" }), // programado v2: 180
    ], { ...base, versions: [m1, m2] })
    assert.deepEqual([h.periods[1]!.load.planned, h.periods[1]!.load.completed], [120, 120])
    assert.deepEqual([h.periods[2]!.load.planned, h.periods[2]!.load.completed], [360, 180])
    assert.equal(h.periods[2]!.sessionList[0]!.load?.completed, 180)
    assert.equal(h.periods[2]!.sessionList[1]!.load?.completed, 0)
  })

  it("sin modelo cae a sRPE y marca estimated; fuerza no aporta carga", () => {
    const h = buildAthleteHistory([
      row({ athleteStatus: "completed", rpe: 6, estimate: est("run", 2, 1800, true) }), // 6 × 30 = 180
      row({ discipline: "strength", athleteStatus: "completed", rpe: 8, estimate: null }),
    ], { ...base, versions: [] })
    const p = h.periods[1]!
    assert.deepEqual(p.load, { method: "srpe", planned: null, completed: 180, estimated: true })
    assert.equal(p.sessionList.find((s) => s.discipline === "strength")!.load, null)
    assert.equal(p.sessionList.find((s) => s.discipline === "run")!.load?.completed, 180)
  })

  it("zona fuera de la tabla marca estimated; modelo srpe explícito usa sRPE", () => {
    const h = buildAthleteHistory([row({ athleteStatus: "completed", rpe: 4, estimate: est("run", 7, 600) })], { ...base, versions: [m1] })
    assert.equal(h.periods[1]!.load.method, "eco")
    assert.equal(h.periods[1]!.load.estimated, true)
    assert.equal(h.periods[1]!.load.completed, 320) // 10 min × 16 (última) × 2
    const s = buildAthleteHistory([row({ athleteStatus: "completed", rpe: 4 })], { ...base, versions: [{ ...m1, method: "srpe" }] })
    assert.equal(s.periods[1]!.load.method, "srpe")
  })

  it("cumplimiento, minutos, disciplinas y las canceladas por el coach solo se listan", () => {
    const h = buildAthleteHistory([
      row({ athleteStatus: "completed", rpe: 6 }),
      row({ athleteStatus: "cancelled" }),
      row({ discipline: "bike", estimate: est("bike", 1, 3600), cancelledByCoach: true }),
    ], { ...base, versions: [m1] })
    const p = h.periods[1]!
    assert.equal(p.compliancePct, 50)
    assert.deepEqual(p.minutes, { planned: 60, completed: 30 })
    assert.deepEqual(p.disciplines.map((d) => d.discipline), ["run"])
    assert.equal(p.sessionList.length, 3)
    assert.equal(p.sessionList.find((s) => s.status === "cancelled")!.load, null)
    assert.equal(p.rpe.mean, 6)
  })

  it("periodo mixto (ECO y sin modelo en la misma semana) usa sRPE", () => {
    const m3: LoadModel = { ...m1, effectiveFrom: "2026-11-26" }
    const h = buildAthleteHistory([
      row({ date: "2026-11-24", athleteStatus: "completed", rpe: 5 }),
      row({ date: "2026-11-27", athleteStatus: "completed", rpe: 5 }),
    ], { ...base, versions: [m3] })
    assert.equal(h.periods[1]!.load.method, "srpe")
  })
})
