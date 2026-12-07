import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import { aiymInputBaseSchema, buildAiymZoneSet } from "../../src/services/athlete-zones-aiym"
import { athleteZonesInputSchema } from "../../src/services/athlete-zones-schema"

const bike = { discipline: "bike" as const, hr: { z2: 130, z4: 150, z6: 170 }, main: { z2: 150, z4: 220, z6: 300 }, max: 1000, criteria: { z7z8: "reserve", z9z10: "max" } }

describe("buildAiymZoneSet", () => {
  it("genera 10 zonas válidas para el esquema de zonas del atleta", () => {
    const r = buildAiymZoneSet(aiymInputBaseSchema.parse(bike))
    assert.equal(r.zoneCount, 10)
    assert.equal(athleteZonesInputSchema.safeParse({ discipline: "bike", zones: r.zones }).success, true)
  })

  it("natación y carrera en ritmo pasan la validación de topes", () => {
    for (const d of ["swim", "run"] as const) {
      const main = d === "swim" ? { z2: 120, z4: 105, z6: 95 } : { z2: 360, z4: 300, z6: 250 }
      const r = buildAiymZoneSet(aiymInputBaseSchema.parse({ discipline: d, main }))
      assert.equal(r.zoneCount, 6)
      assert.ok(r.warnings.length > 0)
      assert.equal(athleteZonesInputSchema.safeParse({ discipline: d, zones: r.zones }).success, true)
    }
  })

  it("la FC máxima opcional va a la referencia", () => {
    const r = buildAiymZoneSet(aiymInputBaseSchema.parse({ ...bike, hrMax: 190 }))
    assert.deepEqual(r.reference, { hrMax: 190 })
  })

  it("entradas inválidas salen como BAD_REQUEST con mensaje claro", () => {
    assert.throws(
      () => buildAiymZoneSet(aiymInputBaseSchema.parse({ ...bike, main: { z2: 300, z4: 220, z6: 150 } })),
      (e) => e instanceof TRPCError && e.code === "BAD_REQUEST" && /Z2 < Z4 < Z6/.test(e.message),
    )
  })

  it("el esquema rechaza campos desconocidos y criterios inexistentes", () => {
    assert.equal(aiymInputBaseSchema.safeParse({ ...bike, extra: 1 }).success, false)
    assert.equal(aiymInputBaseSchema.safeParse({ ...bike, criteria: { z7z8: "otro" } }).success, false)
  })
})
