import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { buildTeamWeek, weekEnd, type TeamWeekRow } from "../../src/services/team-week"
import { decodeSessionCursor, encodeSessionCursor } from "../../src/routers/sessions"

let n = 0
const row = (o: Partial<TeamWeekRow>): TeamWeekRow => ({
  athleteId: "a1", sessionId: `s${++n}`, name: "Sesión", discipline: "strength", date: "2026-11-30", position: 0, athleteStatus: "scheduled", rpe: null, comment: null, estimate: null, ...o,
})
const range = { from: "2026-11-30", to: "2026-12-06", today: "2026-12-02" }

describe("buildTeamWeek", () => {
  it("agrupa las sesiones por atleta, ordena por nombre y deja vacío a quien no tiene", () => {
    const out = buildTeamWeek(
      [{ athleteId: "a2", name: "Zoe", email: "z@x" }, { athleteId: "a1", name: null, email: "ana@x" }, { athleteId: "a3", name: "Bea", email: "b@x" }],
      [row({ athleteId: "a1", athleteStatus: "completed", rpe: 7 }), row({ athleteId: "a2" }), row({ athleteId: "a2", date: "2026-12-01" })],
      range,
    )
    assert.deepEqual(out.map((a) => a.athleteId), ["a1", "a3", "a2"])
    assert.equal(out[0]!.name, "ana@x")
    assert.equal(out[0]!.sessions.length, 1)
    assert.equal(out[0]!.sessions[0]!.rpe, 7)
    assert.equal(out[0]!.sessionsCompleted, 1)
    assert.deepEqual(out[1]!.sessions, [])
    assert.equal(out[2]!.sessions.length, 2)
  })

  it("omite las canceladas por el coach", () => {
    const [a] = buildTeamWeek([{ athleteId: "a1", name: "Ana", email: "a@x" }], [row({ cancelledByCoach: true }), row({})], range)
    assert.equal(a!.sessions.length, 1)
    assert.equal(a!.sessionsPlanned, 1)
  })

  it("weekEnd suma 6 días", () => assert.equal(weekEnd("2026-11-30"), "2026-12-06"))
})

describe("cursor de sessions.page", () => {
  const id = "8f14e45f-ceea-467f-a0e6-0d2f3b1c1a11"
  it("ida y vuelta", () => assert.deepEqual(decodeSessionCursor(encodeSessionCursor("2026-12-05", id)), { date: "2026-12-05", id }))
  it("rechaza cursores inválidos", () => {
    assert.throws(() => decodeSessionCursor("basura"))
    assert.throws(() => decodeSessionCursor(Buffer.from("2026-12-05|x'; drop").toString("base64url")))
  })
})
