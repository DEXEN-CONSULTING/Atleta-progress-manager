import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { formatEffectiveFrom, isSectionKey, loadStatus, zonesStatus } from "../src/app/(app)/teams/[teamId]/coach/ajustes/status"

describe("ajustes del equipo · estado", () => {
  it("sin modelo se muestra sRPE", () => {
    assert.deepEqual(loadStatus(null), { configured: false, text: "Sin modelo (sRPE)" })
    assert.equal(zonesStatus(undefined).configured, false)
  })

  it("con modelo muestra la vigencia y el nº de zonas", () => {
    const m = { zoneCount: 8, effectiveFrom: "2026-11-03" }
    assert.equal(loadStatus(m).text, "Versión vigente desde 3 nov 2026")
    assert.equal(zonesStatus(m).text, "Versión vigente desde 3 nov 2026, 8 zonas")
    assert.equal(zonesStatus({ zoneCount: 1, effectiveFrom: "2026-01-31" }).text.endsWith("1 zona"), true)
  })

  it("la fecha no se corre por zona horaria y tolera formatos raros", () => {
    assert.equal(formatEffectiveFrom("2026-01-01"), "1 ene 2026")
    assert.equal(formatEffectiveFrom("raro"), "raro")
  })

  it("valida la sección", () => {
    assert.equal(isSectionKey("zonas"), true)
    assert.equal(isSectionKey("x"), false)
  })
})
