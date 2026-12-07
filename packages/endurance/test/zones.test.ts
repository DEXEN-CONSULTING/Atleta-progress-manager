import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  defaultZoneTemplate,
  estimate,
  HR_BOUNDARIES,
  POWER_BOUNDARIES,
  RUN_SPEED_BOUNDARIES,
  SWIM_SPEED_BOUNDARIES,
  ZONE_LABELS,
  ZoneTemplateError,
  REFERENCE_CSS_RANGE,
  REFERENCE_FTP_RANGE,
  REFERENCE_HR_RANGE,
  REFERENCE_THRESHOLD_PACE_RANGE,
  type AthleteZone,
  type ZoneCount,
} from "../src"

const COUNTS: ZoneCount[] = [10, 8, 7, 5]

describe("defaultZoneTemplate", () => {
  it("por defecto son 8 zonas numeradas 1..8 con etiqueta", () => {
    const z = defaultZoneTemplate("bike", { ftp: 250 })
    assert.equal(z.length, 8)
    assert.deepEqual(z.map((x) => x.zone), [1, 2, 3, 4, 5, 6, 7, 8])
    assert.ok(z.every((x) => typeof x.label === "string" && x.label.length > 0))
  })

  it("las tablas de límites tienen n + 1 valores y etiquetas n, estrictamente crecientes", () => {
    for (const n of COUNTS) {
      assert.equal(ZONE_LABELS[n].length, n)
      for (const t of [HR_BOUNDARIES, POWER_BOUNDARIES, RUN_SPEED_BOUNDARIES, SWIM_SPEED_BOUNDARIES]) {
        assert.equal(t[n].length, n + 1)
        for (let i = 1; i < t[n].length; i++) assert.ok(t[n][i]! > t[n][i - 1]!)
      }
    }
  })

  it("ciclismo: potencia en W desde el FTP, contigua y creciente, sin traslape", () => {
    for (const n of COUNTS) {
      const z = defaultZoneTemplate("bike", { ftp: 200 }, n)
      assert.equal(z.length, n)
      assert.equal(z[0]!.powerMin, 0)
      for (let i = 0; i < n; i++) {
        assert.ok(z[i]!.powerMax! >= z[i]!.powerMin!)
        if (i > 0) assert.equal(z[i]!.powerMin, z[i - 1]!.powerMax! + 1)
      }
    }
    const z8 = defaultZoneTemplate("bike", { ftp: 200 }, 8)
    assert.equal(z8[0]!.powerMax, 110) // 55 % del FTP
    assert.equal(z8[4]!.powerMax, 210) // 105 % del FTP
    assert.equal(z8[7]!.powerMax, 400)
    assert.equal(z8[0]!.paceMin, undefined)
  })

  it("carrera: ritmo desde el ritmo de umbral; paceMin es el más rápido y la zona 1 la más lenta", () => {
    const z = defaultZoneTemplate("run", { thresholdPaceSecondsPerKm: 300 }, 7)
    for (const x of z) assert.ok(x.paceMin! <= x.paceMax!)
    for (let i = 1; i < z.length; i++) {
      assert.ok(z[i]!.paceMax! < z[i - 1]!.paceMin!, `zona ${i + 1} más rápida que la ${i}`)
    }
    // La zona del umbral (fracción 1.0) contiene 300 s/km
    const hit = z.filter((x) => x.paceMin! <= 300 && 300 <= x.paceMax!)
    assert.equal(hit.length, 1)
  })

  it("natación: ritmo por 100 m desde el CSS", () => {
    const z = defaultZoneTemplate("swim", { cssSecondsPer100m: 90 }, 5)
    assert.equal(z.length, 5)
    for (const x of z) {
      assert.ok(x.paceMin! >= 40 && x.paceMax! <= 140, JSON.stringify(x))
      assert.equal(x.powerMin, undefined)
    }
  })

  it("FC: desde el umbral; sin umbral usa 90 % de la máxima; la última zona llega a la FC máx.", () => {
    const a = defaultZoneTemplate("run", { hrThreshold: 170, hrMax: 190 }, 5)
    assert.equal(a[0]!.hrMin, 85)
    assert.equal(a[4]!.hrMax, 190)
    for (let i = 1; i < 5; i++) assert.equal(a[i]!.hrMin, a[i - 1]!.hrMax! + 1)
    const b = defaultZoneTemplate("run", { hrMax: 200 }, 5) // umbral = 180
    assert.equal(b[0]!.hrMin, 90)
    assert.equal(b[1]!.hrMin, Math.round(0.85 * 180) + 1)
    const c = defaultZoneTemplate("run", { hrThreshold: 170 }, 5) // sin máx.: techo 110 % del umbral
    assert.equal(c[4]!.hrMax, 187)
  })

  it("combina FC y ritmo/potencia cuando hay ambos", () => {
    const z = defaultZoneTemplate("bike", { ftp: 250, hrThreshold: 165 })
    assert.ok(z.every((x) => x.powerMin !== undefined && x.hrMin !== undefined))
  })

  it("sin datos útiles para la disciplina lanza ZoneTemplateError", () => {
    assert.throws(() => defaultZoneTemplate("bike", {}), ZoneTemplateError)
    assert.throws(() => defaultZoneTemplate("run", { ftp: 250 }), ZoneTemplateError)
    assert.throws(() => defaultZoneTemplate("swim", { thresholdPaceSecondsPerKm: 300 }), ZoneTemplateError)
    assert.throws(() => defaultZoneTemplate("run", { hrThreshold: 0 }), ZoneTemplateError)
  })

  it("rechaza referencias fuera de rango (extremos que romperían zones.set)", () => {
    assert.throws(() => defaultZoneTemplate("run", { thresholdPaceSecondsPerKm: 2500 }), ZoneTemplateError)
    assert.throws(() => defaultZoneTemplate("run", { thresholdPaceSecondsPerKm: 119 }), ZoneTemplateError)
    assert.throws(() => defaultZoneTemplate("swim", { cssSecondsPer100m: 1000 }), ZoneTemplateError)
    assert.throws(() => defaultZoneTemplate("swim", { cssSecondsPer100m: 39 }), ZoneTemplateError)
    assert.throws(() => defaultZoneTemplate("bike", { ftp: 1501 }), ZoneTemplateError)
    assert.throws(() => defaultZoneTemplate("run", { hrThreshold: 260 }), ZoneTemplateError)
    assert.throws(() => defaultZoneTemplate("run", { hrMax: 236 }), ZoneTemplateError)
    assert.doesNotThrow(() => defaultZoneTemplate("bike", { ftp: 1500 }))
  })

  it("10 zonas: Z1–Z7 como en 8 y zonas 9 y 10 por encima, etiquetadas", () => {
    const z10 = defaultZoneTemplate("run", { thresholdPaceSecondsPerKm: 300 }, 10)
    assert.deepEqual(z10.map((x) => x.zone), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    assert.ok(z10.every((x) => typeof x.label === "string" && x.label.length > 0))
    const z8 = defaultZoneTemplate("run", { thresholdPaceSecondsPerKm: 300 }, 8)
    for (let i = 0; i < 7; i++) assert.equal(z10[i]!.paceMax, z8[i]!.paceMax)
    assert.ok(z10[9]!.paceMax! < z10[8]!.paceMin!)
  })

  it("sin traslape ni rangos invertidos para todos los extremos de referencia aceptados", () => {
    const hr = [REFERENCE_HR_RANGE[0], 120, 170, REFERENCE_HR_RANGE[1]]
    const check = (z: AthleteZone[], keys: [keyof AthleteZone, keyof AthleteZone], desc: boolean, ctx: string) => {
      for (let i = 0; i < z.length; i++) {
        const lo = z[i]![keys[0]] as number
        const hi = z[i]![keys[1]] as number
        assert.ok(lo <= hi, `${ctx} zona ${i + 1}: ${lo} > ${hi}`)
        if (i > 0) {
          const prev = z[i - 1]!
          if (desc) assert.ok(hi < (prev[keys[0]] as number), `${ctx} zona ${i + 1} traslapa con la anterior`)
          else assert.ok(lo > (prev[keys[1]] as number), `${ctx} zona ${i + 1} traslapa con la anterior`)
        }
      }
    }
    for (const n of COUNTS) {
      for (const h of hr) {
        for (const [d, ref, limit] of [
          ["run", { thresholdPaceSecondsPerKm: REFERENCE_THRESHOLD_PACE_RANGE[0], hrThreshold: h }, 3600],
          ["run", { thresholdPaceSecondsPerKm: REFERENCE_THRESHOLD_PACE_RANGE[1], hrMax: h }, 3600],
          ["swim", { cssSecondsPer100m: REFERENCE_CSS_RANGE[0], hrThreshold: h }, 1200],
          ["swim", { cssSecondsPer100m: REFERENCE_CSS_RANGE[1], hrMax: h }, 1200],
          ["bike", { ftp: REFERENCE_FTP_RANGE[0], hrThreshold: h }, 0],
          ["bike", { ftp: REFERENCE_FTP_RANGE[1], hrMax: h }, 0],
        ] as const) {
          const ctx = `${d} ${JSON.stringify(ref)} n=${n}`
          const z = defaultZoneTemplate(d, ref, n)
          assert.equal(z.length, n)
          if (d !== "bike") {
            check(z, ["paceMin", "paceMax"], true, ctx)
            assert.ok(z.every((x) => x.paceMin! >= 10 && x.paceMax! <= limit), ctx)
          } else {
            check(z, ["powerMin", "powerMax"], false, ctx)
            assert.ok(z.every((x) => x.powerMax! <= 3000), ctx)
          }
          check(z, ["hrMin", "hrMax"], false, ctx)
          assert.ok(z.every((x) => x.hrMax! <= 260 && x.hrMin! >= 20), ctx)
        }
      }
    }
  })

  it("rechaza un número de zonas no soportado", () => {
    assert.throws(() => defaultZoneTemplate("run", { hrMax: 190 }, 9 as never), ZoneTemplateError)
  })

  it("las zonas generadas sirven a estimate (ritmo de la zona, no estimado)", () => {
    const zones = defaultZoneTemplate("run", { thresholdPaceSecondsPerKm: 300 })
    const e = estimate(
      { v: 2, format: "endurance", discipline: "run", steps: [{ type: "step", id: "00000000-0000-4000-8000-000000000001", phase: "main", measure: { kind: "distance", meters: 1000 }, target: { zone: 5 } }] },
      zones,
    )
    assert.equal(e.estimated, false)
    assert.ok(e.durationSeconds > 250 && e.durationSeconds < 350)
  })
})
