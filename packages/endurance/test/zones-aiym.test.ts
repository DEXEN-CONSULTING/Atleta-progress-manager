import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { aiymZones, AiymZonesError, ecsFromRpe, type AiymZonesInput, type AthleteZone } from "../src"

const range = (z: AthleteZone, k: "hr" | "pace" | "power") => [z[`${k}Min` as const], z[`${k}Max` as const]]

const BIKE: AiymZonesInput = {
  discipline: "bike",
  hr: { z2: 130, z4: 150, z6: 170 },
  main: { z2: 150, z4: 220, z6: 300 },
  max: 1000,
  oneMin: 500,
  fiveSec: 1100,
}
const RUN: AiymZonesInput = { discipline: "run", main: { z2: 360, z4: 300, z6: 250 }, max: 150, oneMin: 170, fiveSec: 140 }

/** Rangos de una métrica: sin traslape, sin invertidos y contiguos en el sentido de la intensidad. */
function assertSound(zones: AthleteZone[], k: "hr" | "pace" | "power") {
  const rs = zones.map((z) => range(z, k)).filter((r) => r[0] !== undefined) as [number, number][]
  for (const [lo, hi] of rs) assert.ok(lo <= hi, `rango invertido ${lo}–${hi}`)
  for (let i = 1; i < rs.length; i++) {
    if (k === "pace") assert.equal(rs[i]![1] + 1, rs[i - 1]![0], `Z${i + 1} no es contigua a Z${i}`)
    else assert.equal(rs[i]![0], rs[i - 1]![1] + 1, `Z${i + 1} no es contigua a Z${i}`)
  }
}

describe("aiymZones: Z1–Z6", () => {
  it("Z2, Z4 y Z6 son el valor ±3 %; Z3 y Z5 son el hueco; Z1 parte del 80 % de Z2 (FC y potencia)", () => {
    const r = aiymZones({ ...BIKE, criteria: undefined })
    assert.equal(r.zoneCount, 6)
    const hr = r.zones.map((z) => range(z, "hr"))
    assert.deepEqual(hr, [[104, 125], [126, 134], [135, 145], [146, 155], [156, 164], [165, 175]])
    const pw = r.zones.map((z) => range(z, "power"))
    assert.deepEqual(pw, [[120, 145], [146, 155], [156, 212], [213, 227], [228, 290], [291, 309]])
  })

  it("RPE por zona y etiquetas", () => {
    const r = aiymZones({ ...BIKE, criteria: { z7z8: "vam", z9z10: "max" } })
    assert.deepEqual(r.zones.map((z) => [z.rpeMin, z.rpeMax]), [[1, 2], [3, 4], [5, 6], [7, 7], [8, 9], [9, 10], [undefined, undefined], [undefined, undefined], [undefined, undefined], [undefined, undefined]])
    assert.equal(r.zones[0]!.label, "Recuperación")
    assert.equal(r.zones[9]!.label, "Neuromuscular")
  })

  it("carrera en ritmo: Z2 ±3 % de velocidad, Z1 al 80 % de la velocidad de Z2", () => {
    const r = aiymZones({ discipline: "run", main: RUN.main })
    // Z2 360 s/km: 360/1.03 = 349.5 → 350 ; 360/0.97 = 371.1 → 371. Z1 más lenta: 360/0.8 = 450
    assert.deepEqual(range(r.zones[1]!, "pace"), [350, 371])
    assert.deepEqual(range(r.zones[0]!, "pace"), [372, 450])
    // Z4 300: 291.3 → 291 ; 309.3 → 309. Z3 es el hueco (310–349); Z6 250: 242.7 → 243 ; 257.7 → 258
    assert.deepEqual(range(r.zones[3]!, "pace"), [291, 309])
    assert.deepEqual(range(r.zones[2]!, "pace"), [310, 349])
    assert.deepEqual(range(r.zones[4]!, "pace"), [259, 290])
    assert.deepEqual(range(r.zones[5]!, "pace"), [243, 258])
    assert.equal(r.zones[0]!.hrMin, undefined)
  })

  it("natación usa los mismos criterios que carrera, en s por 100 m", () => {
    const r = aiymZones({ discipline: "swim", main: { z2: 120, z4: 105, z6: 95 } })
    // Z2: 120/1.03 = 116.5 → 117 ; 120/0.97 = 123.7 → 124. Z1: 120/0.8 = 150
    assert.deepEqual(range(r.zones[1]!, "pace"), [117, 124])
    assert.deepEqual(range(r.zones[0]!, "pace"), [125, 150])
    // Z6 95: 92.2 → 92 ; 97.9 → 98
    assert.deepEqual(range(r.zones[5]!, "pace"), [92, 98])
  })

  it("solo FC (sin valor principal) da Z1–Z6 de FC", () => {
    const r = aiymZones({ discipline: "run", hr: { z2: 140, z4: 160, z6: 178 } })
    assert.equal(r.zoneCount, 6)
    assert.equal(r.zones[0]!.paceMin, undefined)
    assert.deepEqual(range(r.zones[5]!, "hr"), [173, 183])
  })
})

