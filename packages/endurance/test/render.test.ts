import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceContent, EnduranceNode, EnduranceStep } from "@atleta/db/schema"
import { render, type AthleteZones } from "../src"

let n = 0
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
const step = (p: Partial<EnduranceStep> & Pick<EnduranceStep, "measure">): EnduranceStep => ({ type: "step", id: id(), phase: "main", ...p })
const swim = (steps: EnduranceNode[]): EnduranceContent => ({ v: 2, format: "endurance", discipline: "swim", steps })
const run = (steps: EnduranceNode[]): EnduranceContent => ({ v: 2, format: "endurance", discipline: "run", steps })
const bike = (steps: EnduranceNode[]): EnduranceContent => ({ v: 2, format: "endurance", discipline: "bike", steps })
const rep = (times: number, steps: EnduranceNode[], extra: Partial<Extract<EnduranceNode, { type: "repeat" }>> = {}): EnduranceNode => ({ type: "repeat", id: id(), times, steps, ...extra })

describe("render (notacion.md §3)", () => {
  it("AIYM: 4 × 25 m Z4 · desc. 20 s", () => {
    const c = swim([rep(4, [step({ measure: { kind: "distance", meters: 25 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 20 } })])])
    assert.deepEqual(render(c), ["4 × 25 m Z4 · desc. 20 s"])
  })

  it("AIYM: 2 × (5 × 300 m …) con descanso entre series", () => {
    const c = run([
      rep(2, [rep(5, [step({ measure: { kind: "distance", meters: 300 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 60 } })])], { restAfterSeconds: 180 }),
    ])
    assert.deepEqual(render(c), ["2 × (5 × 300 m Z4 · desc. 1 min) · desc. entre series 3 min"])
  })

  it("salida c/1:45", () => {
    const c = swim([rep(8, [step({ measure: { kind: "distance", meters: 100 }, rest: { kind: "sendoff", seconds: 105 } })])])
    assert.deepEqual(render(c), ["8 × 100 m · c/1:45"])
  })

  it("distancia: m hasta 999 y km desde 1000", () => {
    const c = run([step({ measure: { kind: "distance", meters: 400 } }), step({ measure: { kind: "distance", meters: 10000 } }), step({ measure: { kind: "distance", meters: 1500 } })])
    assert.deepEqual(render(c), ["400 m", "10 km", "1.5 km"])
  })

  it("tiempo en min y s", () => {
    const c = run([step({ measure: { kind: "time", seconds: 900 } }), step({ measure: { kind: "time", seconds: 270 } }), step({ measure: { kind: "time", seconds: 20 } })])
    assert.deepEqual(render(c), ["15 min", "4 min 30 s", "20 s"])
  })

  it("zona con rango del atleta, rango de zonas y progresivo", () => {
    const zones: AthleteZones = [
      { zone: 3, hrMin: 150, hrMax: 164 },
      { zone: 4, hrMin: 165, hrMax: 172 },
    ]
    const c = run([
      step({ measure: { kind: "time", seconds: 600 }, target: { zone: 4 } }),
      step({ measure: { kind: "time", seconds: 600 }, target: { zone: 3, zoneTo: 4, progressive: true } }),
    ])
    assert.deepEqual(render(c, zones), ["10 min Z4 (165–172 lpm)", "10 min progresivo Z3–Z4 (150–172 lpm)"])
    assert.deepEqual(render(c), ["10 min Z4", "10 min progresivo Z3–Z4"])
  })

  it("ritmos, potencia, cadencia y RPE", () => {
    assert.deepEqual(render(run([step({ measure: { kind: "distance", meters: 5000 }, target: { paceSecondsPerKm: 270 } })])), ["5 km 4:30/km"])
    assert.deepEqual(render(swim([step({ measure: { kind: "distance", meters: 100 }, target: { paceSecondsPer100m: 105 } })])), ["100 m 1:45/100 m"])
    assert.deepEqual(render(bike([step({ measure: { kind: "time", seconds: 1200 }, target: { powerPctFtp: 90, cadenceRpm: [90, 100] } })])), ["20 min 90 % FTP 90–100 rpm"])
    assert.deepEqual(render(bike([step({ measure: { kind: "time", seconds: 600 }, target: { rpe: 6, cadenceRpm: [90, 90] } })])), ["10 min 90 rpm RPE 6"])
  })

  it("el valor explícito gana a la zona (no se traduce al rango de la zona)", () => {
    const zones: AthleteZones = [{ zone: 4, hrMin: 165, hrMax: 172 }]
    const c = run([step({ measure: { kind: "distance", meters: 1000 }, target: { zone: 4, paceSecondsPerKm: 255 } })])
    assert.deepEqual(render(c, zones), ["1 km Z4 4:15/km"])
  })

  it("natación: estilo, variante y material", () => {
    const c = swim([
      rep(4, [step({ measure: { kind: "distance", meters: 100 }, swim: { variant: "pull", equipment: ["pull_buoy"] } })]),
      step({ measure: { kind: "distance", meters: 50 }, swim: { stroke: "back", variant: "kick", equipment: ["fins", "kickboard"] } }),
      step({ measure: { kind: "distance", meters: 200 }, swim: { stroke: "free", variant: "full" } }),
    ])
    assert.deepEqual(render(c), ["4 × 100 m pull · pull buoy", "50 m dorso patada · aletas, tabla", "200 m"])
  })

  it("pasos abiertos y etiquetas", () => {
    const c = swim([step({ measure: { kind: "open" }, label: "Drills técnica" }), step({ measure: { kind: "distance", meters: 400 }, target: { zone: 1 }, label: "Pre-nado" })])
    assert.deepEqual(render(c), ["Drills técnica: libre", "Pre-nado: 400 m Z1"])
  })

  it("bloque con varios pasos", () => {
    const c = bike([
      rep(3, [step({ measure: { kind: "time", seconds: 240 }, target: { zone: 4 } }), step({ measure: { kind: "time", seconds: 60 }, target: { zone: 1 } })]),
    ])
    assert.deepEqual(render(c), ["3 × (4 min Z4 + 1 min Z1)"])
  })

  it("traduce la zona según la disciplina (natación ritmo, ciclismo potencia)", () => {
    const zones: AthleteZones = [{ zone: 3, hrMin: 140, hrMax: 150, paceMin: 100, paceMax: 105, powerMin: 200, powerMax: 230 }]
    assert.deepEqual(render(swim([step({ measure: { kind: "distance", meters: 100 }, target: { zone: 3 } })]), zones), ["100 m Z3 (1:40–1:45/100 m)"])
    assert.deepEqual(render(bike([step({ measure: { kind: "time", seconds: 600 }, target: { zone: 3 } })]), zones), ["10 min Z3 (200–230 W)"])
  })

  it("%FTP a W con ftp (D22), sin ftp igual que antes y dentro de repeticiones", () => {
    const c = bike([
      step({ measure: { kind: "time", seconds: 1200 }, target: { powerPctFtp: 75 } }),
      rep(3, [step({ measure: { kind: "time", seconds: 300 }, target: { powerPctFtp: 105, cadenceRpm: [90, 100] } })]),
    ])
    assert.deepEqual(render(c), ["20 min 75 % FTP", "3 × 5 min 105 % FTP 90–100 rpm"])
    assert.deepEqual(render(c, undefined, {}), render(c))
    assert.deepEqual(render(c, undefined, { ftp: 240 }), ["20 min 75 % FTP (≈ 180 W)", "3 × 5 min 105 % FTP (≈ 252 W) 90–100 rpm"])
    assert.deepEqual(render(c, undefined, { ftp: 0 }), render(c))
  })
})
