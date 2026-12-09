import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import {
  assertEnduranceSports,
  assertSportEnabled,
  enabledEnduranceSports,
  enabledSports,
  hasEnduranceSports,
  isSportEnabled,
  parseEnabledSports,
} from "../../src/lib/sports"

const ORIGINAL = process.env.ENABLED_SPORTS
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.ENABLED_SPORTS
  else process.env.ENABLED_SPORTS = ORIGINAL
})

describe("parseEnabledSports", () => {
  it("sin valor o vacío activa los cuatro deportes", () => {
    assert.deepEqual(parseEnabledSports(undefined), ["strength", "swim", "bike", "run"])
    assert.deepEqual(parseEnabledSports(""), ["strength", "swim", "bike", "run"])
    assert.deepEqual(parseEnabledSports(" , "), ["strength", "swim", "bike", "run"])
  })

  it("ignora mayúsculas, espacios y repetidos, y devuelve siempre el mismo orden", () => {
    assert.deepEqual(parseEnabledSports(" Run , STRENGTH,run"), ["strength", "run"])
  })

  it("un deporte desconocido es un error (no se activa todo en silencio)", () => {
    assert.throws(() => parseEnabledSports("strength,tennis"), /tennis/)
  })
})

describe("deportes habilitados por entorno", () => {
  it("solo fuerza", () => {
    process.env.ENABLED_SPORTS = "strength"
    assert.deepEqual(enabledSports(), ["strength"])
    assert.equal(isSportEnabled("strength"), true)
    assert.equal(isSportEnabled("swim"), false)
    assert.equal(hasEnduranceSports(), false)
    assert.deepEqual(enabledEnduranceSports(), [])
    assert.throws(() => assertEnduranceSports(), (e) => e instanceof TRPCError && e.code === "FORBIDDEN")
  })

  it("fuerza y correr", () => {
    process.env.ENABLED_SPORTS = "strength,run"
    assert.deepEqual(enabledSports(), ["strength", "run"])
    assert.deepEqual(enabledEnduranceSports(), ["run"])
    assert.equal(hasEnduranceSports(), true)
    assert.doesNotThrow(() => assertSportEnabled("run"))
    assert.throws(() => assertSportEnabled("bike"), (e) => e instanceof TRPCError && e.code === "FORBIDDEN" && /Ciclismo/.test(e.message))
  })

  it("solo carrera: la fuerza queda apagada", () => {
    process.env.ENABLED_SPORTS = "run"
    assert.equal(isSportEnabled("strength"), false)
    assert.throws(() => assertSportEnabled("strength"), (e) => e instanceof TRPCError && e.code === "FORBIDDEN")
  })

  it("se lee en cada llamada (cambiar la variable cambia el resultado)", () => {
    process.env.ENABLED_SPORTS = "swim"
    assert.deepEqual(enabledSports(), ["swim"])
    process.env.ENABLED_SPORTS = "bike"
    assert.deepEqual(enabledSports(), ["bike"])
  })
})
