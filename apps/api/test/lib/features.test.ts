import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"
import { activeFeatures, hasFeature } from "../../src/lib/features"

const user = { id: "u1", email: "coach@ejemplo.com" }
const KEYS = ["FEATURE_ALL_USERS", "FEATURE_TRAINING_PLANS_USERS", "FEATURE_SCHEDULED_SESSIONS_USERS", "FEATURE_MCP_USERS", "FEATURE_ENDURANCE_USERS", "FEATURE_COACH_DASHBOARD_USERS", "FEATURE_SEASONS_USERS"]

describe("features", () => {
  afterEach(() => {
    for (const k of KEYS) delete process.env[k]
  })

  it("training_plans requiere scheduled_sessions", () => {
    process.env.FEATURE_TRAINING_PLANS_USERS = "coach@ejemplo.com"
    assert.equal(hasFeature(user, "training_plans"), false)
    process.env.FEATURE_SCHEDULED_SESSIONS_USERS = "*"
    assert.equal(hasFeature(user, "training_plans"), true)
  })

  it("mcp se activa por allowlist (correo o id) o con FEATURE_ALL_USERS", () => {
    assert.equal(hasFeature(user, "mcp"), false)
    process.env.FEATURE_MCP_USERS = "U1"
    assert.equal(hasFeature(user, "mcp"), true)
    delete process.env.FEATURE_MCP_USERS
    process.env.FEATURE_ALL_USERS = "coach@ejemplo.com"
    assert.ok(activeFeatures(user).includes("mcp"))
    assert.ok(activeFeatures(user).includes("training_plans"))
  })

  it("endurance es independiente: se activa por su allowlist o con FEATURE_ALL_USERS", () => {
    assert.equal(hasFeature(user, "endurance"), false)
    process.env.FEATURE_ENDURANCE_USERS = "coach@ejemplo.com"
    assert.equal(hasFeature(user, "endurance"), true)
    assert.equal(hasFeature(user, "mcp"), false)
    delete process.env.FEATURE_ENDURANCE_USERS
    process.env.FEATURE_ALL_USERS = "*"
    assert.ok(activeFeatures(user).includes("endurance"))
  })

  it("coach_dashboard está apagado por defecto y se activa con su variable o FEATURE_ALL_USERS", () => {
    assert.equal(hasFeature(user, "coach_dashboard"), false)
    assert.ok(!activeFeatures(user).includes("coach_dashboard"))
    process.env.FEATURE_COACH_DASHBOARD_USERS = "coach@ejemplo.com"
    assert.equal(hasFeature(user, "coach_dashboard"), true)
    assert.equal(hasFeature(user, "endurance"), false)
    assert.equal(hasFeature({ id: "u2", email: "otro@ejemplo.com" }, "coach_dashboard"), false)
    delete process.env.FEATURE_COACH_DASHBOARD_USERS
    process.env.FEATURE_ALL_USERS = "*"
    assert.ok(activeFeatures(user).includes("coach_dashboard"))
  })

  it("seasons exige endurance y training_plans (y este scheduled_sessions)", () => {
    process.env.FEATURE_SEASONS_USERS = "coach@ejemplo.com"
    assert.equal(hasFeature(user, "seasons"), false)
    process.env.FEATURE_ENDURANCE_USERS = "coach@ejemplo.com"
    process.env.FEATURE_TRAINING_PLANS_USERS = "coach@ejemplo.com"
    assert.equal(hasFeature(user, "seasons"), false)
    process.env.FEATURE_SCHEDULED_SESSIONS_USERS = "coach@ejemplo.com"
    assert.equal(hasFeature(user, "seasons"), true)
    delete process.env.FEATURE_ENDURANCE_USERS
    assert.equal(hasFeature(user, "seasons"), false)
    delete process.env.FEATURE_SEASONS_USERS
    delete process.env.FEATURE_TRAINING_PLANS_USERS
    delete process.env.FEATURE_SCHEDULED_SESSIONS_USERS
  })
})
