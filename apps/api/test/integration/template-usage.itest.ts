// "Quién la usa" de plantillas (T2.4): plans.usage / routines.usage. Solo coach; cuenta atletas con copia activa.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code

describe("plantillas: quién la usa", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
  })
  after(async () => {
    await server?.close()
  })

  it("routines.usage lista atletas con la sesión asignada; atleta y otro equipo rechazados", async () => {
    const { coachA, athleteA, coachB } = fx.callers
    const r = await coachA.routines.create({ teamId, name: "Sesión usada", content: { v: 1, items: [] } })
    assert.deepEqual(await coachA.routines.usage({ id: r.id }), { athletes: [], totalAthletes: 0 })
    await assert.rejects(athleteA.routines.usage({ id: r.id }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.routines.usage({ id: r.id }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachA.routines.usage({ id: crypto.randomUUID() }), isTrpc("NOT_FOUND"))

    await coachA.sessions.create({ routineId: r.id, teamId, athleteIds: [fx.users.athleteA.id] })
    const u = await coachA.routines.usage({ id: r.id })
    assert.equal(u.totalAthletes, 1)
    assert.equal(u.athletes[0]!.athleteId, fx.users.athleteA.id)
  })

  it("plans.usage cuenta atletas con el plan programado", async () => {
    const { coachA, athleteA, coachB } = fx.callers
    const base = await coachA.routines.create({ teamId, name: "Rutina plan", content: { v: 1, items: [] } })
    const created = await coachA.plans.create({ teamId, name: "Meso usado", weeks: 1, workouts: [{ week: 1, weekday: 1, routineId: base.id }] } as never)
    const planId = created.planId
    await assert.rejects(athleteA.plans.usage({ planId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.plans.usage({ planId }), isTrpc("FORBIDDEN"))
    assert.equal((await coachA.plans.usage({ planId })).totalAthletes, 0)

    const start = new Date(Date.now() + 14 * 86400000)
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7))
    await coachA.plans.schedule({ planId, athleteIds: [fx.users.athleteA.id], startDate: start.toISOString().slice(0, 10), dryRun: false })
    const u = await coachA.plans.usage({ planId })
    assert.equal(u.totalAthletes, 1)
    assert.equal(u.athletes[0]!.athleteId, fx.users.athleteA.id)
  })
})
