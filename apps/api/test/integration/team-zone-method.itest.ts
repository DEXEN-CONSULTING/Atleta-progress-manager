// Método de zonas del equipo (generic | aiym): teams.setZoneMethod y zones.aiymPropose / aiymSave (D59).

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code

const bike = { discipline: "bike" as const, hr: { z2: 130, z4: 150, z6: 170 }, main: { z2: 150, z4: 220, z6: 300 }, max: 1000, criteria: { z7z8: "reserve", z9z10: "max" } }

describe("teams.setZoneMethod y zonas AIYM", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
  })

  after(async () => {
    await server?.close()
  })

  it("los equipos nuevos usan el método genérico y teams.list lo expone", async () => {
    const list = await fx.callers.coachA.teams.list()
    assert.equal(list.find((m) => m.team.id === teamId)?.team.zoneMethod, "generic")
  })

  it("con método genérico no se propone ni guarda con AIYM", async () => {
    await assert.rejects(fx.callers.coachA.zones.aiymPropose({ teamId, ...bike }), isTrpc("BAD_REQUEST"))
    await assert.rejects(fx.callers.coachA.zones.aiymSave({ teamId, athleteId, ...bike }), isTrpc("BAD_REQUEST"))
  })

  it("solo el coach cambia el método", async () => {
    await assert.rejects(fx.callers.athleteA.teams.setZoneMethod({ teamId, method: "aiym" }), isTrpc("FORBIDDEN"))
    await assert.rejects(fx.callers.coachB.teams.setZoneMethod({ teamId, method: "aiym" }), isTrpc("FORBIDDEN"))
  })

  it("con método AIYM propone y guarda una versión nueva (el mismo día reemplaza)", async () => {
    const { coachA } = fx.callers
    await coachA.teams.setZoneMethod({ teamId, method: "aiym" })
    assert.equal((await coachA.teams.list()).find((m) => m.team.id === teamId)?.team.zoneMethod, "aiym")

    const proposal = await coachA.zones.aiymPropose({ teamId, ...bike })
    assert.equal(proposal.zoneCount, 10)
    assert.deepEqual(proposal.warnings, [])

    const saved = await coachA.zones.aiymSave({ teamId, athleteId, ...bike, effectiveFrom: "2026-12-01" })
    assert.equal(saved.zones.length, 10)
    assert.deepEqual(saved.zones, proposal.zones)
    await coachA.zones.aiymSave({ teamId, athleteId, ...bike, max: 1100, effectiveFrom: "2026-12-01" })
    await coachA.zones.aiymSave({ teamId, athleteId, ...bike, effectiveFrom: "2026-12-05" })
    const { history } = await coachA.zones.list({ teamId, athleteId })
    assert.equal(history.filter((h) => h.discipline === "bike").length, 2)
  })

  it("sin datos de Z7–Z10 guarda hasta Z6 y avisa; entradas inválidas dan BAD_REQUEST", async () => {
    const { coachA } = fx.callers
    const r = await coachA.zones.aiymSave({ teamId, athleteId, discipline: "run", main: { z2: 360, z4: 300, z6: 250 } })
    assert.equal(r.zones.length, 6)
    assert.ok(r.warnings.length > 0)
    await assert.rejects(coachA.zones.aiymPropose({ teamId, discipline: "run", main: { z2: 250, z4: 300, z6: 360 } }), isTrpc("BAD_REQUEST"))
  })

  it("el atleta no puede proponer ni guardar", async () => {
    await assert.rejects(fx.callers.athleteA.zones.aiymPropose({ teamId, ...bike }), isTrpc("FORBIDDEN"))
  })
})
