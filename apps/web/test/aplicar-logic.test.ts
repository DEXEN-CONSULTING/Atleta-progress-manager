import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  addDays, busyUntil, canPreview, conflicts, describeApplyError, expedienteHref, isMonday, mondayOf, nextMonday, overlapWarning,
  previewSummary, previewWeeks, toOptions, toggleId,
} from "../src/app/(app)/teams/[teamId]/coach/aplicar/aplicar-logic"

const s = (date: string, week: number, weekday: number, position = 0) => ({ date, week, weekday, position, routineName: "R" })

describe("aplicar logic", () => {
  it("fechas: lunes y siguiente lunes", () => {
    assert.equal(isMonday("2026-12-07"), true)
    assert.equal(isMonday("2026-12-03"), false)
    assert.equal(mondayOf("2026-12-03"), "2026-11-30")
    assert.equal(nextMonday("2026-12-03"), "2026-12-07")
    assert.equal(nextMonday("2026-12-07"), "2026-12-14")
    assert.equal(addDays("2026-12-28", 7), "2027-01-04")
  })

  it("validación previa", () => {
    assert.equal(canPreview([], "2026-12-07").ok, false)
    assert.equal(canPreview(["a"], "2026-12-08").ok, false)
    assert.equal(canPreview(["a"], "").ok, false)
    assert.equal(canPreview(["a"], "2026-12-07").ok, true)
  })

  it("solape con mesociclo activo", () => {
    assert.equal(busyUntil(null, "2026-11-30"), null)
    assert.equal(busyUntil({ planName: "Base", week: 2, totalWeeks: 4 }, "2026-11-30"), "2026-12-20")
    const [a, b] = toOptions([
      { athleteId: "2", name: "Zoe", mesocycle: null },
      { athleteId: "1", name: "Ana", mesocycle: { planName: "Base", week: 2, totalWeeks: 4 } },
    ], "2026-11-30")
    assert.equal(a!.name, "Ana")
    assert.match(overlapWarning(a!, "2026-12-14")!, /Base/)
    assert.equal(overlapWarning(a!, "2026-12-21"), null)
    assert.equal(overlapWarning(b!, "2026-12-14"), null)
  })

  it("toggle", () => assert.deepEqual(toggleId(toggleId([], "a"), "a"), []))

  it("vista previa: semanas, resumen y conflictos", () => {
    const sessions = [s("2026-12-15", 2, 1), s("2026-12-07", 1, 0), s("2026-12-09", 1, 2)]
    const w = previewWeeks(sessions, "2026-12-07")
    assert.deepEqual(w.map((x) => [x.week, x.from, x.sessions.length]), [[1, "2026-12-07", 2], [2, "2026-12-14", 1]])
    assert.deepEqual(previewSummary({ sessions, skipped: [] }, 3), { sessionsPerAthlete: 3, total: 9, weeks: 2, first: "2026-12-07", last: "2026-12-15" })
    const c = conflicts({ sessions: [], skipped: [{ week: 1, weekday: 0, reason: "past" }], duplicateOf: "x", overlaps: [{ athleteId: "a1", assignmentId: "m", planName: "Base", sessions: 5, from: "2026-12-07", to: "2026-12-20" }] }, { a1: "Ana" })
    assert.equal(c.filter((i) => i.blocking).length, 2)
    assert.equal(c.length, 4)
    assert.match(c.find((i) => /sobrescribe/.test(i.text))!.text, /^Ana ya tiene "Base"/)
    assert.deepEqual(conflicts({ sessions, skipped: [] }, {}), [])
  })

  it("enlaces y errores", () => {
    assert.equal(expedienteHref("t", "a"), "/teams/t/coach/atletas/a")
    assert.match(describeApplyError({ data: { code: "FORBIDDEN" } }), /coaches/)
    assert.equal(describeApplyError(new Error("boom")), "boom")
  })
})
