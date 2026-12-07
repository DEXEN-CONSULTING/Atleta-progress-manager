import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  attributesFromColumns,
  distanceLabel,
  distancesForSport,
  emptyTemplateAttributes,
  hasTemplateAttributes,
  isTemplateDistance,
  summarizeTemplateAttributes,
  TEMPLATE_CONTENT_TAGS,
  TEMPLATE_DISTANCES,
  TEMPLATE_LEVELS,
  TEMPLATE_SPORTS,
} from "../src"

describe("catálogo de atributos de plantilla", () => {
  it("valores únicos y los de AIYM presentes", () => {
    for (const list of [TEMPLATE_SPORTS, TEMPLATE_LEVELS, TEMPLATE_CONTENT_TAGS, TEMPLATE_DISTANCES.map((d) => d.value)]) {
      assert.equal(new Set(list).size, list.length)
    }
    assert.deepEqual([...TEMPLATE_LEVELS], ["EI", "EN", "N2", "N1", "A2", "A1", "B2", "B1", "IN", "SE"])
    assert.ok(TEMPLATE_SPORTS.includes("hyrox"))
    for (const c of ["SSP", "SPR", "OLI", "MIM", "IMN", "MPT", "BSSP", "BSPR", "BOLI", "BMIM", "BIMN", "5K", "10K", "21K", "42K"]) assert.ok(isTemplateDistance(c), c)
    assert.equal(TEMPLATE_CONTENT_TAGS.filter((t) => /^Z\d+$/.test(t)).length, 10)
  })

  it("distancias por deporte y etiquetas", () => {
    assert.deepEqual(distancesForSport("run").map((d) => d.value), ["5K", "10K", "21K", "42K"])
    assert.equal(distancesForSport(null).length, TEMPLATE_DISTANCES.length)
    assert.equal(distanceLabel("10K"), "10 km")
    assert.equal(distanceLabel("XYZ"), "XYZ")
  })

  it("columnas a atributos y resumen", () => {
    const a = attributesFromColumns({ sport: "triathlon", distance: "SPR", levelSwim: "N1", levelBike: null, levelRun: "A2", contentTags: ["Z2", "T1"] })
    assert.equal(hasTemplateAttributes(a), true)
    assert.deepEqual(summarizeTemplateAttributes(a), ["Triatlón", "Sprint", "Nat N1", "Carr A2", "Z2, T1"])
    assert.equal(hasTemplateAttributes(emptyTemplateAttributes()), false)
  })
})
