import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { checkDraft, draftFromModel, emptyDraft, isDirty, parseNumber, previewEco, setZoneCount, zoneContributions } from "../src/app/(app)/teams/[teamId]/coach/ajustes/carga/logic"

const filled = () => ({
  zoneCount: 5 as const,
  scores: ["1", "2", "3", "4", "5"],
  factors: { swim: "1", bike: "0,5", run: "1" },
  effectiveFrom: "2026-12-03",
})

describe("ajustes · carga ECOs", () => {
  it("borrador vacío no trae valores y no es válido", () => {
    const d = emptyDraft(7, "2026-12-03")
    assert.equal(d.scores.length, 7)
    assert.ok(d.scores.every((s) => s === ""))
    const c = checkDraft(d)
    assert.equal(c.model, null)
    assert.equal(c.issues.length, 7 + 3)
  })

  it("borrador completo produce modelo válido (coma decimal)", () => {
    const c = checkDraft(filled())
    assert.deepEqual(c.issues, [])
    assert.equal(c.model?.disciplineFactors.bike, 0.5)
    assert.equal(c.model?.method, "eco")
  })

  it("usa validateLoadModel: decrecientes y fuera de rango", () => {
    const c = checkDraft({ ...filled(), scores: ["1", "2", "1", "4", "60"] })
    assert.equal(c.model, null)
    assert.deepEqual(c.issues.map((i) => i.path).sort(), ["zoneScores.2", "zoneScores.4"])
    assert.equal(checkDraft({ ...filled(), factors: { swim: "3", bike: "1", run: "1" } }).issues[0]?.path, "disciplineFactors.swim")
  })

  it("fecha inválida", () => {
    assert.equal(checkDraft({ ...filled(), effectiveFrom: "" }).issues[0]?.path, "effectiveFrom")
  })

  it("cambiar nº de zonas conserva lo capturado", () => {
    const d = setZoneCount(filled(), 7)
    assert.deepEqual(d.scores, ["1", "2", "3", "4", "5", "", ""])
    assert.equal(setZoneCount(d, 5).scores.length, 5)
  })

  it("vista previa en vivo con eco()", () => {
    const minutes = ["10", "30", "10", "0", "0"]
    const r = previewEco(filled(), "run", minutes)
    assert.equal(r?.total, 10 * 1 + 30 * 2 + 10 * 3)
    assert.equal(previewEco(filled(), "bike", minutes)?.total, (10 + 60 + 30) * 0.5)
    assert.equal(previewEco(emptyDraft(5, "2026-12-03"), "run", minutes), null)
    assert.deepEqual(zoneContributions(filled(), "run", minutes), [10, 60, 30, 0, 0])
  })

  it("dirty y parseNumber", () => {
    const model = checkDraft(filled()).model!
    const base = draftFromModel(model, "2026-12-03")
    assert.equal(isDirty(base, base), false)
    assert.equal(isDirty({ ...base, scores: ["1", "2", "3", "4", "6"] }, base), true)
    assert.equal(isDirty({ ...base, effectiveFrom: "2027-01-01" }, base), true)
    assert.equal(parseNumber(" "), null)
    assert.equal(parseNumber("abc"), null)
  })
})
