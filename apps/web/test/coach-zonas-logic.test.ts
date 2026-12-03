import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  buildZoneRows, formatReference, isStaleZoneCount, sortTeamZones, staleMessage, teamZonesSummary, versionNumber, zoneLimits,
} from "../src/app/(app)/teams/[teamId]/coach/atletas/[athleteId]/tabs/zonas-logic"

const bike = { discipline: "bike" as const, effectiveFrom: "2026-03-01", reference: { ftp: 250 }, zones: [
  { zone: 1, powerMin: 0, powerMax: 137 }, { zone: 2, powerMin: 138, powerMax: 187 }, { zone: 3, powerMin: 188, powerMax: 225 },
  { zone: 4, powerMin: 226, powerMax: 262 }, { zone: 5, powerMin: 263 },
] }
const swim = { discipline: "swim" as const, effectiveFrom: "2026-01-01", reference: { cssSecondsPer100m: 95 }, zones: [{ zone: 1, paceMin: 110, paceMax: 130 }, { zone: 2, paceMin: 90, paceMax: 110 }] }
const list = { current: [swim, bike], history: [
  { discipline: "bike" as const, effectiveFrom: "2025-10-01" }, { discipline: "bike" as const, effectiveFrom: "2026-03-01" }, { discipline: "swim" as const, effectiveFrom: "2026-01-01" },
] }

describe("expediente · zonas", () => {
  it("formatea referencias sin inventar", () => {
    assert.deepEqual(formatReference("bike", { ftp: 250 }), { name: "FTP", value: "250 W" })
    assert.deepEqual(formatReference("swim", { cssSecondsPer100m: 95 }), { name: "CSS", value: "1:35/100 m" })
    assert.deepEqual(formatReference("run", { thresholdPaceSecondsPerKm: 270 }), { name: "Ritmo umbral", value: "4:30/km" })
    assert.equal(formatReference("run", { ftp: 250 }), null)
    assert.equal(formatReference("run", null), null)
  })
  it("zona vieja = nº distinto al del modelo", () => {
    assert.equal(isStaleZoneCount(5, 7), true)
    assert.equal(isStaleZoneCount(5, 5), false)
    assert.equal(isStaleZoneCount(5, null), false)
  })
  it("versión según historial", () => {
    assert.equal(versionNumber(list.history, "bike", "2026-03-01"), 2)
    assert.equal(versionNumber(list.history, "swim", "2026-01-01"), 1)
    assert.equal(versionNumber(list.history, "run", "2026-01-01"), null)
  })
  it("filas ordenadas, con límites y marca de viejas", () => {
    const rows = buildZoneRows(list, 5)
    assert.deepEqual(rows.map((r) => r.discipline), ["swim", "bike"])
    assert.equal(rows[0]!.stale, true)
    assert.equal(rows[1]!.stale, false)
    assert.equal(rows[1]!.thresholds[4]!.text, "≥ 263 W")
    assert.equal(rows[0]!.thresholds[0]!.text, "1:50–2:10/100 m")
    assert.equal(rows[1]!.unit, "W")
    assert.equal(rows[1]!.version, 2)
  })
  it("límites vacíos y mensaje", () => {
    assert.deepEqual(zoneLimits("run", [{ zone: 1 }]), [{ min: undefined, max: undefined }])
    assert.match(staleMessage(buildZoneRows(list, 5), 5) ?? "", /Natación \(2\)/)
    assert.equal(staleMessage(buildZoneRows(list, 5).slice(1), 5), null)
    assert.equal(buildZoneRows({ current: [], history: [] }, 5).length, 0)
  })
  it("equipo: por actualizar primero y resumen", () => {
    const a = [{ athleteId: "1", name: "Zoe" }, { athleteId: "2", name: "Ana" }, { athleteId: "3", name: "Bea" }]
    assert.deepEqual(sortTeamZones(a, new Set(["3"])).map((x) => x.name), ["Bea", "Ana", "Zoe"])
    assert.equal(teamZonesSummary(0, 0), "Aún no hay atletas en el equipo.")
    assert.match(teamZonesSummary(3, 0), /al día/)
    assert.equal(teamZonesSummary(3, 1), "1 de 3 atletas por actualizar.")
  })
})
