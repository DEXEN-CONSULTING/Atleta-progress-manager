import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { durationText, sessionsOn, weekDaysOf, weekLabel, weekStart, weekTotals, type WeekSessionRow } from "../src/app/(app)/teams/[teamId]/coach/temporada/semana-logic"

const s = (over: Partial<WeekSessionRow>): WeekSessionRow => ({ id: "1", date: "2026-12-07", discipline: "run", name: null, status: "pending", estimate: null, ...over })

describe("semana del equipo", () => {
  it("calcula el lunes con desplazamiento", () => {
    assert.equal(weekStart("2026-12-05", 0), "2026-11-30")
    assert.equal(weekStart("2026-12-05", 1), "2026-12-07")
    assert.equal(weekStart("2026-12-05", -1), "2026-11-23")
  })
  it("da siete días y etiqueta el rango", () => {
    assert.equal(weekDaysOf("2026-11-30").length, 7)
    assert.equal(weekLabel("2026-11-30"), "30 nov – 6 dic")
    assert.equal(weekLabel("2026-12-07"), "7 – 13 dic")
  })
  it("formatea duraciones", () => {
    assert.equal(durationText(null), "")
    assert.equal(durationText(45 * 60), "45 min")
    assert.equal(durationText(80 * 60), "1 h 20")
    assert.equal(durationText(120 * 60), "2 h")
  })
  it("ignora canceladas y suma minutos", () => {
    const list = [s({ id: "a", estimate: { durationSeconds: 3600 } }), s({ id: "b", status: "cancelled", estimate: { durationSeconds: 600 } }), s({ id: "c", date: "2026-12-08", estimate: { durationSeconds: 1800 } })]
    assert.equal(sessionsOn(list, "2026-12-07").length, 1)
    assert.deepEqual(weekTotals(list), { count: 2, minutes: 90 })
  })
})
