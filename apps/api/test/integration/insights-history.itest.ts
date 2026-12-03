// insights.athleteHistory (T1.7): serie semanal/mensual, carga ECO versionada por fecha o sRPE, validación y permisos.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const T = new Date().toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const runContent: EnduranceContent = {
  v: 2, format: "endurance", discipline: "run",
  steps: [{ type: "step", id: crypto.randomUUID(), phase: "main", measure: { kind: "distance", meters: 5000 }, target: { zone: 3 } }],
}

describe("insights.athleteHistory", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  const FROM = addDays(T, -21)

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    const { coachA, athleteA } = fx.callers
    const routine = await coachA.routines.create({ teamId, name: "Carrera", discipline: "run", content: runContent })
    const [past] = await coachA.sessions.createMany({ routineId: routine.id, teamId, athleteIds: [athleteId], dates: [addDays(T, -10)], position: 0 })
    await coachA.sessions.createMany({ routineId: routine.id, teamId, athleteIds: [athleteId], dates: [addDays(T, 2)], position: 0 })
    await athleteA.sessions.completeMySession({ sessionId: past!.id, rpe: 6 })
  })

  after(async () => {
    await server?.close()
  })

  it("serie semanal con sRPE sin modelo y ECOs al guardar uno (versión por fecha)", async () => {
    const { coachA } = fx.callers
    const h = await coachA.insights.athleteHistory({ teamId, athleteId, from: FROM, to: T })
    assert.equal(h.granularity, "week")
    assert.ok(h.periods.length >= 4)
    assert.equal(h.periods[0]!.from, FROM)
    assert.equal(h.periods.at(-1)!.to, T)
    const done = h.periods.find((p) => p.sessions.completed === 1)!
    assert.equal(done.load.method, "srpe")
    assert.ok((done.load.completed ?? 0) > 0)
    assert.equal(done.sessionList.length, 1)
    assert.equal(done.compliancePct, 100)
    assert.ok(!h.periods.some((p) => p.sessionList.some((s) => s.date > T)))

    await coachA.loadModel.set({ teamId, method: "eco", zoneCount: 5, zoneScores: [1, 2, 4, 8, 16], disciplineFactors: { swim: 1, bike: 1, run: 1 }, effectiveFrom: addDays(T, -30) })
    const h2 = await coachA.insights.athleteHistory({ teamId, athleteId, from: FROM, to: T })
    const eco = h2.periods.find((p) => p.sessions.completed === 1)!
    assert.equal(eco.load.method, "eco")
    assert.equal(eco.load.completed, eco.load.planned)
    assert.ok((eco.load.completed ?? 0) > 0)
  })

  it("rango largo agrupa por mes; valida rango; solo coach del equipo", async () => {
    const { coachA, athleteA, coachB } = fx.callers
    const long = await coachA.insights.athleteHistory({ teamId, athleteId, from: addDays(T, -300), to: T })
    assert.equal(long.granularity, "month")
    await assert.rejects(coachA.insights.athleteHistory({ teamId, athleteId, from: addDays(T, -400), to: T }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.insights.athleteHistory({ teamId, athleteId, from: T, to: addDays(T, -1) }), isTrpc("BAD_REQUEST"))
    await assert.rejects(athleteA.insights.athleteHistory({ teamId, athleteId, from: FROM, to: T }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.insights.athleteHistory({ teamId, athleteId, from: FROM, to: T }), (e) => e instanceof TRPCError)
  })
})
