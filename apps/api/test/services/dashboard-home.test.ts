import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { LoadModel } from "@atleta/endurance"
import { buildAthleteWeek, type WeekSessionInput } from "../../src/services/athlete-week"
import { athletePendings, mesoWeek, previousWeekSummary, weekLoad } from "../../src/services/dashboard-home"
import { mondayOf } from "../../src/services/plan-calendar"

const est = (discipline: "run" | "bike" | "swim", byZone: Record<number, { seconds: number; meters: number }>) => ({
  discipline, durationSeconds: 3600, distanceMeters: 10000, estimated: false, byZone,
  unzoned: { seconds: 0, meters: 0 }, restSeconds: 0, openSteps: 0,
})
let n = 0
const row = (o: Partial<WeekSessionInput>): WeekSessionInput => ({
  sessionId: `s${++n}`, name: "Sesión", discipline: "run", date: "2026-12-01", position: 0, athleteStatus: "scheduled", rpe: null, comment: null,
  estimate: est("run", { 2: { seconds: 1800, meters: 5000 } }), ...o,
})
const range = { from: "2026-11-30", to: "2026-12-06", today: "2026-12-03" }
const model: LoadModel = { method: "eco", zoneCount: 5, zoneScores: [1, 2, 4, 8, 16], disciplineFactors: { swim: 1, bike: 0.5, run: 2 }, effectiveFrom: "2026-01-01" }

describe("weekLoad", () => {
  const week = buildAthleteWeek([
    row({ athleteStatus: "completed", rpe: 6 }), // run 30 min Z2: 30*2*2 = 120
    row({ date: "2026-12-05", estimate: est("run", { 5: { seconds: 600, meters: 2000 } }) }), // 10*16*2 = 320 programado
    row({ discipline: "bike", athleteStatus: "completed", estimate: est("bike", { 1: { seconds: 3600, meters: 0 } }) }), // 60*1*0.5 = 30
  ], range)

  it("ECO hecho y programado con el modelo vigente", () => {
    const l = weekLoad(week, model)
    assert.equal(l.method, "eco")
    assert.equal(l.completed, 150)
    assert.equal(l.planned, 470)
    assert.equal(l.plannedMinutes, 180)
    assert.equal(l.completedMinutes, 120)
  })

  it("sin modelo o con método srpe cae a sRPE (V12)", () => {
    for (const m of [null, { ...model, method: "srpe" as const }]) {
      const l = weekLoad(week, m)
      assert.equal(l.method, "srpe")
      assert.equal(l.planned, null)
      assert.equal(l.completed, 360) // RPE 6 × 60 min de la sesión de carrera (duración estimada 3600 s)
    }
  })

  it("zona fuera de la tabla marca estimated", () => {
    const w = buildAthleteWeek([row({ estimate: est("run", { 7: { seconds: 600, meters: 0 } }) })], range)
    assert.equal(weekLoad(w, model).estimated, true)
  })
})

describe("mesoWeek", () => {
  const base = { planId: "p", planName: "Base", totalWeeks: 4, mondayOf }
  it("semana 1 es la de startDate; fuera del plan es null", () => {
    assert.equal(mesoWeek({ ...base, startDate: "2026-12-02", today: "2026-12-03" })?.week, 1)
    assert.equal(mesoWeek({ ...base, startDate: "2026-11-16", today: "2026-12-03" })?.week, 3)
    assert.equal(mesoWeek({ ...base, startDate: "2026-12-07", today: "2026-12-03" }), null)
    assert.equal(mesoWeek({ ...base, startDate: "2026-10-01", today: "2026-12-03" }), null)
  })
})

describe("athletePendings", () => {
  const who = { athleteId: "a", name: "Ana" }
  it("sin nada: solo lo que falta en el lote", () => {
    const p = athletePendings({ ...who, week: buildAthleteWeek([], range), nextWeekSessions: 0, hasZones: false })
    assert.deepEqual(p.map((x) => x.kind), ["no_plan_next_week"])
  })
  it("sesión vencida, RPE alto, comentario nuevo y sin zonas", () => {
    const week = buildAthleteWeek([
      row({ date: "2026-12-01" }), // vencida (hace 2 días)
      row({ date: "2026-11-30" }), // vencida hace 3 días: ya no cuenta
      row({ date: "2026-12-02", athleteStatus: "completed", rpe: 9 }),
      row({ date: "2026-12-03", athleteStatus: "completed", rpe: 5, comment: "Dolor leve" }),
      row({ date: "2026-11-30", athleteStatus: "completed", rpe: 5, comment: "Viejo" }),
    ], range)
    const p = athletePendings({ ...who, week, nextWeekSessions: 3, hasZones: false })
    assert.deepEqual(p.map((x) => x.kind), ["missed_session", "high_rpe", "new_comment", "no_zones"])
    assert.equal(p[2]!.comment, "Dolor leve")
  })
  it("RPE alto de hace más de 3 días no cuenta", () => {
    const week = buildAthleteWeek([row({ date: "2026-11-30", athleteStatus: "completed", rpe: 10 })], range)
    assert.deepEqual(athletePendings({ ...who, week, nextWeekSessions: 3, hasZones: true }), [])
  })
  it("con zonas y plan próximo, sin pendientes", () => {
    const week = buildAthleteWeek([row({ athleteStatus: "completed", rpe: 5 })], range)
    assert.deepEqual(athletePendings({ ...who, week, nextWeekSessions: 2, hasZones: true }), [])
  })
})

describe("previousWeekSummary", () => {
  it("cumplimiento = hechas / (hechas + saltadas + sin terminar)", () => {
    const r = previousWeekSummary([{ status: "completed", n: 6 }, { status: "cancelled", n: 1 }, { status: "scheduled", n: 1 }])
    assert.deepEqual(r, { completed: 6, due: 8, compliance: 75 })
  })
  it("sin sesiones: cumplimiento null", () => {
    assert.deepEqual(previousWeekSummary([]), { completed: 0, due: 0, compliance: null })
  })
})
