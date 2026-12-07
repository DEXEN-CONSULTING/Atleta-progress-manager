import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  environmentLabel, intensitySegments, approx, disciplineLabel, formatEstimateInline, DISCIPLINE_COLORS, formatHeartRate, formatKm, formatMinutes, formatPacePer100m, formatPacePerKm,
  formatPower, formatZoneRange, zoneBreakdown, zoneColor, ZONE_COLORS, zoneLabel,
} from "../src/lib/endurance-format"

describe("endurance-format: ficha", () => {
  it("etiqueta del ambiente", () => {
    assert.equal(environmentLabel("pool_25"), "Alberca 25 m")
    assert.equal(environmentLabel("pool_50"), "Alberca 50 m")
    assert.equal(environmentLabel("indoor", "bike"), "Rodillo")
    assert.equal(environmentLabel("indoor", "run"), "Caminadora")
    assert.equal(environmentLabel("outdoor", "bike"), "Exterior")
    assert.equal(environmentLabel("track"), "Pista")
    assert.equal(environmentLabel("open_water"), "Aguas abiertas")
    assert.equal(environmentLabel(undefined), null)
    assert.equal(environmentLabel("otro"), "otro")
  })

  it("segmentos de intensidad por tiempo en zona", () => {
    const segs = intensitySegments({ 1: { seconds: 600, meters: 0 }, 4: { seconds: 200, meters: 0 }, 5: { seconds: 0, meters: 0 } })
    assert.deepEqual(segs.map((s) => s.zone), [1, 4])
    assert.equal(segs[0]!.fraction, 0.75)
    assert.deepEqual(intensitySegments(null), [])
  })
})

describe("endurance-format", () => {
  it("ritmos mm:ss y redondeo al segundo", () => {
    assert.equal(formatPacePerKm(330), "5:30/km")
    assert.equal(formatPacePer100m(105), "1:45/100 m")
    assert.equal(formatPacePerKm(59.6), "1:00/km")
    assert.equal(formatPacePer100m(119.5), "2:00/100 m")
    assert.equal(formatPacePerKm(305.2), "5:05/km")
  })

  it("potencia, FC y aproximación", () => {
    assert.equal(formatPower(249.6), "250 W")
    assert.equal(formatHeartRate(150), "150 lpm")
    assert.equal(approx("45 min", true), "≈45 min")
    assert.equal(approx("45 min", false), "45 min")
  })

  it("etiquetas y paleta", () => {
    assert.equal(disciplineLabel("swim"), "Natación")
    assert.equal(disciplineLabel("bike"), "Ciclismo")
    assert.equal(disciplineLabel("run"), "Carrera")
    assert.equal(disciplineLabel("strength"), "Fuerza")
    assert.deepEqual(DISCIPLINE_COLORS, { strength: "#7B3FC4", swim: "#0B8EA0", bike: "#D02F6B", run: "#E0601E" })
    assert.equal(ZONE_COLORS.length, 10)
    assert.equal(zoneColor(1), "#C6DDF0")
    assert.equal(zoneColor(8), "#8A1C2B")
    assert.equal(zoneColor(10), "#4F0F1A")
    assert.equal(zoneColor(11), "#4F0F1A")
    assert.equal(zoneColor(0), "#C6DDF0")
    assert.equal(zoneLabel(3), "Z3")
    assert.equal(zoneLabel(3, 5), "Z3–Z5")
    assert.equal(zoneLabel(3, 3), "Z3")
  })

  it("rango de zona por disciplina, con ritmo más rápido primero", () => {
    assert.equal(formatZoneRange("swim", { zone: 3, paceMin: 99.6, paceMax: 110 }), "1:40–1:50/100 m")
    assert.equal(formatZoneRange("run", { zone: 2, hrMin: 130, hrMax: 145 }), "130–145 lpm")
    assert.equal(formatZoneRange("bike", { zone: 4, powerMin: 220, powerMax: 250 }), "220–250 W")
    assert.equal(formatZoneRange("run", { zone: 2, paceMin: 300, paceMax: 330 }), "5:00–5:30/km")
    assert.equal(formatZoneRange("bike", { zone: 2, hrMin: 120, hrMax: 140 }), "120–140 lpm")
    assert.equal(formatZoneRange("run", { zone: 1 }), null)
  })

  it("zonas abiertas", () => {
    assert.equal(formatZoneRange("run", { zone: 1, hrMax: 120 }), "≤ 120 lpm")
    assert.equal(formatZoneRange("run", { zone: 8, hrMin: 185 }), "≥ 185 lpm")
    assert.equal(formatZoneRange("bike", { zone: 7, powerMin: 300 }), "≥ 300 W")
    assert.equal(formatZoneRange("swim", { zone: 1, paceMin: 125 }), "2:05/100 m o más lento")
    assert.equal(formatZoneRange("swim", { zone: 8, paceMax: 80 }), "1:20/100 m o más rápido")
  })

  it("minutos y km por zona", () => {
    const rows = zoneBreakdown({ 4: { seconds: 600, meters: 2500 }, 1: { seconds: 59.6, meters: 120 }, 2: { seconds: 0, meters: 0 } })
    assert.deepEqual(rows.map((r) => [r.zone, r.minutes, r.km]), [[1, 1, 0.12], [4, 10, 2.5]])
    assert.deepEqual(zoneBreakdown(null), [])
    assert.deepEqual(zoneBreakdown({ "3": { seconds: 90, meters: 0 } }).map((r) => r.minutes), [2])
  })

  it("minutos y distancia", () => {
    assert.equal(formatMinutes(59.6), "1 min")
    assert.equal(formatMinutes(2700), "45 min")
    assert.equal(formatKm(800), "800 m")
    assert.equal(formatKm(12500), "12,5 km")
  })
})

describe("formatEstimateInline y disciplineLabel tolerante", () => {
  it("duración y distancia, con ≈ si es estimada", () => {
    assert.equal(formatEstimateInline({ durationSeconds: 2700, distanceMeters: 8500, estimated: true }), "≈45 min · 8,5 km")
    assert.equal(formatEstimateInline({ durationSeconds: 5400, distanceMeters: 400, estimated: false }), "90 min · 400 m")
  })
  it("vacío sin datos", () => {
    assert.equal(formatEstimateInline(null), "")
    assert.equal(formatEstimateInline({ durationSeconds: 0, distanceMeters: 0 }), "")
  })
  it("disciplina nula es fuerza y la desconocida, resistencia", () => {
    assert.equal(disciplineLabel(null), "Fuerza")
    assert.equal(disciplineLabel("triathlon"), "Resistencia")
  })
})
