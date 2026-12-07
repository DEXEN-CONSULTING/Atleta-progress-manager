import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { eventModalityEnum } from "@atleta/db/schema"
import { TEMPLATE_SPORTS } from "@atleta/endurance"
import { planCreateInputSchema, planUpdateInputSchema } from "../../src/services/training-plan-input"
import {
  attributeConditions,
  attributesToColumns,
  hasAttributeChanges,
  hasAttributeFilters,
  templateAttributeFilterSchema,
  templateAttributesInputSchema,
} from "../../src/services/template-attributes"

const TEAM = "11111111-1111-4111-8111-111111111111"
const PLAN = "22222222-2222-4222-8222-222222222222"

describe("atributos de plantilla: catálogo y BD", () => {
  it("los deportes del catálogo son exactamente los del enum event_modality (incluye hyrox)", () => {
    assert.deepEqual([...TEMPLATE_SPORTS].sort(), [...eventModalityEnum.enumValues].sort())
    assert.ok(eventModalityEnum.enumValues.includes("hyrox"))
  })
})

describe("templateAttributesInputSchema", () => {
  it("acepta valores del catálogo y rechaza los que no están", () => {
    assert.ok(templateAttributesInputSchema.safeParse({ sport: "triathlon", distance: "SPR", levels: { swim: "N1", run: null }, content: ["Z2", "T1"] }).success)
    assert.ok(templateAttributesInputSchema.safeParse({ sport: "hyrox", distance: "42K" }).success)
    for (const bad of [{ sport: "futbol" }, { distance: "7K" }, { levels: { swim: "X9" } }, { levels: { row: "N1" } }, { content: ["Z11"] }, { extra: 1 }]) {
      assert.equal(templateAttributesInputSchema.safeParse(bad).success, false, JSON.stringify(bad))
    }
  })

  it("attributesToColumns solo escribe lo enviado; null borra; el contenido va sin repetidos y en orden de catálogo", () => {
    assert.deepEqual(attributesToColumns({}), {})
    assert.deepEqual(attributesToColumns({ levels: {} }), {})
    assert.deepEqual(attributesToColumns({ sport: null, levels: { bike: "A2" } }), { sport: null, levelBike: "A2" })
    assert.deepEqual(attributesToColumns({ content: ["T1", "Z3", "Z3", "Z1"] }), { contentTags: ["Z1", "Z3", "T1"] })
    assert.deepEqual(attributesToColumns({ content: [] }), { contentTags: [] })
    assert.equal(hasAttributeChanges(undefined), false)
    assert.equal(hasAttributeChanges({ levels: {} }), false)
    assert.equal(hasAttributeChanges({ distance: null }), true)
  })

  it("se integra en create y update de planes; actualizar solo atributos cuenta como cambio", () => {
    assert.ok(planCreateInputSchema.safeParse({ teamId: TEAM, name: "Base", weeks: 1, workouts: [], attributes: { sport: "run", distance: "10K" } }).success)
    assert.equal(planCreateInputSchema.safeParse({ teamId: TEAM, name: "Base", weeks: 1, workouts: [], attributes: { distance: "nope" } }).success, false)
    const update = { planId: PLAN, expectedUpdatedAt: new Date().toISOString() }
    assert.ok(planUpdateInputSchema.safeParse({ ...update, attributes: { levels: { run: "B1" } } }).success)
    assert.equal(planUpdateInputSchema.safeParse(update).success, false)
  })
})

describe("filtros de atributos", () => {
  it("hasAttributeFilters y validación", () => {
    assert.equal(hasAttributeFilters({}), false)
    assert.equal(hasAttributeFilters({ sports: [] }), false)
    assert.equal(hasAttributeFilters({ contentTags: ["Z1"] }), true)
    assert.equal(templateAttributeFilterSchema.safeParse({ levelsSwim: ["N1", "N2"], sports: ["swim"] }).success, true)
    assert.equal(templateAttributeFilterSchema.safeParse({ levelsSwim: ["ZZ"] }).success, false)
  })

  it("una condición por filtro con valores", async () => {
    const { trainingPlan } = await import("@atleta/db/schema")
    assert.equal(attributeConditions(trainingPlan, {}).length, 0)
    assert.equal(attributeConditions(trainingPlan, { sports: ["run"], distances: [], levelsRun: ["A1"], contentTags: ["Z1", "Z2"] }).length, 3)
  })
})
