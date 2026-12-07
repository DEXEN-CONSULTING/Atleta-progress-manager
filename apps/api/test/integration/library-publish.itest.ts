// Biblioteca de plantillas (T3.2): publicar/despublicar rutinas y planes, y plans.library.
// Coach del equipo; atleta y otro equipo rechazados; list/get no cambian de forma.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code

describe("biblioteca: publicar/despublicar", { skip: integrationSkip }, () => {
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

  it("routines.publish/unpublish fijan visibility, publishedAt y publishedBy", async () => {
    const { coachA, athleteA, coachB } = fx.callers
    const r = await coachA.routines.create({ teamId, name: "Plantilla sesión", content: { v: 1, items: [] } })
    assert.equal(r.visibility, "personal")

    await assert.rejects(athleteA.routines.publish({ id: r.id }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.routines.publish({ id: r.id }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachA.routines.publish({ id: crypto.randomUUID() }), isTrpc("NOT_FOUND"))

    const pub = await coachA.routines.publish({ id: r.id })
    assert.equal(pub.visibility, "team")
    assert.ok(pub.publishedAt)
    const listed = await coachA.routines.list({ teamId, published: true })
    assert.deepEqual(listed.map((x) => x.id), [r.id])
    assert.equal(listed[0]!.publishedBy, fx.users.coachA.id)

    const un = await coachA.routines.unpublish({ id: r.id })
    assert.equal(un.visibility, "personal")
    assert.equal(un.publishedAt, null)
    assert.deepEqual(await coachA.routines.list({ teamId, published: true }), [])
  })

  it("plans.publish/unpublish y plans.library (list conserva su forma)", async () => {
    const { coachA, athleteA, coachB } = fx.callers
    const base = await coachA.routines.create({ teamId, name: "Rutina A", content: { v: 1, items: [] } })
    const created = await coachA.plans.create({
      teamId, name: "Meso base", weeks: 2,
      workouts: [{ week: 1, weekday: 1, routineId: base.id }],
    } as never)
    const planId = created.planId

    await assert.rejects(athleteA.plans.publish({ planId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.plans.publish({ planId }), isTrpc("FORBIDDEN"))

    const lib0 = await coachA.plans.library({ teamId })
    const p0 = lib0.plans.find((p) => p.planId === planId)!
    assert.equal(p0.visibility, "personal")
    assert.equal(p0.kind, "meso")
    assert.equal(p0.publishedAt, null)
    assert.deepEqual(p0.disciplines, ["strength"])

    const pub = await coachA.plans.publish({ planId })
    assert.equal(pub.visibility, "team")
    const lib1 = await coachA.plans.library({ teamId, published: true })
    assert.deepEqual(lib1.plans.map((p) => p.planId), [planId])
    // Un atleta del equipo puede leer la biblioteca
    assert.equal((await athleteA.plans.library({ teamId, visibility: "team" })).plans.length, 1)

    // list no cambia de contrato
    const plain = await coachA.plans.list({ teamId })
    assert.ok(!("visibility" in plain.plans[0]!))

    const un = await coachA.plans.unpublish({ planId })
    assert.equal(un.visibility, "personal")
    assert.equal(un.publishedAt, null)
    assert.deepEqual((await coachA.plans.library({ teamId, published: true })).plans, [])
  })

  it("plans.archive/restore: solo coach, saca el plan de la biblioteca y lo devuelve", async () => {
    const { coachA, athleteA, coachB } = fx.callers
    const base = await coachA.routines.create({ teamId, name: "Rutina arch", content: { v: 1, items: [] } })
    const created = await coachA.plans.create({ teamId, name: "Meso archivable", weeks: 1, workouts: [{ week: 1, weekday: 1, routineId: base.id }] } as never)
    const planId = created.planId

    await assert.rejects(athleteA.plans.archive({ planId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.plans.archive({ planId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachA.plans.archive({ planId: crypto.randomUUID() }), isTrpc("NOT_FOUND"))

    const arch = await coachA.plans.archive({ planId })
    assert.equal(arch.status, "archived")
    assert.ok(!(await coachA.plans.library({ teamId })).plans.some((p) => p.planId === planId))

    const back = await coachA.plans.restore({ planId, restoreStatus: arch.previousStatus === "draft" ? "draft" : "active" })
    assert.equal(back.status, arch.previousStatus === "draft" ? "draft" : "active")
    assert.ok((await coachA.plans.library({ teamId })).plans.some((p) => p.planId === planId))
  })
})
