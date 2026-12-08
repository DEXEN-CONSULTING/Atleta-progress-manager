// "Quién la usa" de plantillas (T2.4): plans.usage / routines.usage (atletas con copia activa) y routines.planUsage
// (planes no archivados que tienen la rutina en algún hueco). Solo coach.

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

  it("routines.planUsage lista los planes no archivados que usan la rutina; atleta y otro equipo rechazados", async () => {
    const { coachA, athleteA, coachB } = fx.callers
    const r = await coachA.routines.create({ teamId, name: "Rutina en planes", content: { v: 1, items: [] } })
    const other = await coachA.routines.create({ teamId, name: "Rutina en ningún plan", content: { v: 1, items: [] } })
    assert.deepEqual(await coachA.routines.planUsage({ id: r.id }), { plans: [] })
    await assert.rejects(athleteA.routines.planUsage({ id: r.id }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.routines.planUsage({ id: r.id }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachA.routines.planUsage({ id: crypto.randomUUID() }), isTrpc("NOT_FOUND"))

    // Dos huecos del mismo plan cuentan una sola vez; otro plan y una plantilla de semana también usan la rutina
    const twice = await coachA.plans.create({
      teamId, name: "Plan B", weeks: 1,
      workouts: [{ week: 1, weekday: 1, routineId: r.id }, { week: 1, weekday: 3, routineId: r.id }],
    } as never)
    const once = await coachA.plans.create({ teamId, name: "Plan A", weeks: 1, workouts: [{ week: 1, weekday: 2, routineId: r.id }] } as never)
    const archived = await coachA.plans.create({ teamId, name: "Plan archivado", weeks: 1, workouts: [{ week: 1, weekday: 4, routineId: r.id }] } as never)
    await coachA.plans.create({ teamId, name: "Plan sin la rutina", weeks: 1, workouts: [{ week: 1, weekday: 1, routineId: other.id }] } as never)
    await coachA.plans.archive({ planId: archived.planId })

    const u = await coachA.routines.planUsage({ id: r.id })
    assert.deepEqual(u.plans, [{ id: once.planId, name: "Plan A" }, { id: twice.planId, name: "Plan B" }])
    assert.deepEqual((await coachA.routines.planUsage({ id: other.id })).plans.map((p) => p.name), ["Plan sin la rutina"])

    // Al archivar el plan deja de contar
    await coachA.plans.archive({ planId: once.planId })
    assert.deepEqual((await coachA.routines.planUsage({ id: r.id })).plans.map((p) => p.name), ["Plan B"])
  })
})
