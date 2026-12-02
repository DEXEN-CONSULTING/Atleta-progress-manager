import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  athleteZonesInputSchema,
  effectiveFromSchema,
  zoneReferenceSchema,
  ZONE_PACE_SECONDS_PER_100M_RANGE,
} from "../../src/services/athlete-zones-schema"

const zones = (n: number, mk: (i: number) => object = (i) => ({ hrMin: 100 + i * 10, hrMax: 109 + i * 10 })) =>
  Array.from({ length: n }, (_, i) => ({ zone: i + 1, ...mk(i) }))
const input = (over: object = {}) => ({ discipline: "run", zones: zones(5), ...over })
const ok = (v: unknown) => {
  const r = athleteZonesInputSchema.safeParse(v)
  assert.equal(r.success, true, JSON.stringify(r))
}
const bad = (v: unknown, msg?: RegExp) => {
  const r = athleteZonesInputSchema.safeParse(v)
  assert.equal(r.success, false, "debía rechazarse")
  if (msg && !r.success) assert.match(JSON.stringify(r.error.issues), msg)
}

describe("athleteZonesInputSchema", () => {
  it("acepta 1, 5, 8 y 10 zonas", () => {
    for (const n of [1, 5, 8, 10]) ok(input({ zones: zones(n) }))
  })

  it("rechaza 0 y 11 zonas", () => {
    bad(input({ zones: [] }))
    bad(input({ zones: zones(11) }))
  })

  it("rechaza huecos, repetidas y desorden en la numeración", () => {
    bad(input({ zones: [{ zone: 1, hrMin: 100, hrMax: 110 }, { zone: 3, hrMin: 111, hrMax: 120 }] }), /sin huecos/)
    bad(input({ zones: [{ zone: 1, hrMin: 100, hrMax: 110 }, { zone: 1, hrMin: 111, hrMax: 120 }] }), /sin huecos/)
    bad(input({ zones: [{ zone: 2, hrMin: 100, hrMax: 110 }, { zone: 1, hrMin: 111, hrMax: 120 }] }))
    bad(input({ zones: [{ zone: 2, hrMin: 100, hrMax: 110 }] }))
  })

  it("rechaza min > max en cada par", () => {
    bad(input({ zones: [{ zone: 1, hrMin: 150, hrMax: 140 }] }), /hrMin/)
    bad(input({ zones: [{ zone: 1, paceMin: 400, paceMax: 300 }] }), /paceMin/)
    bad(input({ discipline: "bike", zones: [{ zone: 1, powerMin: 200, powerMax: 100 }] }), /powerMin/)
    bad(input({ zones: [{ zone: 1, rpeMin: 6, rpeMax: 3 }] }), /rpeMin/)
  })

  it("acepta min = max y rangos con un solo extremo", () => {
    ok(input({ zones: [{ zone: 1, hrMin: 140, hrMax: 140 }, { zone: 2, hrMin: 141 }] }))
  })

  it("exige al menos un rango por zona", () => {
    bad(input({ zones: [{ zone: 1 }] }), /al menos un rango/)
    bad(input({ zones: [{ zone: 1, label: "Fácil" }] }), /al menos un rango/)
  })

  it("topes por unidad", () => {
    bad(input({ zones: [{ zone: 1, hrMin: 10, hrMax: 120 }] }))
    bad(input({ zones: [{ zone: 1, hrMin: 100, hrMax: 300 }] }))
    bad(input({ discipline: "bike", zones: [{ zone: 1, powerMin: 0, powerMax: 5000 }] }))
    bad(input({ zones: [{ zone: 1, rpeMin: 0, rpeMax: 5 }] }))
    bad(input({ zones: [{ zone: 1, rpeMin: 5, rpeMax: 11 }] }))
    bad(input({ zones: [{ zone: 1, hrMin: 100.5, hrMax: 120 }] }))
    // Ritmo: natación en s/100 m, carrera en s/km
    ok(input({ discipline: "run", zones: [{ zone: 1, paceMin: 240, paceMax: 300 }] }))
    bad(input({ discipline: "swim", zones: [{ zone: 1, paceMin: 240, paceMax: 3000 }] }), /por 100 m/)
    bad(input({ discipline: "swim", zones: [{ zone: 1, paceMin: ZONE_PACE_SECONDS_PER_100M_RANGE[0] - 1, paceMax: 80 }] }))
    ok(input({ discipline: "swim", zones: [{ zone: 1, paceMin: 80, paceMax: 100 }] }))
    bad(input({ discipline: "run", zones: [{ zone: 1, paceMin: 10, paceMax: 300 }] }))
  })

  it("rechaza disciplina strength u otra, campos desconocidos y etiqueta vacía o larga", () => {
    bad(input({ discipline: "strength" }))
    bad(input({ discipline: "yoga" }))
    bad(input({ zones: [{ zone: 1, hrMin: 100, extra: 1 }] }))
    bad(input({ zones: [{ zone: 1, hrMin: 100, label: "" }] }))
    bad(input({ zones: [{ zone: 1, hrMin: 100, label: "x".repeat(41) }] }))
    ok(input({ zones: [{ zone: 1, hrMin: 100, label: "Recuperación" }] }))
  })

  it("reference: positivos y coherencia FC", () => {
    ok(input({ reference: { hrMax: 190, hrThreshold: 170, ftp: 250, thresholdPaceSecondsPerKm: 300, cssSecondsPer100m: 95 } }))
    ok(input({ reference: {} }))
    bad(input({ reference: { ftp: 0 } }))
    bad(input({ reference: { ftp: -10 } }))
    bad(input({ reference: { hrMax: 0 } }))
    bad(input({ reference: { cssSecondsPer100m: -1 } }))
    bad(input({ reference: { hrMax: 150, hrThreshold: 170 } }))
    bad(input({ reference: { unknown: 1 } }))
    assert.equal(zoneReferenceSchema.safeParse({ thresholdPaceSecondsPerKm: 0 }).success, false)
  })

  it("effectiveFrom: YYYY-MM-DD válido", () => {
    ok(input({ effectiveFrom: "2026-12-02" }))
    bad(input({ effectiveFrom: "2026-12-2" }))
    bad(input({ effectiveFrom: "02/12/2026" }))
    bad(input({ effectiveFrom: "2026-02-30" }))
    bad(input({ effectiveFrom: "2026-13-01" }))
    assert.equal(effectiveFromSchema.safeParse("2026-12-02T00:00:00Z").success, false)
  })
})