describe("aiymZones: Z7–Z10", () => {
  it("% PAM (ciclismo) + % potencia máxima: Z7 107 %, Z8 115.5 % de Z6; Z9 96 %, Z10 99 % de la máxima", () => {
    const r = aiymZones({ ...BIKE, criteria: { z7z8: "vam", z9z10: "max" } })
    assert.equal(r.zoneCount, 10)
    assert.deepEqual(r.warnings, [])
    const pw = r.zones.map((z) => range(z, "power"))
    // 1.07 × 300 = 321 ; 1.155 × 300 = 346.5 → 347 ; 0.96 × 1000 = 960 ; 0.99 × 1000 = 990
    assert.deepEqual(pw.slice(6), [[310, 321], [322, 347], [348, 960], [961, 990]])
    assertSound(r.zones, "power")
    assertSound(r.zones, "hr")
  })

  it("% reserva: Z6 + % de (máxima − Z6), usando la potencia máxima también en ciclismo (no copia el error de AIYM)", () => {
    const r = aiymZones({ ...BIKE, criteria: { z7z8: "reserve", z9z10: "reserve" } })
    // reserva = 1000 − 300 = 700 → 300+210 = 510 ; 300+434 = 734 ; 300+556.5 = 856.5 → 857 ; 300+665 = 965
    assert.deepEqual(r.zones.slice(6).map((z) => range(z, "power")), [[310, 510], [511, 734], [735, 857], [858, 965]])
    assert.ok(r.zones[6]!.powerMax! > 300 * 1.3, "no debe quedarse en el 30 % de Z6")
  })

  it("% reserva en carrera (ritmo, sobre la velocidad)", () => {
    const r = aiymZones({ discipline: "run", main: RUN.main, max: 150, criteria: { z7z8: "reserve", z9z10: "reserve" } })
    // v6 = 4 m/s, vmax = 6.667 m/s, reserva 2.667 → 4.8 (208), 5.653 (177), 6.12 (163), 6.533 (153) s/km
    assert.deepEqual(r.zones.slice(6).map((z) => range(z, "pace")), [[208, 242], [177, 207], [163, 176], [153, 162]])
    assertSound(r.zones, "pace")
  })

  it("% marca de 1 min (Z7 82.5 %, Z8 93 %) y % marca de 5 s (Z9 96 %, Z10 99 %), combinables", () => {
    const r = aiymZones({ discipline: "bike", main: BIKE.main, oneMin: 500, fiveSec: 1100, criteria: { z7z8: "mark1min", z9z10: "mark5s" } })
    // 0.825 × 500 = 412.5 → 413 ; 0.93 × 500 = 465 ; 0.96 × 1100 = 1056 ; 0.99 × 1100 = 1089
    assert.deepEqual(r.zones.slice(6).map((z) => range(z, "power")), [[310, 413], [414, 465], [466, 1056], [1057, 1089]])
  })

  it("natación con marca de 1 min y 5 s (ritmos)", () => {
    const r = aiymZones({ discipline: "swim", main: { z2: 120, z4: 105, z6: 95 }, oneMin: 70, fiveSec: 60, criteria: { z7z8: "mark1min", z9z10: "mark5s" } })
    assert.equal(r.zoneCount, 10)
    assertSound(r.zones, "pace")
    // Z7 techo: 70 / 0.825 = 84.8 → 85 s ; Z8: 70 / 0.93 = 75.3 → 75 s ; Z10: 60 / 0.99 = 60.6 → 61 s
    assert.equal(r.zones[6]!.paceMin, 85)
    assert.equal(r.zones[7]!.paceMin, 75)
    assert.equal(r.zones[9]!.paceMin, 61)
  })

  it("criterios combinados distintos: VAM en Z7–Z8 y reserva en Z9–Z10", () => {
    const r = aiymZones({ ...RUN, criteria: { z7z8: "vam", z9z10: "reserve" } })
    assert.equal(r.zoneCount, 10)
    // Z7: 1.07 × 4 = 4.28 m/s → 233.6 → 234 s/km ; Z8: 1.155 × 4 = 4.62 → 216.45 → 216
    assert.equal(r.zones[6]!.paceMin, 234)
    assert.equal(r.zones[7]!.paceMin, 216)
    assertSound(r.zones, "pace")
  })

  it("sin datos para Z7–Z10 no inventa: devuelve hasta Z6 o Z8 y lo dice", () => {
    const none = aiymZones({ discipline: "bike", main: BIKE.main })
    assert.equal(none.zoneCount, 6)
    assert.match(none.warnings[0]!, /Sin criterio para Z7–Z8/)

    const noMax = aiymZones({ discipline: "bike", main: BIKE.main, criteria: { z7z8: "reserve", z9z10: "max" } })
    assert.equal(noMax.zoneCount, 6)
    assert.match(noMax.warnings[0]!, /falta la velocidad o potencia máxima/)
    assert.match(noMax.warnings[0]!, /Z9–Z10 requieren Z7–Z8/)

    const noFive = aiymZones({ discipline: "bike", main: BIKE.main, criteria: { z7z8: "vam", z9z10: "mark5s" } })
    assert.equal(noFive.zoneCount, 8)
    assert.match(noFive.warnings[0]!, /Z9–Z10: falta la marca o potencia de 5 segundos/)

    const onlyHigh = aiymZones({ discipline: "bike", main: BIKE.main, max: 1000, criteria: { z9z10: "max" } })
    assert.equal(onlyHigh.zoneCount, 6)

    const noZ910 = aiymZones({ discipline: "bike", main: BIKE.main, criteria: { z7z8: "vam" } })
    assert.equal(noZ910.zoneCount, 8)
    assert.match(noZ910.warnings[0]!, /solo hasta Z8/)
  })

  it("con solo FC y criterios pide ritmo o potencia y genera hasta Z6", () => {
    const r = aiymZones({ discipline: "bike", hr: BIKE.hr, criteria: { z7z8: "vam" } })
    assert.equal(r.zoneCount, 6)
    assert.match(r.warnings[0]!, /potencia/)
  })

  it("propiedad: zonas contiguas, sin traslape ni invertidas en una malla de entradas", () => {
    for (const z2 of [110, 130, 150]) {
      for (const dz of [15, 25]) {
        const hr = { z2, z4: z2 + dz, z6: z2 + 2 * dz }
        for (const [a, b, c] of [[100, 180, 260], [150, 220, 300], [200, 300, 420]] as const) {
          const r = aiymZones({ discipline: "bike", hr, main: { z2: a, z4: b, z6: c }, max: c * 3, criteria: { z7z8: "reserve", z9z10: "reserve" } })
          assertSound(r.zones, "power")
          assertSound(r.zones, "hr")
        }
      }
    }
    for (const t of [330, 390]) {
      const r = aiymZones({ discipline: "run", main: { z2: t, z4: t - 60, z6: t - 110 }, max: 140, criteria: { z7z8: "vam", z9z10: "max" } })
      assertSound(r.zones, "pace")
    }
  })
})

