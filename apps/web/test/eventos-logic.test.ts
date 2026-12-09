import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { coverFit } from "../src/lib/events"
import {
  coverFor, coversDay, dateRangeLabel, describeEventError, eventColor, eventLength, eventTiming, isPresetTag, MAX_TAGS, normalizeTags, tagLabel, toggleTag,
} from "../src/lib/events"

describe("etiquetas", () => {
  it("las predefinidas muestran su nombre y las libres, tal cual", () => {
    assert.equal(tagLabel("triathlon"), "Triatlón")
    assert.equal(tagLabel("bike_run"), "Duatlón")
    assert.equal(tagLabel("Copa Pacífico"), "Copa Pacífico")
    assert.equal(isPresetTag("swim"), true)
    assert.equal(isPresetTag("Nacional"), false)
  })
  it("normalizeTags quita repetidas sin distinguir mayúsculas y pasa las predefinidas a clave", () => {
    assert.deepEqual(normalizeTags([" Swim", "swim", "  ", "Nacional", "nacional", "Copa   Pacífico"]), ["swim", "Nacional", "Copa Pacífico"])
  })
  it("toggleTag agrega, quita y respeta el tope", () => {
    assert.deepEqual(toggleTag(["swim"], "run"), ["swim", "run"])
    assert.deepEqual(toggleTag(["swim", "run"], "SWIM"), ["run"])
    const full = ["a", "b", "c", "d", "e", "f"]
    assert.equal(full.length, MAX_TAGS)
    assert.deepEqual(toggleTag(full, "g"), full)
    assert.deepEqual(toggleTag(full, "a"), ["b", "c", "d", "e", "f"])
  })
})

describe("portada", () => {
  it("un deporte usa su icono y el color de su disciplina", () => {
    const c = coverFor(["Nacional", "swim"])
    assert.deepEqual(c.sports, ["swim"])
    assert.match(c.from, /--cu-swim/)
  })
  it("las combinaciones llevan varios iconos y un color propio", () => {
    const tri = coverFor(["triathlon"])
    assert.deepEqual(tri.sports, ["swim", "bike", "run"])
    assert.match(tri.from, /^#/)
    assert.notEqual(eventColor(["triathlon"]), eventColor(["bike_run"]))
    assert.deepEqual(coverFor(["bike_run"]).sports, ["run", "bike"])
  })
  it("sin etiqueta de deporte, sin iconos (bandera neutra); manda la primera predefinida", () => {
    assert.deepEqual(coverFor([]).sports, [])
    assert.deepEqual(coverFor(["Nacional"]).sports, [])
    assert.deepEqual(coverFor(["Nacional", "run", "swim"]).sports, ["run"])
  })
})

describe("fechas", () => {
  const today = "2026-12-08"
  it("rango con y sin año, un día o varios, mismo mes o no", () => {
    assert.equal(dateRangeLabel("2026-12-12", "2026-12-12", today), "12 dic")
    assert.equal(dateRangeLabel("2026-12-12", "2026-12-14", today), "12 – 14 dic")
    assert.equal(dateRangeLabel("2026-11-30", "2026-12-02", today), "30 nov – 2 dic")
    assert.equal(dateRangeLabel("2027-03-12", "2027-03-14", today), "12 – 14 mar 2027")
    assert.equal(dateRangeLabel("2026-12-30", "2027-01-02", today), "30 dic 2026 – 2 ene 2027")
  })
  it("duración inclusiva y día cubierto", () => {
    assert.equal(eventLength("2026-12-12", "2026-12-12"), 1)
    assert.equal(eventLength("2026-12-12", "2026-12-14"), 3)
    const e = { startDate: "2026-12-12", endDate: "2026-12-14" }
    assert.equal(coversDay(e, "2026-12-11"), false)
    assert.equal(coversDay(e, "2026-12-12"), true)
    assert.equal(coversDay(e, "2026-12-14"), true)
    assert.equal(coversDay(e, "2026-12-15"), false)
  })
  it("cuándo es: futuro, en curso y pasado", () => {
    assert.equal(eventTiming("2026-12-09", "2026-12-09", today), "Mañana")
    assert.equal(eventTiming("2026-12-20", "2026-12-21", today), "En 12 días")
    assert.equal(eventTiming("2026-12-08", "2026-12-08", today), "Hoy")
    assert.equal(eventTiming("2026-12-07", "2026-12-09", today), "En curso · día 2 de 3")
    assert.equal(eventTiming("2026-12-06", "2026-12-07", today), "Terminó ayer")
    assert.equal(eventTiming("2026-12-01", "2026-12-04", today), "Terminó hace 4 días")
  })
})

describe("imagen", () => {
  it("recorte cover centrado: más ancha y más alta que 16:9", () => {
    // 2000×1000 (2:1) a 16:9: sobra ancho, se recorta a los lados
    const wide = coverFit(2000, 1000, 1280, 720)
    assert.equal(Math.round(wide.sh), 1000)
    assert.equal(Math.round(wide.sw), 1778)
    assert.equal(Math.round(wide.sx), 111)
    assert.equal(wide.sy, 0)
    // 1000×2000 (vertical): sobra alto, se recorta arriba y abajo
    const tall = coverFit(1000, 2000, 1280, 720)
    assert.equal(tall.sw, 1000)
    assert.equal(Math.round(tall.sh), 563)
    assert.equal(tall.sx, 0)
    assert.ok(tall.sy > 0)
  })
})

describe("describeEventError", () => {
  it("toma el primer mensaje de un error de validación de zod", () => {
    const e = new Error(JSON.stringify([{ code: "too_small", message: "Escribe el nombre del evento", path: ["name"] }]))
    assert.equal(describeEventError(e), "Escribe el nombre del evento")
  })
  it("mensajes de la API y códigos conocidos", () => {
    assert.equal(describeEventError(new Error("El evento no puede durar más de 90 días")), "El evento no puede durar más de 90 días")
    assert.match(describeEventError(Object.assign(new Error(""), { data: { code: "FORBIDDEN" } })), /equipo que creó/)
    assert.match(describeEventError(Object.assign(new Error(""), { data: { code: "NOT_FOUND" } })), /ya no existe/)
    assert.match(describeEventError("???"), /No se pudo/)
  })
})
