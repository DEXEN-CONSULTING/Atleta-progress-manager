import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { LoadModel } from "@atleta/endurance"
import type { AthleteWeek, DisciplineWeek, WeekSession } from "../src/app/(app)/teams/[teamId]/coach/atletas/[athleteId]/atleta-logic"
import {
  headline, loadText, phaseOf, planWeeks, stripBars, templateHref, unifyUnit, weekLoadOf, weekSessionList,
} from "../src/app/(app)/teams/[teamId]/coach/atletas/[athleteId]/tabs/plan-logic"

const sc = { planned: 0, completed: 0, skipped: 0, pending: 0, overdue: 0 }
const run = (planned: number, done: number): DisciplineWeek => ({
  discipline: "run", sessions: sc, compliancePct: null, minutes: null, meters: null,
  byZone: [{ zone: 1, plannedMinutes: planned, plannedMeters: 0, completedMinutes: done, completedMeters: 0 }],
  rpe: { count: 0, mean: null }, srpe: { sessions: 0, total: null }, estimated: false,
})
const week = (planned: number, done: number, disciplines: DisciplineWeek[] = []): AthleteWeek => ({
  from: "2026-11-30", to: "2026-12-06", today: "2026-12-03", disciplines,
  totals: { sessions: sc, compliancePct: null, minutes: { planned, completed: done }, meters: { planned: 0, completed: 0 }, rpe: { count: 0, mean: null }, srpe: { sessions: 0, total: null }, estimated: false },
  comments: [], sessions: [],
})
const model: LoadModel = { method: "eco", zoneCount: 5, zoneScores: [1, 2, 3, 4, 5], disciplineFactors: { swim: 1, bike: 1, run: 2 }, effectiveFrom: "2026-01-01" }

describe("plan logic", () => {
  it("semanas del mesociclo desde la semana en curso", () => {
    const w = planWeeks("2026-11-30", 2, 4)
    assert.deepEqual(w.map((x) => x.from), ["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"])
    assert.deepEqual(w.map((x) => x.state), ["past", "current", "future", "future"])
    assert.equal(w[0]!.to, "2026-11-29")
  })
  it("carga en ECO con modelo; sin modelo cae a minutos", () => {
    const w = week(100, 60, [run(100, 60)])
    const e = weekLoadOf(w, model)
    assert.equal(e.method, "eco")
    assert.equal(e.planned, 200)
    assert.equal(e.done, 120)
    const m = weekLoadOf(w, null)
    assert.deepEqual([m.method, m.planned, m.done], ["minutes", 100, 60])
    assert.equal(weekLoadOf(w, { ...model, method: "srpe" }).method, "minutes")
  })
  it("unidad unificada: una semana en minutos fuerza minutos", () => {
    const a = weekLoadOf(week(10, 5, [run(10, 5)]), model)
    const b = weekLoadOf(week(10, 5), null)
    assert.equal(unifyUnit([a, a]), "eco")
    assert.equal(unifyUnit([a, b]), "minutes")
    assert.equal(unifyUnit([null, null]), "minutes")
  })
  it("barras relativas al máximo y semanas sin datos", () => {
    const refs = planWeeks("2026-11-30", 1, 2)
    const l = weekLoadOf(week(200, 100), null)
    const bars = stripBars(refs, [l, null], "minutes")
    assert.deepEqual([bars[0]!.plannedPct, bars[0]!.donePct, bars[0]!.ready], [100, 50, true])
    assert.deepEqual([bars[1]!.plannedPct, bars[1]!.ready], [0, false])
    assert.equal(loadText(bars[0]!, "minutes"), "100 de 200 min")
  })
  it("fase, titular, sesiones y enlace", () => {
    const sch = [{ week: 1, name: "Base 1", focus: null }, { week: 2, name: "S2", focus: "Volumen" }, { week: 3, name: " ", focus: " " }]
    assert.equal(phaseOf(sch, 1), "Base 1")
    assert.equal(phaseOf(sch, 2), "Volumen")
    assert.equal(phaseOf(sch, 3), null)
    assert.equal(phaseOf(sch, 9), null)
    assert.equal(headline("Sprint", 2, 8), "Semana 2 de 8 · Sprint")
    const s = (id: string, date: string, status: WeekSession["status"]): WeekSession => ({ id, date, discipline: "run", name: null, status, rpe: null, comment: null, estimate: null })
    assert.deepEqual(weekSessionList([s("b", "2026-12-02", "pending"), s("c", "2026-12-01", "cancelled"), s("a", "2026-12-01", "completed")]).map((x) => x.id), ["a", "b"])
    assert.equal(templateHref("t1", "p1"), "/teams/t1/coach/constructor/p1")
    assert.equal(templateHref("t1", null), null)
  })
})
