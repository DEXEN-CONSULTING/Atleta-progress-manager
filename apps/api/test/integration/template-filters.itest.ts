// T3.1 — columnas de plantillas (kind/visibility/level/phase/published_*) y filtros
// opcionales de plans.list / routines.list. Sin filtros el contrato no cambia.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

describe("plantillas: columnas y filtros de lista", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  const ids: Record<string, string> = {}

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    const c = fx.callers.coachA
    const teamId = fx.teams.a.id
    for (const k of ["meso", "week", "pub"]) {
      const p = await c.plans.create({ teamId, name: `Plan ${k}`, weeks: 1, workouts: [] })
      ids[k] = p.planId
    }
    for (const k of ["r1", "r2"]) ids[k] = (await c.routines.create({ teamId, name: `Rutina ${k}` }))!.id
    const [{ db }, { sql }] = await Promise.all([import("@atleta/db/client"), import("drizzle-orm")])
    await db.execute(sql.raw(`update training_plan set kind='week', level='B', phase='base' where id='${ids.week}'`))
    await db.execute(sql.raw(`update training_plan set visibility='team', published_at=now(), published_by='${fx.users.coachA.id}' where id='${ids.pub}'`))
    await db.execute(sql.raw(`update routine set visibility='team', published_at=now(), published_by='${fx.users.coachA.id}' where id='${ids.r2}'`))
  })

  after(async () => {
    await server?.close()
  })

  const planIds = async (f: Record<string, unknown> = {}) =>
    (await fx.callers.coachA.plans.list({ teamId: fx.teams.a.id, ...f } as never)).plans.map((p) => p.planId).sort()

  it("defaults: filas nuevas son meso/personal sin publicar", async () => {
    const { db } = await import("@atleta/db/client")
    const { trainingPlan, routine } = await import("@atleta/db/schema")
    const plans = await db.select().from(trainingPlan)
    const meso = plans.find((p) => p.id === ids.meso)!
    assert.deepEqual([meso.kind, meso.visibility, meso.level, meso.phase, meso.publishedAt, meso.publishedBy], ["meso", "personal", null, null, null, null])
    const r1 = (await db.select().from(routine)).find((r) => r.id === ids.r1)!
    assert.deepEqual([r1.visibility, r1.publishedAt, r1.publishedBy], ["personal", null, null])
  })

  it("plans.list sin filtros devuelve todo y con filtros acota", async () => {
    assert.deepEqual(await planIds(), [ids.meso!, ids.week!, ids.pub!].sort())
    assert.deepEqual(await planIds({ kind: "week" }), [ids.week])
    assert.deepEqual(await planIds({ kind: "meso" }), [ids.meso!, ids.pub!].sort())
    assert.deepEqual(await planIds({ visibility: "team" }), [ids.pub])
    assert.deepEqual(await planIds({ level: "B" }), [ids.week])
    assert.deepEqual(await planIds({ phase: "base" }), [ids.week])
    assert.deepEqual(await planIds({ phase: "build" }), [])
    assert.deepEqual(await planIds({ published: true }), [ids.pub])
    assert.deepEqual(await planIds({ published: false }), [ids.meso!, ids.week!].sort())
  })

  it("routines.list sin filtros devuelve todo y con filtros acota", async () => {
    const list = async (f: Record<string, unknown> = {}) =>
      (await fx.callers.coachA.routines.list({ teamId: fx.teams.a.id, ...f })).map((r) => r.id).sort()
    assert.deepEqual(await list(), [ids.r1!, ids.r2!].sort())
    assert.deepEqual(await list({ visibility: "team" }), [ids.r2])
    assert.deepEqual(await list({ visibility: "personal" }), [ids.r1])
    assert.deepEqual(await list({ published: true }), [ids.r2])
    assert.deepEqual(await list({ published: false }), [ids.r1])
  })
})
