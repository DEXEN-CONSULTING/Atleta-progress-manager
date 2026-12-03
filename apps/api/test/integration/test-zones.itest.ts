// Test → zonas (T4.3): tests.proposeZones / confirmZones contra la API real y Postgres.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code

describe("test → zonas", { skip: integrationSkip }, () => {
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

  it("propone sin guardar, confirma con effective_from = fecha del test y es idempotente", async () => {
    const { coachA, athleteA, coachB } = fx.callers
    const t = await coachA.tests.schedule({ teamId, athleteId, discipline: "bike", kind: "ftp", testDate: "2027-03-10" })
    await assert.rejects(coachA.tests.proposeZones({ teamId, testId: t.id }), isTrpc("BAD_REQUEST")) // sin resultado
    await coachA.tests.recordResult({ teamId, testId: t.id, result: { ftp: 260 } })

    const p = await coachA.tests.proposeZones({ teamId, testId: t.id })
    assert.equal(p.discipline, "bike")
    assert.equal(p.current, null)
    assert.equal(p.proposed.length, p.zoneCount)
    assert.equal(p.proposed[3]?.powerMin !== undefined, true)
    assert.equal((await coachA.tests.get({ teamId, testId: t.id })).zoneSetId, null) // solo lectura

    await assert.rejects(athleteA.tests.proposeZones({ teamId, testId: t.id }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.tests.confirmZones({ teamId, testId: t.id }), isTrpc("FORBIDDEN"))

    const adjusted = p.proposed.map((z, i) => (i === 0 ? { ...z, label: "Recup." } : z))
    const done = await coachA.tests.confirmZones({ teamId, testId: t.id, zones: adjusted })
    assert.equal(done.zoneSet.effectiveFrom, "2027-03-10")
    assert.equal(done.zoneSet.zones[0]?.label, "Recup.")
    assert.equal(done.test.zoneSetId, done.zoneSet.id)
    const eff = await coachA.zones.get({ teamId, athleteId, discipline: "bike", date: "2027-03-11" })
    assert.equal(eff?.id, done.zoneSet.id)
    assert.equal(eff?.reference?.ftp, 260)

    await assert.rejects(coachA.tests.confirmZones({ teamId, testId: t.id }), isTrpc("CONFLICT"))
    // Una segunda propuesta posterior muestra las zonas vigentes como "actuales"
    const t2 = await coachA.tests.schedule({ teamId, athleteId, discipline: "bike", kind: "ftp", testDate: "2027-06-01", result: { ftp: 280 } })
    assert.equal((await coachA.tests.proposeZones({ teamId, testId: t2.id })).current?.id, done.zoneSet.id)
  })

  it("rechaza fuerza/otro/planeado y zonas manuales inválidas", async () => {
    const { coachA } = fx.callers
    const other = await coachA.tests.schedule({ teamId, athleteId, discipline: "run", kind: "other", testDate: "2027-04-01", result: { hrMax: 190 } })
    await assert.rejects(coachA.tests.proposeZones({ teamId, testId: other.id }), isTrpc("BAD_REQUEST"))
    const planned = await coachA.tests.schedule({ teamId, athleteId, discipline: "run", kind: "threshold_pace", testDate: "2027-04-02" })
    await assert.rejects(coachA.tests.confirmZones({ teamId, testId: planned.id }), isTrpc("BAD_REQUEST"))
    const run = await coachA.tests.schedule({ teamId, athleteId, discipline: "run", kind: "threshold_pace", testDate: "2027-04-03", result: { thresholdPaceSecondsPerKm: 270 } })
    await assert.rejects(coachA.tests.confirmZones({ teamId, testId: run.id, zones: [{ zone: 1, paceMin: 5000, paceMax: 6000 }] }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.tests.confirmZones({ teamId, testId: run.id, zones: [{ zone: 2, hrMin: 100, hrMax: 120 }] }))
    assert.equal((await coachA.tests.get({ teamId, testId: run.id })).zoneSetId, null)
  })
})
