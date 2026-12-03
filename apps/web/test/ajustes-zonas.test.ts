import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { describeVersions, formatScore, impactSummary, plural, scoreRows, zoneOptions } from "../src/app/(app)/teams/[teamId]/coach/ajustes/zonas/logic"

const ath = { athleteId: "a", name: "Ana", versions: [{ discipline: "swim" as const, effectiveFrom: "2026-01-01", zoneCount: 5 }, { discipline: "run" as const, effectiveFrom: "2026-01-01", zoneCount: 1 }] }

describe("ajustes · zonas", () => {
  it("marca la opción vigente", () => {
    assert.deepEqual(zoneOptions([5, 7, 8], 7), [{ count: 5, current: false }, { count: 7, current: true }, { count: 8, current: false }])
  })
  it("plural y descripciones", () => {
    assert.equal(plural(1, "zona", "zonas"), "1 zona")
    assert.equal(describeVersions(ath), "Natación: 5 zonas · Carrera: 1 zona")
  })
  it("resumen de impacto", () => {
    assert.match(impactSummary([], 7), /Ningún atleta/)
    assert.match(impactSummary([ath], 7), /^1 atleta tiene/)
    assert.match(impactSummary([ath, ath], 7), /^2 atletas tienen/)
  })
  it("filas de puntajes", () => {
    assert.deepEqual(scoreRows([1, 2.5]), [{ zone: 1, score: 1 }, { zone: 2, score: 2.5 }])
    assert.deepEqual(scoreRows(null), [])
    assert.equal(formatScore(1.5), "1.5")
  })
})
