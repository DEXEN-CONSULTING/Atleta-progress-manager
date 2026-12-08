import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { eventDatesError, eventDays, eventFieldsError, eventFieldsSchema, normalizeTags, overlapsRange } from "../../src/services/global-event-rules"

const base = { name: "Triatlón de Mazatlán", startDate: "2027-03-12", endDate: "2027-03-14", visibility: "public" as const }
const PIXEL = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ=="

describe("normalizeTags", () => {
  it("quita vacías y repetidas sin distinguir mayúsculas, y pasa a clave las predefinidas", () => {
    assert.deepEqual(normalizeTags(["  Swim ", "swim", "", "Nacional", "nacional", "  Copa   Pacífico "]), ["swim", "Nacional", "Copa Pacífico"])
  })
  it("conserva el orden de la primera aparición", () => {
    assert.deepEqual(normalizeTags(["run", "bike", "RUN"]), ["run", "bike"])
  })
})

describe("fechas", () => {
  it("un día cuenta 1 y los extremos son inclusivos", () => {
    assert.equal(eventDays("2027-03-12", "2027-03-12"), 1)
    assert.equal(eventDays("2027-03-12", "2027-03-14"), 3)
    assert.equal(eventDays("2027-02-27", "2027-03-02"), 4)
  })
  it("fin antes de inicio y más de 90 días", () => {
    assert.ok(eventDatesError("2027-03-12", "2027-03-11"))
    assert.equal(eventDatesError("2027-03-12", "2027-03-12"), null)
    assert.equal(eventDatesError("2027-01-01", "2027-03-31"), null)
    assert.ok(eventDatesError("2027-01-01", "2027-04-01"))
  })
  it("traslape con un rango, bordes incluidos", () => {
    const e = { startDate: "2027-03-12", endDate: "2027-03-14" }
    assert.equal(overlapsRange(e, "2027-03-14", "2027-03-20"), true)
    assert.equal(overlapsRange(e, "2027-03-01", "2027-03-12"), true)
    assert.equal(overlapsRange(e, "2027-03-15", "2027-03-20"), false)
    assert.equal(overlapsRange(e, "2027-03-01", "2027-03-11"), false)
  })
})

describe("eventFieldsSchema", () => {
  it("acepta lo mínimo y aplica los valores por defecto", () => {
    const r = eventFieldsSchema.parse({ name: "  Evaluación grupal ", startDate: "2027-03-12", endDate: "2027-03-12" })
    assert.equal(r.name, "Evaluación grupal")
    assert.equal(r.visibility, "public")
    assert.deepEqual(r.tags, [])
  })
  it("rechaza nombre vacío, fecha inexistente, más de 6 etiquetas e imágenes que no son imagen", () => {
    assert.equal(eventFieldsSchema.safeParse({ ...base, name: "  " }).success, false)
    assert.equal(eventFieldsSchema.safeParse({ ...base, startDate: "2027-02-30" }).success, false)
    assert.equal(eventFieldsSchema.safeParse({ ...base, tags: ["a", "b", "c", "d", "e", "f", "g"] }).success, false)
    assert.equal(eventFieldsSchema.safeParse({ ...base, imageDataUrl: "https://x.test/a.jpg" }).success, false)
    assert.equal(eventFieldsSchema.safeParse({ ...base, imageDataUrl: "data:image/svg+xml;base64,PHN2Zz4=" }).success, false)
    assert.equal(eventFieldsSchema.safeParse({ ...base, imageDataUrl: PIXEL, imageThumbDataUrl: PIXEL }).success, true)
  })
  it("las etiquetas repetidas no cuentan para el tope", () => {
    const r = eventFieldsSchema.parse({ ...base, tags: ["swim", "Swim", "run", "bike", "x", "y", "z"] })
    assert.deepEqual(r.tags, ["swim", "run", "bike", "x", "y", "z"])
  })
})

describe("eventFieldsError", () => {
  it("el atleta solo va con visibilidad de atleta", () => {
    assert.match(eventFieldsError({ ...base, visibility: "athlete", athleteId: null })!, /atleta/)
    assert.match(eventFieldsError({ ...base, visibility: "team", athleteId: "u1" })!, /atleta/)
    assert.equal(eventFieldsError({ ...base, visibility: "athlete", athleteId: "u1" }), null)
    assert.equal(eventFieldsError({ ...base, visibility: "team", athleteId: null }), null)
  })
  it("la imagen y su miniatura van juntas", () => {
    assert.ok(eventFieldsError({ ...base, athleteId: null, imageDataUrl: PIXEL, imageThumbDataUrl: null }))
    assert.equal(eventFieldsError({ ...base, athleteId: null, imageDataUrl: PIXEL, imageThumbDataUrl: PIXEL }), null)
  })
  it("propaga el error de fechas", () => {
    assert.match(eventFieldsError({ ...base, endDate: "2027-03-01", athleteId: null })!, /terminar antes/)
  })
})
