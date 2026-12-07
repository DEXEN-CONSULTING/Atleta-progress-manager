import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { buildAthleteRange, buildTimelineWeeks, daysBetween, mesoEndDate, type AthleteRangeRow } from "../../src/services/athlete-range"

let n = 0
const row = (o: Partial<AthleteRangeRow>): AthleteRangeRow => ({
  sessionId: `s${++n}`, athleteId: "a1", routineId: "r1", routineName: "Fuerza A", category: "training", kind: "main", discipline: "strength",
  scheduledDate: "2026-12-02", scheduledTime: null, startedAt: new Date("2026-11-20T10:00:00Z"), position: 0,
  sessionStatus: "scheduled", athleteStatus: "scheduled", athleteStartedAt: null, athleteCount: 1, rpe: null, hasComment: false, durationSeconds: null, ...o,
})
const range = { from: "2026-11-30", to: "2026-12-06", today: "2026-12-03" }

describe("buildAthleteRange", () => {
  it("estado por atleta, orden por día/posición/hora y minutos redondeados", () => {
    const out = buildAthleteRange([
      row({ scheduledDate: "2026-12-05" }),
      row({ athleteStatus: "completed", sessionStatus: "completed", rpe: 7, hasComment: true, durationSeconds: 3000, position: 1 }),
      row({ scheduledDate: "2026-12-01" }),
      row({ athleteStatus: "cancelled", sessionStatus: "cancelled", position: 0, scheduledTime: "07:00" }),
    ], range)
    assert.deepEqual(out.map((s) => [s.date, s.status, s.position]), [["2026-12-01", "missed", 0], ["2026-12-02", "skipped", 0], ["2026-12-02", "completed", 1], ["2026-12-05", "pending", 0]])
    const done = out.find((s) => s.status === "completed")!
    assert.deepEqual([done.rpe, done.hasComment, done.durationMinutes], [7, true, 50])
  })
  it("partial: empezada sin terminar (también vencida); no aplica a hechas ni a las sin empezar", () => {
    const out = buildAthleteRange([
      row({ scheduledDate: "2026-12-03", athleteStatus: "active", sessionStatus: "active", athleteStartedAt: new Date("2026-12-03T08:00:00Z") }),
      row({ scheduledDate: "2026-12-01", athleteStatus: "active", sessionStatus: "active", athleteStartedAt: new Date("2026-12-01T08:00:00Z") }),
      row({ scheduledDate: "2026-12-03", athleteStatus: "active", sessionStatus: "active" }),
      row({ scheduledDate: "2026-12-02", athleteStatus: "completed", sessionStatus: "completed", athleteStartedAt: new Date() }),
    ], range)
    assert.deepEqual(out.map((s) => [s.date, s.status, s.partial]), [["2026-12-01", "missed", true], ["2026-12-02", "completed", false], ["2026-12-03", "pending", true], ["2026-12-03", "pending", false]])
  })
  it("omite canceladas por el coach y fuera de rango; una sin fecha pendiente cae en hoy", () => {
    const out = buildAthleteRange([row({ sessionStatus: "cancelled", athleteStatus: "scheduled" }), row({ scheduledDate: "2026-12-20" }), row({ scheduledDate: null })], range)
    assert.deepEqual(out.map((s) => s.date), ["2026-12-03"])
  })
})

describe("buildTimelineWeeks", () => {
  const r = { from: "2026-11-23", to: "2026-12-13", today: "2026-12-03" }
  it("una fila por semana, también las vacías, con agregados", () => {
    const weeks = buildTimelineWeeks([
      row({ athleteStatus: "completed", sessionStatus: "completed", rpe: 6, hasComment: true, durationSeconds: 3600, discipline: "run" }),
      row({ athleteStatus: "completed", sessionStatus: "completed", rpe: 7, durationSeconds: 1800, discipline: "bike" }),
      row({ scheduledDate: "2026-12-01", durationSeconds: 1800, discipline: "run" }),
      row({ scheduledDate: "2026-12-04", durationSeconds: 600, discipline: "run" }),
      row({ scheduledDate: "2026-12-02", athleteStatus: "cancelled", sessionStatus: "cancelled" }),
    ], r)
    assert.deepEqual(weeks.map((w) => w.weekStart), ["2026-11-23", "2026-11-30", "2026-12-07"])
    assert.deepEqual([weeks[0]!.planned, weeks[0]!.compliancePct, weeks[0]!.plannedMinutes], [0, null, null])
    const w = weeks[1]!
    assert.deepEqual([w.planned, w.completed, w.skipped, w.missed, w.pending, w.due], [5, 2, 1, 1, 1, 4])
    assert.deepEqual([w.compliancePct, w.plannedMinutes, w.doneMinutes, w.commentsCount, w.rpeMean], [50, 130, 90, 1, 6.5])
  })
  it("sin duraciones (fuerza o sin endurance) los minutos son null", () => {
    const [w] = buildTimelineWeeks([row({})], { from: "2026-11-30", to: "2026-12-06", today: "2026-12-03" })
    assert.deepEqual([w!.planned, w!.plannedMinutes, w!.doneMinutes], [1, null, null])
  })
})

it("helpers de fechas", () => {
  assert.equal(daysBetween("2026-12-01", "2026-12-07"), 7)
  assert.equal(daysBetween("2026-12-07", "2026-12-01"), -5)
  assert.equal(mesoEndDate("2026-12-07", 4), "2027-01-03")
})
