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

import {
  buildProposalRows, buildTestRows, describeZonesError, editZone, parseEditValue, zonesChanged, zonesEditError,
} from "../src/app/(app)/teams/[teamId]/coach/atletas/[athleteId]/tabs/zonas-logic"

describe("tests → zonas (T4.3)", () => {
  const t = (o: Record<string, unknown>) => ({ id: "t", discipline: "bike", kind: "ftp" as const, testDate: "2027-03-10", status: "done" as const, result: { ftp: 260 }, zoneSetId: null, ...o })
  it("lista solo tests hechos con zonas, recientes primero, y marca los confirmados", () => {
    const rows = buildTestRows([
      t({ id: "a", testDate: "2027-01-01" }),
      t({ id: "b", testDate: "2027-05-01", zoneSetId: "z" }),
      t({ id: "c", status: "planned" }),
      t({ id: "d", discipline: "strength" }),
      t({ id: "e", kind: "other", result: { hrMax: 190 } }),
    ])
    assert.deepEqual(rows.map((r) => r.id), ["b", "e", "a"])
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
    assert.equal(byId.a?.canPropose, true)
    assert.equal(byId.a?.value, "260 W")
    assert.equal(byId.b?.confirmed, true)
    assert.equal(byId.b?.canPropose, false)
    assert.equal(byId.e?.canPropose, false)
  })
  it("filas actual → nuevo", () => {
    const rows = buildProposalRows({
      discipline: "bike",
      current: { zones: [{ zone: 1, powerMin: 0, powerMax: 130 }] },
      proposed: [{ zone: 1, label: "Recuperación", powerMin: 0, powerMax: 143 }, { zone: 2, powerMin: 144, powerMax: 195 }],
    })
    assert.deepEqual(rows[0], { zone: 1, label: "Recuperación", current: "0–130 W", next: "0–143 W" })
    assert.equal(rows[1]?.current, null)
    assert.equal(rows[1]?.label, "Z2")
  })
  it("edición: parsea ritmo y watts, ignora inválidos y no muta", () => {
    assert.equal(parseEditValue("4:30", true), 270)
    assert.equal(parseEditValue("4:30", false), null)
    assert.equal(parseEditValue("abc", false), null)
    const zs = [{ zone: 1, powerMin: 0, powerMax: 143 }]
    const next = editZone("bike", zs, 1, "max", "150")
    assert.equal(next[0]?.powerMax, 150)
    assert.equal(zs[0]?.powerMax, 143)
    assert.equal(editZone("bike", zs, 1, "max", "x")[0]?.powerMax, 143)
    assert.equal(editZone("run", [{ zone: 1, paceMin: 200, paceMax: 300 }], 1, "min", "3:30")[0]?.paceMin, 210)
    assert.equal(zonesChanged(zs, next), true)
    assert.equal(zonesChanged(zs, [...zs]), false)
  })
  it("valida mínimo ≤ máximo", () => {
    assert.ok(zonesEditError("bike", [{ zone: 2, powerMin: 200, powerMax: 100 }]))
    assert.equal(zonesEditError("bike", [{ zone: 2, powerMin: 100, powerMax: 200 }]), null)
  })
  it("mensajes de error", () => {
    assert.match(describeZonesError({ data: { code: "CONFLICT" } }), /ya se confirmaron/)
    assert.equal(describeZonesError(new Error("x")), "x")
  })
})

import { OLD_ZONES_WEEKS, isOldZones, oldZonesMessage, zoneAgeWeeks } from "../src/app/(app)/teams/[teamId]/coach/atletas/[athleteId]/tabs/zonas-logic"

describe("zonas viejas por antigüedad (V39)", () => {
  it("edad en semanas enteras y umbral estricto de 8", () => {
    assert.equal(OLD_ZONES_WEEKS, 8)
    assert.equal(zoneAgeWeeks("2026-01-01", "2026-01-15"), 2)
    assert.equal(zoneAgeWeeks("2026-01-01T10:00:00Z", "2026-01-08"), 1)
    assert.equal(zoneAgeWeeks("basura", "2026-01-08"), null)
    assert.equal(isOldZones("2026-01-01", "2026-02-26"), false) // 56 días = 8 semanas justas
    assert.equal(isOldZones("2026-01-01", "2026-02-27"), true)
    assert.equal(isOldZones("x", "2026-02-27"), false)
  })
  it("buildZoneRows marca old solo con today y el mensaje lista disciplinas", () => {
    assert.equal(buildZoneRows(list, null)[0].old, false)
    const rows = buildZoneRows(list, null, "2026-04-01")
    const s = rows.find((r) => r.discipline === "swim")!
    const b = rows.find((r) => r.discipline === "bike")!
    assert.equal(s.old, true)
    assert.equal(b.old, false)
    assert.match(oldZonesMessage(rows) ?? "", /Natación/)
    assert.equal(oldZonesMessage([b]), null)
  })
  it("resumen de equipo incluye zonas viejas", () => {
    assert.match(teamZonesSummary(5, 0, 2), /2 con zonas viejas/)
    assert.equal(teamZonesSummary(5, 0, 0), "Todas las zonas están al día con el modelo del equipo.")
  })
})
