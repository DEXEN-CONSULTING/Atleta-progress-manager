import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { defaultZoneTemplate } from "@atleta/endurance"
import {
  applyTemplate, clockText, draftsToZones, hasErrors, initialZoneCount, manualKey, parseClock, parseReference, pruneManual,
  referenceToDraft, scaleSegments, zonesToDrafts, type ManualKey,
} from "../src/lib/zones-table"

describe("zones-table", () => {
  it("parsea y formatea mm:ss", () => {
    assert.equal(parseClock("4:30"), 270)
    assert.equal(parseClock("1:05"), 65)
    assert.equal(parseClock("270"), 270)
    assert.equal(parseClock("4:75"), null)
    assert.equal(parseClock("0:00"), null)
    assert.equal(parseClock("abc"), null)
    assert.equal(parseClock(""), null)
    assert.equal(clockText(270), "4:30")
    assert.equal(clockText(59.6), "1:00")
    assert.equal(clockText(undefined), "")
  })

  it("referencia: borrador y validación", () => {
    assert.deepEqual(referenceToDraft("run", { thresholdPaceSecondsPerKm: 270, hrMax: 190 }), { thresholdPaceSecondsPerKm: "4:30", hrMax: "190", hrThreshold: "" })
    const ok = parseReference("run", { thresholdPaceSecondsPerKm: "4:30", hrMax: "190", hrThreshold: "" })
    assert.deepEqual(ok.reference, { thresholdPaceSecondsPerKm: 270, hrMax: 190 })
    assert.deepEqual(ok.errors, {})
    const bad = parseReference("bike", { ftp: "doscientos", hrMax: "170", hrThreshold: "180" })
    assert.ok(bad.errors.ftp)
    assert.ok(bad.errors.hrThreshold)
  })

  it("la plantilla pasa a borradores y vuelve igual a zonas válidas", () => {
    const template = defaultZoneTemplate("run", { thresholdPaceSecondsPerKm: 270, hrMax: 190 }, 8)
    const drafts = zonesToDrafts(template)
    const { zones, errors } = draftsToZones("run", drafts)
    assert.equal(hasErrors(errors), false)
    assert.equal(zones!.length, 8)
    assert.deepEqual(zones!.map((z) => z.zone), [1, 2, 3, 4, 5, 6, 7, 8])
    for (const [i, z] of zones!.entries()) {
      assert.equal(z.hrMin, template[i]!.hrMin === undefined ? undefined : Math.round(template[i]!.hrMin!))
    }
  })

  it("valida rangos: orden, texto y topes", () => {
    const drafts = zonesToDrafts([
      { zone: 1, paceMin: 300, paceMax: 360 },
      { zone: 2, paceMin: 400, paceMax: 330 },
      { zone: 3, hrMin: 100, hrMax: 300 },
      { zone: 4 },
    ])
    drafts[0]!.fields.hrMin = "ciento"
    const { zones, errors } = draftsToZones("run", drafts)
    assert.equal(zones, null)
    assert.ok(errors[0]!.hrMin)
    assert.ok(errors[1]!.paceMin)
    assert.ok(errors[2]!.hrMax)
    assert.ok(errors[3]!.row)
  })

  it("conserva etiqueta y RPE de la zona", () => {
    const drafts = zonesToDrafts([{ zone: 1, hrMin: 100, hrMax: 120, label: "Recuperación", rpeMin: 1, rpeMax: 2 }])
    const { zones } = draftsToZones("run", drafts)
    assert.deepEqual(zones, [{ zone: 1, hrMin: 100, hrMax: 120, label: "Recuperación", rpeMin: 1, rpeMax: 2 }])
  })

  it("recalcular conserva las celdas manuales y reemplaza el resto", () => {
    const before = zonesToDrafts(defaultZoneTemplate("bike", { ftp: 200 }, 8))
    before[2]!.fields.powerMin = "123"
    const manual = new Set<ManualKey>([manualKey(3, "powerMin")])
    const after = applyTemplate(before, defaultZoneTemplate("bike", { ftp: 300 }, 8), manual)
    assert.equal(after[2]!.fields.powerMin, "123")
    assert.notEqual(after[2]!.fields.powerMax, before[2]!.fields.powerMax)
    assert.equal(after[0]!.fields.powerMax, zonesToDrafts(defaultZoneTemplate("bike", { ftp: 300 }, 8))[0]!.fields.powerMax)
  })

  it("cambiar el número de zonas recorta y poda las marcas", () => {
    const before = zonesToDrafts(defaultZoneTemplate("swim", { cssSecondsPer100m: 100 }, 8))
    const manual = new Set<ManualKey>([manualKey(7, "paceMin"), manualKey(2, "paceMin")])
    const after = applyTemplate(before, defaultZoneTemplate("swim", { cssSecondsPer100m: 100 }, 5), manual)
    assert.equal(after.length, 5)
    assert.deepEqual([...pruneManual(manual, 5)], [manualKey(2, "paceMin")])
  })

  it("número de zonas inicial", () => {
    assert.equal(initialZoneCount(null), 8)
    assert.equal(initialZoneCount({ length: 5 }), 5)
    assert.equal(initialZoneCount({ length: 6 }), 8)
  })

  it("barra a escala: fracciones suman 1 y respetan el ancho", () => {
    const power = scaleSegments("bike", defaultZoneTemplate("bike", { ftp: 250 }, 7))!
    assert.equal(power.length, 7)
    assert.ok(Math.abs(power.reduce((s, x) => s + x.fraction, 0) - 1) < 1e-9)
    const pace = scaleSegments("swim", defaultZoneTemplate("swim", { cssSecondsPer100m: 100 }, 5))!
    assert.equal(pace.length, 5)
    assert.ok(pace.every((s) => s.fraction > 0))
    assert.equal(scaleSegments("run", []), null)
    // Un ancho conocido: potencia 0–100 y 100–300 → 1/3 y 2/3
    const two = scaleSegments("bike", [{ zone: 1, powerMin: 0, powerMax: 100 }, { zone: 2, powerMin: 100, powerMax: 300 }])!
    assert.ok(Math.abs(two[0]!.fraction - 1 / 3) < 1e-9)
  })
})
