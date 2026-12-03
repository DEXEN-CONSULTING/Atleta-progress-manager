import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  type AthleteWeek, type DisciplineWeek, type WeekSession,
  activeDisciplines, addDays, distanceText, durationText, heroes, initials, isEmptyWeek, markOf, minutesText, rangeLabel,
  sortSelector, voiceEntries, weekDays, weekRange, zoneBlocks,
} from "../src/app/(app)/teams/[teamId]/coach/atletas/[athleteId]/atleta-logic"

const sc = { planned: 0, completed: 0, skipped: 0, pending: 0, overdue: 0 }
const disc = (o: Partial<DisciplineWeek> & { discipline: DisciplineWeek["discipline"] }): DisciplineWeek => ({
  sessions: sc, compliancePct: null, minutes: null, meters: null, byZone: null, rpe: { count: 0, mean: null }, srpe: { sessions: 0, total: null }, estimated: false, ...o,
})
const ses = (o: Partial<WeekSession>): WeekSession => ({ id: "s", date: "2026-11-30", discipline: "run", name: null, status: "pending", rpe: null, comment: null, estimate: null, ...o })
const week = (o: Partial<AthleteWeek> = {}): AthleteWeek => ({
  from: "2026-11-30", to: "2026-12-06", today: "2026-12-03", disciplines: [],
  totals: { sessions: { ...sc, planned: 4, completed: 3 }, compliancePct: 75.4, minutes: { planned: 200, completed: 150 }, meters: { planned: 0, completed: 0 }, rpe: { count: 3, mean: 6.5 }, srpe: { sessions: 3, total: 980 }, estimated: false },
  comments: [], sessions: [], ...o,
})

describe("atleta logic", () => {
  it("fechas y rango L–D", () => {
    assert.equal(addDays("2026-12-30", 3), "2027-01-02")
    assert.deepEqual(weekRange("2026-11-30", -1), { from: "2026-11-23", to: "2026-11-29" })
    assert.equal(rangeLabel("2026-11-30", "2026-12-06"), "30 nov – 6 dic")
    assert.equal(rangeLabel("2026-12-07", "2026-12-13"), "7–13 dic")
  })
  it("siete columnas, marca hoy y oculta canceladas", () => {
    const d = weekDays("2026-11-30", [ses({ id: "a", date: "2026-12-03" }), ses({ id: "b", date: "2026-12-03", status: "cancelled" }), ses({ id: "c", date: "2026-12-06" })], "2026-12-03")
    assert.equal(d.length, 7)
    assert.equal(d[0]!.name, "Lun")
    assert.equal(d[3]!.isToday, true)
    assert.deepEqual(d[3]!.sessions.map((s) => s.id), ["a"])
    assert.equal(d[6]!.sessions.length, 1)
  })
  it("estado → forma", () => {
    assert.equal(markOf("completed"), "done")
    assert.equal(markOf("missed"), "missed")
    assert.equal(markOf("skipped"), "skipped")
    assert.equal(markOf("pending"), "pending")
    assert.equal(markOf("cancelled"), null)
  })
  it("textos de duración, distancia y minutos", () => {
    assert.equal(durationText(3900), "1 h 05 min")
    assert.equal(durationText(2700), "45 min")
    assert.equal(durationText(null), null)
    assert.equal(distanceText(12500), "12.5 km")
    assert.equal(distanceText(400), "400 m")
    assert.equal(minutesText({ planned: 0, completed: 0 }), "Sin minutos programados")
    assert.equal(minutesText({ planned: 200, completed: 150 }), "150 de 200 min")
  })
  it("héroes: sRPE por defecto, ECO solo si se entrega", () => {
    const h = heroes(week())
    assert.equal(h.compliance, 75)
    assert.equal(h.rpe, 6.5)
    assert.equal(h.load, 980)
    assert.match(h.loadLabel, /sRPE/)
    const e = heroes(week(), { completed: 120.4, planned: 200 })
    assert.equal(e.load, 120)
    assert.match(e.loadLabel, /ECOs/)
    assert.equal(heroes(week(), { completed: null, planned: null }).load, 980)
  })
  it("zonas: porcentajes, conteo de zonas y omite vacías", () => {
    const z = (zone: number, c: number, p = c) => ({ zone, plannedMinutes: p, plannedMeters: 0, completedMinutes: c, completedMeters: 0 })
    const blocks = zoneBlocks([
      disc({ discipline: "bike", byZone: [z(1, 30), z(2, 10), z(8, 0)] }),
      disc({ discipline: "run", byZone: [z(1, 0, 0), z(2, 0, 0)] }),
      disc({ discipline: "strength", byZone: null }),
    ])
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0]!.count, 8)
    assert.equal(blocks[0]!.totalMinutes, 40)
    assert.deepEqual(blocks[0]!.rows.map((r) => r.pct), [75, 25, 0])
  })
  it("disciplinas activas, voz y semana vacía", () => {
    assert.equal(activeDisciplines([disc({ discipline: "swim" }), disc({ discipline: "run", sessions: { ...sc, planned: 1 } })]).length, 1)
    const v = voiceEntries([
      { date: "2026-12-01", sessionId: "a", name: null, discipline: "run", rpe: 5, comment: "bien" },
      { date: "2026-12-02", sessionId: "b", name: null, discipline: "run", rpe: 9, comment: "  " },
      { date: "2026-12-03", sessionId: "c", name: null, discipline: "bike", rpe: null, comment: "duro" },
    ])
    assert.deepEqual(v.map((c) => c.sessionId), ["c", "a"])
    assert.equal(isEmptyWeek(week()), true)
    assert.equal(isEmptyWeek(week({ sessions: [ses({ status: "cancelled" })] })), true)
    assert.equal(isEmptyWeek(week({ sessions: [ses({})] })), false)
  })
  it("selector ordena por atención y cumplimiento; iniciales", () => {
    const o = (name: string, compliance: number | null, attention: boolean) => ({ athleteId: name, name, compliance, attention })
    assert.deepEqual(sortSelector([o("B", 90, false), o("A", null, false), o("C", 80, true), o("D", 50, false)]).map((a) => a.name), ["C", "D", "B", "A"])
    assert.equal(initials("Marina Solís"), "MS")
    assert.equal(initials("Diego"), "DI")
    assert.equal(initials(""), "?")
  })
})
