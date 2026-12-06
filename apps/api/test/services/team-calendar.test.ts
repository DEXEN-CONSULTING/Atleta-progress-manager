import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { buildTeamRange, rangeDays, MAX_TEAM_RANGE_DAYS, type TeamRangeRow } from "../../src/services/team-calendar"

let n = 0
const row = (o: Partial<TeamRangeRow>): TeamRangeRow => ({
  sessionId: `s${++n}`, athleteId: "a1", routineId: "r1", routineName: "Fuerza A", category: "training", kind: "main", discipline: "strength",
  scheduledDate: "2026-12-02", scheduledTime: null, startedAt: new Date("2026-11-20T10:00:00Z"), position: 0,
  sessionStatus: "scheduled", athleteStatus: "scheduled", athleteCount: 1, rpe: null, ...o,
})
const range = { from: "2026-11-30", to: "2026-12-06", today: "2026-12-03" }

describe("buildTeamRange", () => {
  it("calcula estado por atleta: hecha, vencida, pendiente y saltada", () => {
    const out = buildTeamRange([
      row({ athleteStatus: "completed", sessionStatus: "completed" }),
      row({ scheduledDate: "2026-12-01" }),
      row({ scheduledDate: "2026-12-05" }),
      row({ scheduledDate: "2026-12-04", athleteStatus: "cancelled", sessionStatus: "cancelled" }),
    ], range)
    assert.deepEqual(out.map((s) => [s.date, s.status]), [["2026-12-01", "missed"], ["2026-12-02", "completed"], ["2026-12-04", "skipped"], ["2026-12-05", "pending"]])
  })

  it("omite las canceladas por el coach y las fuera del rango", () => {
    const out = buildTeamRange([
      row({ sessionStatus: "cancelled", athleteStatus: "scheduled" }),
      row({ scheduledDate: "2026-12-20" }),
      row({}),
    ], range)
    assert.equal(out.length, 1)
  })

  it("una sin fecha y pendiente cae en hoy; terminada, en su día de creación", () => {
    const out = buildTeamRange([
      row({ scheduledDate: null }),
      row({ scheduledDate: null, athleteStatus: "completed", sessionStatus: "completed", startedAt: new Date("2026-12-01T08:00:00Z") }),
    ], range)
    assert.deepEqual(out.map((s) => s.date), ["2026-12-01", "2026-12-03"])
  })

  it("ordena por fecha, orden del día y hora", () => {
    const out = buildTeamRange([
      row({ sessionId: "c", position: 1 }), row({ sessionId: "b", position: 0, scheduledTime: "18:00" }), row({ sessionId: "a", position: 0, scheduledTime: "07:00" }),
    ], range)
    assert.deepEqual(out.map((s) => s.id), ["a", "b", "c"])
  })

  it("rangeDays cuenta inclusivo", () => {
    assert.equal(rangeDays("2026-12-01", "2026-12-01"), 1)
    assert.equal(rangeDays("2026-12-01", "2027-01-11"), MAX_TEAM_RANGE_DAYS)
    assert.ok(rangeDays("2026-12-02", "2026-12-01") < 1)
  })
})