describe("aiymZones: validación", () => {
  const err = (input: AiymZonesInput, re: RegExp) => assert.throws(() => aiymZones(input), (e) => e instanceof AiymZonesError && re.test(e.message))

  it("Z2 < Z4 < Z6 en intensidad (en ritmo, más rápido = menos segundos)", () => {
    err({ discipline: "bike", main: { z2: 220, z4: 150, z6: 300 } }, /Z2 < Z4 < Z6/)
    err({ discipline: "bike", hr: { z2: 130, z4: 130, z6: 170 } }, /FC: Z2 < Z4 < Z6/)
    err({ discipline: "run", main: { z2: 250, z4: 300, z6: 360 } }, /más lento/)
  })

  it("exige valores positivos y al menos FC o valor principal", () => {
    err({ discipline: "bike" }, /Captura Z2, Z4 y Z6/)
    err({ discipline: "bike", main: { z2: 0, z4: 100, z6: 200 } }, /Z2/)
    err({ discipline: "bike", main: { z2: 100, z4: Number.NaN, z6: 200 } }, /Z4/)
  })

  it("los máximos deben ser más intensos que Z6", () => {
    err({ discipline: "bike", main: BIKE.main, max: 300 }, /máxima debe ser más intensa que Z6/)
    err({ discipline: "run", main: RUN.main, max: 260 }, /más rápido/)
    err({ discipline: "bike", main: BIKE.main, fiveSec: 200 }, /5 segundos/)
  })

  it("rechaza criterios desconocidos", () => {
    err({ discipline: "bike", main: BIKE.main, criteria: { z7z8: "x" as never } }, /Z7–Z8 inválido/)
    err({ discipline: "bike", main: BIKE.main, criteria: { z9z10: "x" as never } }, /Z9–Z10 inválido/)
  })

  it("zonas vacías en vez de rangos invertidos (anclas muy juntas, criterios que no crecen)", () => {
    err({ discipline: "bike", main: { z2: 200, z4: 210, z6: 300 } }, /Z2 y Z4 quedan demasiado cerca/)
    // 1 min muy cerca de Z6: Z7 (82.5 % de 320 = 264) queda por debajo de Z6
    err({ discipline: "bike", main: BIKE.main, oneMin: 320, criteria: { z7z8: "mark1min" } }, /Z7 vacía o invertida/)
    // Z9–Z10 por debajo del techo de Z8
    err({ discipline: "bike", main: BIKE.main, max: 350, criteria: { z7z8: "vam", z9z10: "max" } }, /vacía o invertida/)
  })

  it("rangos fuera de los límites del esquema de zonas", () => {
    err({ discipline: "bike", hr: { z2: 190, z4: 220, z6: 255 } }, /fuera del rango/)
  })
})

describe("ecsFromRpe", () => {
  it("RPE ÷ 2 con un decimal", () => {
    assert.equal(ecsFromRpe(10), 5)
    assert.equal(ecsFromRpe(7), 3.5)
    assert.equal(ecsFromRpe(1), 0.5)
    assert.equal(ecsFromRpe(0), 0)
    assert.equal(ecsFromRpe(6.5), 3.3)
    assert.equal(ecsFromRpe(7.3), 3.7)
  })
  it("null si no hay RPE o está fuera de 0–10", () => {
    assert.equal(ecsFromRpe(null), null)
    assert.equal(ecsFromRpe(undefined), null)
    assert.equal(ecsFromRpe(11), null)
    assert.equal(ecsFromRpe(-1), null)
    assert.equal(ecsFromRpe(Number.NaN), null)
  })
})
