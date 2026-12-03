// dashboard.home (T1.1): pendientes del día y lista de atletas con cumplimiento, carga (ECO o sRPE) y semana del mesociclo.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { addDays, mondayOf } from "../../src/services/plan-calendar"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const T = new Date().toISOString().slice(0, 10)
const runContent: EnduranceContent = {
  v: 2, format: "endurance", discipline: "run",
  steps: [{ type: "step", id: crypto.randomUUID(), phase: "main", measure: { kind: "distance", meters: 5000 }, target: { zone: 3 } }],
}
const model = { method: "eco" as const, zoneCount: 5 as const, zoneScores: [1, 2, 4, 8, 16], disciplineFactors: { swim: 1, bike: 0.9, run: 1.1 } }

describe("dashboard.home", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    const { coachA } = fx.callers
    await coachA.zones.set({
      teamId, athleteId, discipline: "run", effectiveFrom: addDays(T, -30),
      zones: [{ zone: 1, paceMin: 400, paceMax: 420 }, { zone: 2, paceMin: 350, paceMax: 370 }, { zone: 3, paceMin: 300, paceMax: 300 }],
    })
    const r = await coachA.routines.create({ teamId, name: "Rodaje", discipline: "run", content: runContent })
    const plan = await coachA.plans.create({
      teamId, name: "Base", weeks: 3,
      workouts: [{ week: 1, weekday: 7, routineId: r.id }, { week: 2, weekday: 1, routineId: r.id }],
    } as never)
    await coachA.plans.schedule({ planId: plan.planId, athleteIds: [athleteId], startDate: mondayOf(T), dryRun: false })
  })

  after(async () => {
    await server?.close()
  })

  it("sin modelo: sRPE, mesociclo semana 1 de 3, sin pendientes de plan ni zonas", async () => {
    const h = await fx.callers.coachA.dashboard.home({ teamId })
    assert.equal(h.today, T)
    assert.deepEqual(h.week, { from: mondayOf(T), to: addDays(mondayOf(T), 6) })
    assert.equal(h.loadMethod, "srpe")
    const a = h.athletes.find((x) => x.athleteId === athleteId)!
    assert.equal(a.load.method, "srpe")
    assert.equal(a.load.planned, null)
    assert.equal(a.load.plannedMinutes, 25)
    assert.deepEqual(a.mesocycle && { name: a.mesocycle.planName, week: a.mesocycle.week, total: a.mesocycle.totalWeeks }, { name: "Base", week: 1, total: 3 })
    assert.equal(a.sessions.planned, 1)
    assert.equal(a.compliance, null)
    assert.ok(!h.pendings.some((p) => p.athleteId === athleteId && (p.kind === "no_zones" || p.kind === "no_plan_next_week")))
  })

  it("con modelo ECO vigente: carga programada en ECOs", async () => {
    await fx.callers.coachA.loadModel.set({ teamId, ...model })
    const h = await fx.callers.coachA.dashboard.home({ teamId })
    assert.equal(h.loadMethod, "eco")
    const a = h.athletes.find((x) => x.athleteId === athleteId)!
    // 25 min en Z3 × 4 puntos × factor 1.1 de carrera
    assert.deepEqual([a.load.method, a.load.planned, a.load.completed], ["eco", 110, 0])
  })

  it("atleta sin zonas ni plan próximo aparece en pendientes y con marcador de atención", async () => {
    const { coachA, athleteA } = fx.callers
    // El mismo atleta sin zonas: otro equipo no aplica; se comprueba con un atleta nuevo en el equipo
    const { signUp, callerFor } = await import("./fixtures")
    const u = await signUp(server.baseUrl, "atleta-nuevo-dash@test.local", "Nuevo")
    const nuevo = await callerFor(u)
    const { db } = await import("@atleta/db/client")
    const { team } = await import("@atleta/db/schema")
    const { eq } = await import("drizzle-orm")
    await db.update(team).set({ maxAthletes: 6 }).where(eq(team.id, teamId))
    const { token } = await coachA.teams.generateInviteLink({ teamId })
    await nuevo.teams.joinViaInvite({ token })
    const h = await coachA.dashboard.home({ teamId })
    const n = h.athletes.find((x) => x.athleteId === u.id)!
    assert.equal(n.attention, true)
    assert.ok(h.pendings.some((p) => p.athleteId === u.id && p.kind === "no_plan_next_week"))
    assert.equal(n.mesocycle, null)
    void athleteA
  })

  it("solo el coach del equipo", async () => {
    const { athleteA, coachB } = fx.callers
    await assert.rejects(athleteA.dashboard.home({ teamId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.dashboard.home({ teamId }), isTrpc("FORBIDDEN"))
  })
})
