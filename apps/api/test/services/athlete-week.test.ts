import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceEstimate } from "@atleta/endurance"
import { buildAthleteWeek, type WeekSessionInput } from "../../src/services/athlete-week"

const est = (over: Partial<EnduranceEstimate> = {}): EnduranceEstimate => ({
  durationSeconds: 3600, distanceMeters: 10000, estimated: false, byZone: { 2: { seconds: 3000, meters: 8000 }, 4: { seconds: 300, meters: 2000 } },
  unzoned: { seconds: 0, meters: 0 }, restSeconds: 300, openSteps: 0, ...over,
})
let n = 0
const row = (o: Partial<WeekSessionInput>): WeekSessionInput => ({
  sessionId: `s${++n}`, name: "Sesión", discipline: "run", date: "2026-11-30", position: 0, athleteStatus: "scheduled", rpe: null, comment: null, estimate: est(), ...o,
})
const range = { from: "2026-11-30", to: "2026-12-06", today: "2026-12-02" }
const of = (w: ReturnType<typeof buildAthleteWeek>, d: string) => w.disciplines.find((x) => x.discipline === d)!

describe("buildAthleteWeek", () => {
  it("sin sesiones: las cuatro disciplinas en cero y cumplimiento null", () => {
    const w = buildAthleteWeek([], range)
    assert.deepEqual(w.disciplines.map((d) => d.discipline), ["swim", "bike", "run", "strength"])
    assert.equal(w.totals.compliancePct, null)
    assert.equal(w.totals.sessions.planned, 0)
    assert.deepEqual(w.totals.minutes, { planned: 0, completed: 0 })
    assert.equal(of(w, "strength").minutes, null)
    assert.equal(of(w, "run").byZone?.length, 0)
    assert.deepEqual(w.comments, [])
  })

  it("conteos y cumplimiento: pendientes de hoy o futuras no cuentan; vencidas sí", () => {
    const w = buildAthleteWeek([
      row({ athleteStatus: "completed" }),
      row({ athleteStatus: "cancelled" }),
      row({ athleteStatus: "scheduled", date: "2026-12-01" }), // vencida
      row({ athleteStatus: "active", date: "2026-12-01" }), // vencida
      row({ athleteStatus: "scheduled", date: "2026-12-02" }), // hoy
      row({ athleteStatus: "scheduled", date: "2026-12-04" }), // futura
    ], range)
    const run = of(w, "run")
    assert.deepEqual(run.sessions, { planned: 6, completed: 1, skipped: 1, pending: 4, overdue: 2 })
    assert.equal(run.compliancePct, 25) // 1 / (1 + 1 + 2)
    assert.equal(of(buildAthleteWeek([row({ date: "2026-12-05" })], range), "run").compliancePct, null)
  })

  it("volumen y zonas: programado incluye todo, completado solo las completadas", () => {
    const w = buildAthleteWeek([
      row({ athleteStatus: "completed" }),
      row({ athleteStatus: "cancelled" }),
      row({ athleteStatus: "completed", estimate: est({ durationSeconds: 1800, distanceMeters: 5000, byZone: { 2: { seconds: 1800, meters: 5000 } } }) }),
    ], range)
    const run = of(w, "run")
    assert.deepEqual(run.minutes, { planned: 150, completed: 90 })
    assert.deepEqual(run.meters, { planned: 25000, completed: 15000 })
    assert.deepEqual(run.byZone, [
      { zone: 2, plannedMinutes: 130, plannedMeters: 21000, completedMinutes: 80, completedMeters: 13000 },
      { zone: 4, plannedMinutes: 10, plannedMeters: 4000, completedMinutes: 5, completedMeters: 2000 },
    ])
    assert.deepEqual(w.totals.minutes, run.minutes)
  })

  it("RPE y sRPE: solo completadas; fuerza cuenta RPE pero no sRPE", () => {
    const w = buildAthleteWeek([
      row({ athleteStatus: "completed", rpe: 6 }), // 60 min -> 360
      row({ athleteStatus: "completed", rpe: 7, estimate: est({ durationSeconds: 2700 }) }), // 45 min -> 315
      row({ athleteStatus: "completed" }), // sin rpe
      row({ athleteStatus: "scheduled", rpe: 9 }), // no completada: ignora
      row({ discipline: "strength", athleteStatus: "completed", rpe: 8, estimate: null }),
    ], range)
    const run = of(w, "run")
    assert.deepEqual(run.rpe, { count: 2, mean: 6.5, ecs: 3.3 })
    assert.deepEqual(run.srpe, { sessions: 2, total: 675 })
    const s = of(w, "strength")
    assert.deepEqual(s.rpe, { count: 1, mean: 8, ecs: 4 })
    assert.deepEqual(s.srpe, { sessions: 0, total: null })
    assert.deepEqual(w.totals.rpe, { count: 3, mean: 7, ecs: 3.5 })
    assert.deepEqual(w.totals.srpe, { sessions: 2, total: 675 })
    assert.equal(of(w, "swim").rpe.mean, null)
  })

  it("estimated sube por disciplina y al total; comentarios solo de completadas, ordenados", () => {
    const w = buildAthleteWeek([
      row({ discipline: "swim", estimate: est({ estimated: true }), athleteStatus: "completed", date: "2026-12-01", comment: "  Buen ritmo  ", rpe: 5, sessionId: "b" }),
      row({ discipline: "bike", athleteStatus: "completed", date: "2026-11-30", comment: "Frío", sessionId: "a" }),
      row({ discipline: "bike", athleteStatus: "cancelled", comment: "no cuenta" }),
      row({ discipline: "bike", athleteStatus: "completed", comment: "   " }),
    ], range)
    assert.equal(of(w, "swim").estimated, true)
    assert.equal(of(w, "bike").estimated, false)
    assert.equal(w.totals.estimated, true)
    assert.deepEqual(w.comments.map((c) => [c.sessionId, c.comment, c.rpe]), [["a", "Frío", null], ["b", "Buen ritmo", 5]])
  })

  it("sessions: estado efectivo, cancelada por el coach listada pero sin contar, y orden por fecha y posición", () => {
    const w = buildAthleteWeek([
      row({ sessionId: "late", date: "2026-12-04" }),
      row({ sessionId: "done", date: "2026-12-01", athleteStatus: "completed", rpe: 7, comment: "ok" }),
      row({ sessionId: "skip", date: "2026-12-01", position: 1, athleteStatus: "cancelled" }),
      row({ sessionId: "miss", date: "2026-12-01", position: 2, athleteStatus: "active" }),
      row({ sessionId: "coach", date: "2026-12-02", cancelledByCoach: true }),
      row({ sessionId: "today", date: "2026-12-02", position: 1 }),
      row({ sessionId: "force", discipline: "strength", date: "2026-12-03", estimate: null }),
    ], range)
    assert.deepEqual(w.sessions.map((s) => [s.id, s.status]), [
      ["done", "completed"], ["skip", "skipped"], ["miss", "missed"], ["coach", "cancelled"], ["today", "pending"], ["force", "pending"], ["late", "pending"],
    ])
    assert.equal(w.totals.sessions.planned, 6) // la cancelada por el coach no cuenta
    assert.deepEqual(w.sessions[0], { id: "done", date: "2026-12-01", discipline: "run", name: "Sesión", status: "completed", rpe: 7, ecs: 3.5, comment: "ok", estimate: { durationSeconds: 3600, distanceMeters: 10000, estimated: false } })
    assert.equal(w.sessions.find((s) => s.id === "force")!.estimate, null)
  })
})
