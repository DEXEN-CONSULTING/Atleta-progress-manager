import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceContent, EnduranceNode, EnduranceStep } from "@atleta/db/schema"
import {
  DEFAULT_BIKE_PACE_SECONDS_PER_KM,
  DEFAULT_RUN_PACE_SECONDS_PER_KM,
  DEFAULT_SWIM_PACE_SECONDS_PER_100M,
  estimate,
  type AthleteZones,
} from "../src"

let n = 0
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
const step = (p: Partial<EnduranceStep> & Pick<EnduranceStep, "measure">): EnduranceStep => ({ type: "step", id: id(), phase: "main", ...p })
const mk = (discipline: EnduranceContent["discipline"], steps: EnduranceNode[]): EnduranceContent => ({ v: 2, format: "endurance", discipline, steps })
const rep = (times: number, steps: EnduranceNode[], extra: Partial<Extract<EnduranceNode, { type: "repeat" }>> = {}): EnduranceNode => ({ type: "repeat", id: id(), times, steps, ...extra })

describe("estimate", () => {
  it("natación sin zonas usa el ritmo por defecto y marca estimated", () => {
    const e = estimate(mk("swim", [rep(4, [step({ measure: { kind: "distance", meters: 25 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 20 } })])]))
    assert.equal(e.estimated, true)
    assert.equal(e.distanceMeters, 100)
    // 100 m × 1.2 s/m + 4 × 20 s de descanso
    assert.equal(e.durationSeconds, 100 * (DEFAULT_SWIM_PACE_SECONDS_PER_100M / 100) + 80)
    assert.equal(e.restSeconds, 80)
    assert.equal(e.byZone[4]?.meters, 100)
    assert.equal(e.byZone[4]?.seconds, 120)
  })

  it("con ritmo explícito no es estimado, y el explícito gana a la zona", () => {
    const zones: AthleteZones = [{ zone: 4, paceMin: 300, paceMax: 320 }]
    const c = mk("run", [step({ measure: { kind: "distance", meters: 5000 }, target: { zone: 4, paceSecondsPerKm: 270 } })])
    const e = estimate(c, zones)
    assert.equal(e.estimated, false)
    assert.equal(e.durationSeconds, 1350)
  })

  it("con zona del atleta usa el ritmo medio de la zona", () => {
    const zones: AthleteZones = [{ zone: 2, paceMin: 330, paceMax: 350 }]
    const e = estimate(mk("run", [step({ measure: { kind: "distance", meters: 10000 }, target: { zone: 2 } })]), zones)
    assert.equal(e.estimated, false)
    assert.equal(e.durationSeconds, 3400)
    assert.equal(e.byZone[2]?.seconds, 3400)
  })

  it("zona sin ritmo en la tabla cae al ritmo por defecto", () => {
    const e = estimate(mk("run", [step({ measure: { kind: "distance", meters: 1000 }, target: { zone: 2 } })]), [{ zone: 2, hrMin: 130, hrMax: 140 }])
    assert.equal(e.estimated, true)
    assert.equal(e.durationSeconds, DEFAULT_RUN_PACE_SECONDS_PER_KM)
  })

  it("paso por tiempo: la distancia se deriva del ritmo", () => {
    const e = estimate(mk("bike", [step({ measure: { kind: "time", seconds: 3600 }, target: { zone: 2 } })]))
    assert.equal(e.durationSeconds, 3600)
    assert.equal(e.distanceMeters, Math.round((3600 / DEFAULT_BIKE_PACE_SECONDS_PER_KM) * 1000))
    assert.equal(e.estimated, true)
  })

  it("bloques anidados, descanso entre series y salida c/", () => {
    const inner = rep(5, [step({ measure: { kind: "distance", meters: 300 }, target: { paceSecondsPerKm: 300 }, rest: { kind: "rest", seconds: 60 } })])
    const e = estimate(mk("run", [rep(2, [inner], { restAfterSeconds: 180 })]))
    // 10 × (90 s + 60 s) + 180 s entre las dos series
    assert.equal(e.durationSeconds, 1500 + 180)
    assert.equal(e.distanceMeters, 3000)
    assert.equal(e.restSeconds, 600 + 180)
    assert.equal(e.estimated, false)

    const s = estimate(mk("swim", [rep(8, [step({ measure: { kind: "distance", meters: 100 }, target: { paceSecondsPer100m: 90 }, rest: { kind: "sendoff", seconds: 105 } })])]))
    assert.equal(s.durationSeconds, 8 * 105)
    assert.equal(s.restSeconds, 8 * 15)
  })

  it("rango de zonas reparte en partes iguales; sin zona va a unzoned; open no suma", () => {
    const e = estimate(
      mk("run", [
        step({ measure: { kind: "time", seconds: 600 }, target: { zone: 3, zoneTo: 4, progressive: true } }),
        step({ measure: { kind: "time", seconds: 300 } }),
        step({ measure: { kind: "open" } }),
      ]),
    )
    assert.equal(e.byZone[3]?.seconds, 300)
    assert.equal(e.byZone[4]?.seconds, 300)
    assert.equal(e.unzoned.seconds, 300)
    assert.equal(e.openSteps, 1)
    assert.equal(e.durationSeconds, 900)
  })

  it("contenido vacío", () => {
    const e = estimate(mk("swim", []))
    assert.equal(e.durationSeconds, 0)
    assert.equal(e.estimated, false)
  })

  it("descanso fijo en un paso abierto cuenta", () => {
    const e = estimate(mk("swim", [step({ measure: { kind: "open" }, rest: { kind: "rest", seconds: 30 } })]))
    assert.equal(e.durationSeconds, 30)
    assert.equal(e.restSeconds, 30)
    assert.equal(e.openSteps, 1)
  })

  it("descanso tras la última repetición: 4 × 25 m desc. 20 s da restSeconds 80", () => {
    const e = estimate(mk("swim", [rep(4, [step({ measure: { kind: "distance", meters: 25 }, rest: { kind: "rest", seconds: 20 } })])]))
    assert.equal(e.restSeconds, 80)
  })

  it("sendoff inalcanzable: c/1:45 con el ritmo por defecto (2:00/100 m) no deja descanso", () => {
    const e = estimate(mk("swim", [rep(4, [step({ measure: { kind: "distance", meters: 100 }, rest: { kind: "sendoff", seconds: 105 } })])]))
    assert.equal(e.restSeconds, 0)
    assert.equal(e.durationSeconds, 4 * DEFAULT_SWIM_PACE_SECONDS_PER_100M)
    assert.equal(e.estimated, true)
  })

  it("ciclismo con zona y ritmo de zona (s/km)", () => {
    const e = estimate(mk("bike", [step({ measure: { kind: "distance", meters: 20000 }, target: { zone: 3 } })]), [{ zone: 3, paceMin: 100, paceMax: 110 }])
    assert.equal(e.estimated, false)
    assert.equal(e.durationSeconds, 2100)
    assert.equal(e.byZone[3]?.seconds, 2100)
  })

  it("el tercer parámetro { ftp } es aditivo y no cambia el cálculo", () => {
    const c: EnduranceContent = { v: 2, format: "endurance", discipline: "bike", steps: [{ type: "step", id: "00000000-0000-4000-8000-0000000000aa", phase: "main", measure: { kind: "time", seconds: 600 }, target: { powerPctFtp: 80 } }] }
    assert.deepEqual(estimate(c, undefined, { ftp: 250 }), estimate(c))
  })
})
