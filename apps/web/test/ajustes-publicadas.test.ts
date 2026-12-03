import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { TemplateItem } from "../src/app/(app)/teams/[teamId]/coach/biblioteca/logic"
import { groupByLevel, publishedItems, publishedStatus, unpublishWarning, usageSummary } from "../src/app/(app)/teams/[teamId]/coach/ajustes/publicadas/logic"

const it_ = (id: string, level: TemplateItem["level"], name: string, published = true): TemplateItem => ({
  id, level, name, disciplines: [], phase: null, weeks: null, minutes: null, levelText: null, published, updatedAt: "2026-01-01",
})

describe("ajustes · plantillas publicadas", () => {
  it("filtra publicadas y ordena meso, semana, sesión", () => {
    const out = publishedItems([it_("1", "session", "B"), it_("2", "meso", "Z"), it_("3", "week", "A"), it_("4", "meso", "A"), it_("5", "meso", "X", false)])
    assert.deepEqual(out.map((i) => i.id), ["4", "2", "3", "1"])
  })
  it("agrupa por nivel omitiendo vacíos", () => {
    const g = groupByLevel([it_("1", "session", "B"), it_("2", "meso", "A")])
    assert.deepEqual(g.map((x) => x.level), ["meso", "session"])
  })
  it("estado de la tarjeta", () => {
    assert.deepEqual(publishedStatus(0), { configured: false, text: "Ninguna publicada" })
    assert.equal(publishedStatus(1).text, "1 publicada")
    assert.equal(publishedStatus(6).text, "6 publicadas")
  })
  it("resumen de uso y aviso de despublicar", () => {
    assert.equal(usageSummary(undefined), "")
    assert.match(usageSummary({ totalAthletes: 0, athletes: [] }), /Nadie la usa/)
    assert.match(usageSummary({ totalAthletes: 2, athletes: [] }), /2 atletas tienen una copia activa/)
    assert.match(unpublishWarning("Base", { totalAthletes: 1, athletes: [] }), /Hoy 1 atleta la usa/)
    assert.doesNotMatch(unpublishWarning("Base", null), /Hoy/)
  })
})
