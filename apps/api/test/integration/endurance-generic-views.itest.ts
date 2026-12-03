// Huecos de API de P6d (D53): `lines` y `estimate` genéricos en routines.get/list y `discipline`/`estimate` por
// workout en plans.get. Cambios aditivos: sin zonas de atleta; fuerza sale con null.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { callerFor, createFixtures, FIXTURE_EMAILS, signUp, type Caller, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const uuid = () => crypto.randomUUID()

const swim: EnduranceContent = {
  v: 2, format: "endurance", discipline: "swim",
  steps: [
    { type: "step", id: uuid(), phase: "warmup", measure: { kind: "distance", meters: 400 }, target: { zone: 1 } },
    { type: "repeat", id: uuid(), times: 4, steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 20 } }] },
  ],
}

describe("vistas genéricas de resistencia (P6d)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let flagless: Caller
  let swimId: string
  let strengthId: string
  let planId: string

  before(async () => {
    const PLAN_FLAGS = [FIXTURE_EMAILS.noMcp, "atleta-sin-flag-p6d@test.local"].join(",")
    server = await startTestServer({ env: { FEATURE_TRAINING_PLANS_USERS: PLAN_FLAGS, FEATURE_SCHEDULED_SESSIONS_USERS: PLAN_FLAGS } })
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    const { coachA } = fx.callers
    swimId = (await coachA.routines.create({ teamId, name: "Nado", discipline: "swim", content: swim })).id
    strengthId = (await coachA.routines.create({ teamId, name: "Fuerza vacía" })).id
    const plan = await coachA.plans.create({
      teamId, name: "Plan P6d", weeks: 1,
      workouts: [{ week: 1, weekday: 1, routineId: swimId }, { week: 1, weekday: 1, routineId: strengthId }],
    })
    planId = plan.planId
    const u = await signUp(server.baseUrl, "atleta-sin-flag-p6d@test.local", "Atleta sin flag")
    flagless = await callerFor(u)
    const [{ db }, { team }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    await db.update(team).set({ maxAthletes: 5 }).where(eq(team.id, teamId))
    const { token } = await coachA.teams.generateInviteLink({ teamId })
    await flagless.teams.joinViaInvite({ token })
  })

  after(async () => {
    await server?.close()
  })

  it("routines.get y list traen lines y estimate genéricos en resistencia y null en fuerza", async () => {
    const { coachA } = fx.callers
    const got = await coachA.routines.get({ id: swimId })
    assert.ok(Array.isArray(got.lines) && got.lines.length > 0)
    assert.ok(got.lines.some((l) => l.includes("Z4")))
    assert.equal(got.estimate?.estimated, true)
    assert.equal(got.estimate?.distanceMeters, 800)
    assert.ok((got.estimate?.durationSeconds ?? 0) > 0)
    assert.ok(Object.keys(got.estimate?.byZone ?? {}).length > 0)

    const s = await coachA.routines.get({ id: strengthId })
    assert.equal(s.lines, null)
    assert.equal(s.estimate, null)

    const list = await coachA.routines.list({ teamId })
    const l = list.find((r) => r.id === swimId)!
    assert.deepEqual(l.lines, got.lines)
    assert.deepEqual(l.estimate, got.estimate)
    const ls = list.find((r) => r.id === strengthId)!
    assert.equal(ls.lines, null)
    assert.equal(ls.estimate, null)
  })

  it("plans.get añade discipline y estimate por workout sin cambiar lo existente", async () => {
    const plan = await fx.callers.coachA.plans.get({ planId })
    const ws = plan.schedule[0]!.days[0]!.workouts
    const sw = ws.find((w) => w.routineId === swimId)!
    const st = ws.find((w) => w.routineId === strengthId)!
    assert.equal(sw.discipline, "swim")
    assert.equal(sw.estimate?.distanceMeters, 800)
    assert.equal(sw.routineName, "Nado")
    assert.equal(st.discipline, "strength")
    assert.equal(st.estimate, null)
  })

  it("sin el flag endurance el workout de resistencia no filtra disciplina ni estimación", async () => {
    const seen = await flagless.plans.get({ planId })
    const w = seen.schedule[0]!.days[0]!.workouts.find((x) => x.routineId === null)!
    assert.equal(w.discipline, null)
    assert.equal(w.estimate, null)
  })
})
