import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  deltaOf, disciplineRows, formatDelta, formatPct, formatWeekRange, groupSessionsByDay, sessionState, shiftWeek, zoneStack,
  type ListedSession,
} from "../src/lib/athlete-week-view"

const mk = (over: Partial<ListedSession>): ListedSession => ({
  id: "s1", status: "scheduled", startedAt: "2026-12-01T10:00:00Z", scheduledDate: "2026-12-02", position: 0,
  routineName: "Rodaje", discipline: "run", estimate: null, athletes: [{ userId: "a", status: "scheduled", rpe: null }], ...over,
})

describe("athlete-week-view", () => {
  it("navega semanas lunes–domingo", () => {
    assert.deepEqual(shiftWeek("2026-12-03", 0), { from: "2026-11-30", to: "2026-12-06" })
    assert.deepEqual(shiftWeek("2026-12-03", -1), { from: "2026-11-23", to: "2026-11-29" })
    assert.deepEqual(shiftWeek("2026-12-03", 2), { from: "2026-12-14", to: "2026-12-20" })
  })

  it("formatea el rango de la semana", () => {
    assert.equal(formatWeekRange("2026-12-07", "2026-12-13"), "7–13 dic 2026")
    assert.equal(formatWeekRange("2026-11-30", "2026-12-06"), "30 nov – 6 dic 2026")
    assert.equal(formatWeekRange("2026-12-28", "2027-01-03"), "28 dic 2026 – 3 ene 2027")
  })

  it("delta solo con ambos valores", () => {
    assert.equal(deltaOf(80, 70), 10)
    assert.equal(deltaOf(6.5, 7), -0.5)
    assert.equal(deltaOf(80, null), null)
    assert.equal(deltaOf(null, 1), null)
    assert.equal(formatDelta(3.2, " pp"), "+3,2 pp")
    assert.equal(formatDelta(-1), "−1")
    assert.equal(formatDelta(0), "0")
    assert.equal(formatDelta(null), "")
    assert.equal(formatPct(87.5), "87,5 %")
    assert.equal(formatPct(null), "—")
  })

  it("estado de la sesión por forma", () => {
    assert.equal(sessionState(mk({ athletes: [{ userId: "a", status: "completed", rpe: 6 }] }), "a", "2026-12-02", "2026-12-03"), "done")
    assert.equal(sessionState(mk({ status: "cancelled", athletes: [] }), "a", "2026-12-02", "2026-12-03"), "skipped")
    assert.equal(sessionState(mk({}), "a", "2026-12-02", "2026-12-03"), "missed")
    assert.equal(sessionState(mk({}), "a", "2026-12-03", "2026-12-03"), "pending")
    assert.equal(sessionState(mk({}), "a", "2026-12-05", "2026-12-03"), "pending")
  })

  it("agrupa por día, ordena por posición y usa startedAt sin fecha programada", () => {
    const days = groupSessionsByDay(
      [
        mk({ id: "b", position: 1, scheduledDate: "2026-12-02", routineName: "B" }),
        mk({ id: "a", position: 0, scheduledDate: "2026-12-02", routineName: "A", discipline: "swim", athletes: [{ userId: "a", status: "completed", rpe: 7 }] }),
        mk({ id: "c", scheduledDate: null, startedAt: "2026-12-04T09:00:00Z" }),
        mk({ id: "x", scheduledDate: "2026-12-20" }),
      ],
      "2026-11-30", "a", "2026-12-03",
    )
    assert.equal(days.length, 7)
    assert.deepEqual(days[2]!.sessions.map((s) => s.id), ["a", "b"])
    assert.equal(days[2]!.sessions[0]!.rpe, 7)
    assert.equal(days[2]!.sessions[0]!.discipline, "swim")
    assert.equal(days[4]!.sessions[0]!.id, "c")
    assert.equal(days.flatMap((d) => d.sessions).length, 3)
  })

  it("filas por disciplina: solo con sesiones, fuerza sin minutos", () => {
    const rows = disciplineRows([
      { discipline: "swim", sessions: { planned: 2, completed: 1 }, minutes: { planned: 90.4, completed: 45 }, meters: { planned: 3000, completed: 1500 }, byZone: [] },
      { discipline: "bike", sessions: { planned: 0, completed: 0 }, minutes: { planned: 0, completed: 0 }, meters: { planned: 0, completed: 0 }, byZone: [] },
      { discipline: "strength", sessions: { planned: 1, completed: 1 }, minutes: null, meters: null, byZone: null },
    ])
    assert.equal(rows.length, 2)
    assert.deepEqual(rows[0], { discipline: "swim", sessionsPlanned: 2, sessionsCompleted: 1, minutesPlanned: 90, minutesCompleted: 45, kmPlanned: 3, kmCompleted: 1.5 })
    assert.equal(rows[1]!.minutesPlanned, null)
  })

  it("barra apilada por zona con la misma escala", () => {
    const s = zoneStack([
      { zone: 1, plannedMinutes: 40, plannedMeters: 0, completedMinutes: 20, completedMeters: 0 },
      { zone: 3, plannedMinutes: 10, plannedMeters: 0, completedMinutes: 0, completedMeters: 0 },
    ])!
    assert.equal(s.plannedTotal, 50)
    assert.equal(s.completedTotal, 20)
    assert.equal(s.planned[0]!.fraction, 0.8)
    assert.equal(s.completed.length, 1)
    assert.equal(s.completed[0]!.fraction, 0.4)
    assert.equal(zoneStack([]), null)
  })
})
