import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { addDays, isoWeekday, lastWeeks, mondayOf, todayUtc, weekDays, weekOf } from "../src/lib/week"

describe("semana lunes–domingo", () => {
  it("lunes de cualquier día", () => {
    assert.equal(mondayOf("2026-12-03"), "2026-11-30") // jueves
    assert.equal(mondayOf("2026-11-30"), "2026-11-30") // lunes
    assert.equal(mondayOf("2026-12-06"), "2026-11-30") // domingo
    assert.equal(mondayOf("2026-12-07"), "2026-12-07")
    assert.equal(isoWeekday("2026-12-06"), 7)
  })

  it("semana, cruces de mes y año, bisiesto", () => {
    assert.deepEqual(weekOf("2026-12-03"), { from: "2026-11-30", to: "2026-12-06" })
    assert.deepEqual(weekOf("2027-01-01"), { from: "2026-12-28", to: "2027-01-03" })
    assert.deepEqual(weekOf("2028-03-01"), { from: "2028-02-28", to: "2028-03-05" })
    assert.equal(addDays("2028-02-28", 1), "2028-02-29")
  })

  it("últimas semanas, de la más antigua a la reciente (como get_athlete_history)", () => {
    assert.deepEqual(lastWeeks("2026-12-03", 3), [
      { from: "2026-11-16", to: "2026-11-22" },
      { from: "2026-11-23", to: "2026-11-29" },
      { from: "2026-11-30", to: "2026-12-06" },
    ])
    assert.deepEqual(lastWeeks("2026-12-03", 0), [])
  })

  it("días de la semana y hoy UTC", () => {
    assert.deepEqual(weekDays("2026-12-03"), ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"])
    assert.equal(todayUtc(new Date("2026-12-03T23:30:00Z")), "2026-12-03")
  })

  it("rechaza fechas inválidas", () => {
    assert.throws(() => mondayOf("2026-02-30"), RangeError)
    assert.throws(() => mondayOf("12/03/2026"), RangeError)
  })
})
