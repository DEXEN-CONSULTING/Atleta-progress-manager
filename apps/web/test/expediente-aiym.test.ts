import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { buildAiymInput, emptyAiymForm, missingForCriteria, parseAiymValue, previewRows } from "../src/app/(app)/teams/[teamId]/coach/atletas/[athleteId]/tabs/aiym-logic"

describe("expediente · zonas AIYM", () => {
  it("parsea ritmo m:ss o segundos y números", () => {
    assert.equal(parseAiymValue("4:30", true), 270)
    assert.equal(parseAiymValue("270", true), 270)
    assert.equal(parseAiymValue("250", false), 250)
    assert.equal(parseAiymValue("abc", true), null)
    assert.equal(parseAiymValue("0", false), null)
  })

  it("arma la entrada de ciclismo con FC, potencia, máxima y criterios", () => {
    const f = emptyAiymForm()
    f.hr = { z2: "130", z4: "150", z6: "170" }
    f.main = { z2: "150", z4: "220", z6: "300" }
    f.max = "1000"
    f.z7z8 = "reserve"
    f.z9z10 = "max"
    const r = buildAiymInput("bike", f)
    assert.equal(r.error, null)
    assert.deepEqual(r.input, {
      discipline: "bike",
      hr: { z2: 130, z4: 150, z6: 170 },
      main: { z2: 150, z4: 220, z6: 300 },
      max: 1000,
      criteria: { z7z8: "reserve", z9z10: "max" },
    })
  })

  it("carrera: el ritmo se captura como m:ss", () => {
    const f = emptyAiymForm()
    f.main = { z2: "6:00", z4: "5:00", z6: "4:10" }
    assert.deepEqual(buildAiymInput("run", f).input, { discipline: "run", main: { z2: 360, z4: 300, z6: 250 } })
  })

  it("errores claros: grupo incompleto o vacío", () => {
    const f = emptyAiymForm()
    assert.match(buildAiymInput("run", f).error!, /Captura Z2, Z4 y Z6/)
    f.hr = { z2: "130", z4: "", z6: "170" }
    assert.match(buildAiymInput("run", f).error!, /FC: completa Z2, Z4 y Z6/)
    f.hr = { z2: "130", z4: "150", z6: "170" }
    f.max = "x"
    assert.match(buildAiymInput("run", f).error!, /máxima inválido/)
  })

  it("avisa qué dato falta para los criterios elegidos", () => {
    const f = emptyAiymForm()
    f.z7z8 = "mark1min"
    f.z9z10 = "reserve"
    assert.deepEqual(missingForCriteria(f), ["marca o potencia de 1 min", "velocidad o potencia máxima"])
    f.oneMin = "500"
    f.max = "900"
    assert.deepEqual(missingForCriteria(f), [])
    f.z7z8 = "vam"
    f.z9z10 = ""
    assert.deepEqual(missingForCriteria(emptyAiymForm()), [])
  })

  it("filas de vista previa: potencia en W, ritmo m:ss, RPE y guiones", () => {
    const bike = previewRows("bike", [{ zone: 4, label: "Tempo", hrMin: 146, hrMax: 155, powerMin: 213, powerMax: 227, rpeMin: 7, rpeMax: 7 }, { zone: 7, powerMin: 310, powerMax: 321 }])
    assert.deepEqual(bike[0], { zone: 4, label: "Tempo", hr: "146–155", main: "213–227 W", rpe: "7" })
    assert.deepEqual(bike[1], { zone: 7, label: "", hr: "—", main: "310–321 W", rpe: "—" })
    const run = previewRows("run", [{ zone: 2, paceMin: 350, paceMax: 371, rpeMin: 3, rpeMax: 4 }])
    assert.equal(run[0]!.main, "5:50–6:11")
    assert.equal(run[0]!.rpe, "3–4")
  })
})
