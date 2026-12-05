// Modo del equipo (classic | multisport): teams.setSportMode y su exposición en teams.list.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code

describe("teams.setSportMode", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
  })

  after(async () => {
    await server?.close()
  })

  it("los equipos nuevos son classic y teams.list expone sportMode", async () => {
    const list = await fx.callers.coachA.teams.list()
    assert.equal(list.find((m) => m.team.id === fx.teams.a.id)?.team.sportMode, "classic")
  })

  it("el coach con `endurance` cambia a multisport y vuelve a classic", async () => {
    const teamId = fx.teams.a.id
    await fx.callers.coachA.teams.setSportMode({ teamId, mode: "multisport" })
    let list = await fx.callers.coachA.teams.list()
    assert.equal(list.find((m) => m.team.id === teamId)?.team.sportMode, "multisport")
    await fx.callers.coachA.teams.setSportMode({ teamId, mode: "classic" })
    list = await fx.callers.coachA.teams.list()
    assert.equal(list.find((m) => m.team.id === teamId)?.team.sportMode, "classic")
  })

  it("un atleta o un coach de otro equipo no pueden cambiarlo", async () => {
    const teamId = fx.teams.a.id
    await assert.rejects(fx.callers.athleteA.teams.setSportMode({ teamId, mode: "multisport" }), isTrpc("FORBIDDEN"))
    await assert.rejects(fx.callers.coachB.teams.setSportMode({ teamId, mode: "multisport" }), isTrpc("FORBIDDEN"))
  })

  it("sin el flag `endurance` no se puede activar multisport (pero sí classic)", async () => {
    const team = await fx.callers.noMcp.teams.create({ name: "Equipo sin endurance" })
    await assert.rejects(fx.callers.noMcp.teams.setSportMode({ teamId: team.id, mode: "multisport" }), isTrpc("FORBIDDEN"))
    await fx.callers.noMcp.teams.setSportMode({ teamId: team.id, mode: "classic" })
  })
})
