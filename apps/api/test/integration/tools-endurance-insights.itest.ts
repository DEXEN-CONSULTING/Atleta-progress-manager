// Herramientas MCP de zonas, historial y estimación de planes (P4c) contra la API real: get/set_athlete_zones,
// get_athlete_history, estimate_plan (planId y draft), list_assignments ampliado y whoami limits.endurance.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { callerFor, catalogExerciseIds, createFixtures, signUp, type Fixtures } from "./fixtures"
import { mcpClientFor, type McpTestClient } from "./mcp-inmemory"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const NO_FLAG_EMAIL = "coach-sin-endurance-p4c@test.local"
const DAY_MS = 86_400_000
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
const TODAY = new Date().toISOString().slice(0, 10)

type Zones = { discipline: string; effectiveFrom: string; reference: unknown; zones: { zone: number; paceMin?: number }[] }
type ZonesOut = { teamId: string; current: Zones[]; history: { discipline: string; effectiveFrom: string; zoneCount: number }[] }
type Disc = { discipline: string; sessions: number; minutes?: number; meters?: number; byZone?: { zone: number; minutes: number }[]; estimated?: boolean }
type PlanEst = { planId?: string; startDate: string; estimated: boolean; weeks: { week: number; from: string; sessions: number; disciplines: Disc[] }[]; totals: { sessions: number; disciplines: Disc[] } }
type Assignment = {
  sessionId: string; routineName: string; discipline?: string; estimate?: { minutes: number; meters: number; byZone: unknown[] } | null; lines?: string[] | null
  athletes?: { athleteId: string; rpe?: number | null; comment?: string | null; completedAt?: string | null }[]
  mine?: { rpe: number | null; comment: string | null; completedAt: string | null }
}

const runZones = (pace3: number) => [
  { zone: 1, paceMin: 360, paceMax: 420 },
  { zone: 2, paceMin: 320, paceMax: 360 },
  { zone: 3, paceMin: pace3, paceMax: pace3 },
]
// 1 km en zona 3: pace3 segundos
const run1k = () => ({ steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 1000 }, target: { zone: 3 } }] })

describe("MCP: zonas, historial y estimación de planes (P4c)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let coach: McpTestClient
  let athlete: McpTestClient
  let coachB: McpTestClient
  let noFlag: McpTestClient
  let teamId: string
  let athleteId: string
  let runRoutine: string
  let strengthRoutine: string

  before(async () => {
    server = await startTestServer({ env: { FEATURE_MCP_USERS: NO_FLAG_EMAIL, FEATURE_SCHEDULED_SESSIONS_USERS: NO_FLAG_EMAIL, FEATURE_TRAINING_PLANS_USERS: NO_FLAG_EMAIL } })
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    coach = await mcpClientFor(fx.users.coachA)
    athlete = await mcpClientFor(fx.users.athleteA)
    coachB = await mcpClientFor(fx.users.coachB)
    const u = await signUp(server.baseUrl, NO_FLAG_EMAIL, "Coach sin endurance P4c")
    await (await callerFor(u)).teams.create({ name: "Equipo sin endurance P4c" })
    noFlag = await mcpClientFor(u)
    runRoutine = (await coach.ok<{ routineId: string }>("create_routine", { name: "Carrera 1 km Z3", discipline: "run", endurance: run1k() })).routineId
    const exerciseId = (await catalogExerciseIds(1))[0]!
    strengthRoutine = (await coach.ok<{ routineId: string }>("create_routine", {
      name: "Fuerza P4c", content: { items: [{ type: "exercise", exerciseId, sets: { count: 3, setType: "reps", targetReps: 5 } }] },
    })).routineId
  })

  after(async () => {
    for (const c of [coach, athlete, coachB, noFlag]) await c?.close()
    await server?.close()
  })

  // ─── Zonas ──────────────────────────────────────────────────────────────────

  it("set_athlete_zones: el coach guarda zonas; el atleta lee las suyas; vigentes y historial", async () => {
    const saved = await coach.ok<{ zoneCount: number; effectiveFrom: string; fromTemplate: boolean }>("set_athlete_zones", {
      athleteId, discipline: "run", zones: runZones(300), effectiveFrom: "2026-01-01", reference: { thresholdPaceSecondsPerKm: 290 },
    })
    assert.deepEqual([saved.zoneCount, saved.effectiveFrom, saved.fromTemplate], [3, "2026-01-01", false])
    const mine = await athlete.ok<ZonesOut>("get_athlete_zones", { athleteId })
    assert.equal(mine.teamId, teamId)
    assert.deepEqual(mine.current.map((z) => z.discipline), ["run"])
    assert.equal(mine.current[0]!.zones[2]!.paceMin, 300)
    assert.deepEqual(mine.history.map((h) => [h.discipline, h.zoneCount]), [["run", 3]])
  })

  it("set_athlete_zones: el mismo día reemplaza la versión; otra fecha agrega y date elige la vigente", async () => {
    await coach.ok("set_athlete_zones", { athleteId, discipline: "run", zones: runZones(310), effectiveFrom: "2026-01-01" })
    await coach.ok("set_athlete_zones", { athleteId, discipline: "run", zones: runZones(240), effectiveFrom: "2027-03-08" })
    const all = await coach.ok<ZonesOut>("get_athlete_zones", { athleteId, discipline: "run" })
    assert.deepEqual(all.history.map((h) => h.effectiveFrom), ["2027-03-08", "2026-01-01"])
    const old = await coach.ok<ZonesOut>("get_athlete_zones", { athleteId, discipline: "run", date: "2027-03-01" })
    assert.equal(old.current[0]!.zones[2]!.paceMin, 310)
    const newer = await coach.ok<ZonesOut>("get_athlete_zones", { athleteId, discipline: "run", date: "2027-03-08" })
    assert.equal(newer.current[0]!.zones[2]!.paceMin, 240)
    const none = await coach.ok<ZonesOut>("get_athlete_zones", { athleteId, discipline: "run", date: "2025-01-01" })
    assert.deepEqual(none.current, [])
  })

  it("set_athlete_zones con fromTemplate usa la plantilla por defecto; zones y fromTemplate son excluyentes", async () => {
    const out = await coach.ok<{ zoneCount: number; reference: { ftp: number }; fromTemplate: boolean }>("set_athlete_zones", {
      athleteId, discipline: "bike", fromTemplate: { zoneCount: 5, reference: { ftp: 250 } }, effectiveFrom: "2026-01-01",
    })
    assert.deepEqual([out.zoneCount, out.reference.ftp, out.fromTemplate], [5, 250, true])
    const both = await coach.fail("set_athlete_zones", { athleteId, discipline: "bike", zones: runZones(300), fromTemplate: { zoneCount: 5, reference: { ftp: 250 } } })
    assert.equal(both.code, "INVALID_INPUT")
    const none = await coach.fail("set_athlete_zones", { athleteId, discipline: "bike" })
    assert.equal(none.code, "INVALID_INPUT")
    const bad = await coach.fail("set_athlete_zones", { athleteId, discipline: "run", zones: [{ zone: 1 }] })
    assert.equal(bad.code, "INVALID_INPUT")
  })

  it("permisos de zonas: el atleta no escribe, no lee a otro y otro equipo es FORBIDDEN", async () => {
    assert.equal((await athlete.fail("set_athlete_zones", { athleteId, discipline: "run", zones: runZones(300) })).code, "FORBIDDEN")
    assert.equal((await athlete.fail("get_athlete_zones", { athleteId: fx.users.coachA.id })).code, "FORBIDDEN")
    assert.equal((await coachB.fail("set_athlete_zones", { teamId, athleteId, discipline: "run", zones: runZones(300) })).code, "FORBIDDEN")
    assert.equal((await coachB.fail("get_athlete_zones", { teamId, athleteId })).code, "FORBIDDEN")
  })

  // ─── Historial y list_assignments ─────────────────────────────────────────────

  it("get_athlete_history: semanas con cumplimiento, minutos, RPE y comentarios; list_assignments (coach y atleta)", async () => {
    const [s1] = await fx.callers.coachA.sessions.createMany({ routineId: runRoutine, teamId, athleteIds: [athleteId], dates: [addDays(TODAY, -1)] })
    const [s2] = await fx.callers.coachA.sessions.createMany({ routineId: runRoutine, teamId, athleteIds: [athleteId], dates: [addDays(TODAY, -8)] })
    const [s3] = await fx.callers.coachA.sessions.createMany({ routineId: strengthRoutine, teamId, athleteIds: [athleteId], dates: [addDays(TODAY, -2)] })
    await fx.callers.athleteA.sessions.completeMySession({ sessionId: s1!.id, rpe: 7, comment: "Buenas piernas" })
    await fx.callers.athleteA.sessions.completeMySession({ sessionId: s2!.id, rpe: 5 })

    const h = await coach.ok<{ weeks: { from: string; to: string; sessions: { planned: number; completed: number }; disciplines: Disc[] & { rpe: { mean: number } }[]; comments: { comment: string }[] }[] }>("get_athlete_history", { athleteId, weeks: 3, endDate: TODAY })
    assert.equal(h.weeks.length, 3)
    assert.ok(h.weeks[0]!.from < h.weeks[2]!.from)
    for (const w of h.weeks) assert.equal(new Date(`${w.from}T00:00:00Z`).getUTCDay(), 1)
    const runs = h.weeks.flatMap((w) => w.disciplines).filter((d) => d.discipline === "run")
    assert.equal(runs.reduce((n, d) => n + d.sessions.planned, 0), 2)
    assert.equal(runs.reduce((n, d) => n + (d.minutes as { completed: number }).completed, 0), 10.4) // 2 × 5,2 min (zona 3 a 5:10/km, versión de 2026)
    assert.deepEqual(h.weeks.flatMap((w) => w.comments.map((c) => c.comment)), ["Buenas piernas"])
    // El atleta lee la suya; otro atleta o el coach de otro equipo, no
    assert.equal((await athlete.ok<{ weeks: unknown[] }>("get_athlete_history", { athleteId })).weeks.length, 4)
    assert.equal((await athlete.fail("get_athlete_history", { athleteId: fx.users.coachA.id })).code, "FORBIDDEN")
    assert.equal((await coachB.fail("get_athlete_history", { teamId, athleteId })).code, "FORBIDDEN")
    for (const weeks of [0, 9]) assert.equal((await coach.fail("get_athlete_history", { athleteId, weeks })).code, "INVALID_INPUT")
    assert.equal((await coach.ok<{ weeks: unknown[] }>("get_athlete_history", { athleteId, weeks: 8 })).weeks.length, 8)

    // list_assignments: coach
    const list = await coach.ok<{ assignments: Assignment[] }>("list_assignments", { athleteId })
    const run = list.assignments.find((a) => a.sessionId === s1!.id)!
    assert.equal(run.discipline, "run")
    assert.equal(run.estimate!.minutes, 5.2)
    assert.ok(run.lines!.length > 0)
    assert.equal(run.athletes![0]!.rpe, 7)
    assert.equal(run.athletes![0]!.comment, "Buenas piernas")
    assert.ok(run.athletes![0]!.completedAt)
    // Fuerza: salida sin los campos de resistencia
    const str = list.assignments.find((a) => a.sessionId === s3!.id)!
    for (const k of ["discipline", "estimate", "lines", "mine"]) assert.ok(!(k in str), `fuerza no trae ${k}`)
    assert.deepEqual(Object.keys(str.athletes![0]!).sort(), ["athleteId", "name", "status"])
    // list_assignments: atleta (solo lo suyo, su cierre en `mine`, sin athletes)
    const mine = await athlete.ok<{ assignments: Assignment[] }>("list_assignments", {})
    const own = mine.assignments.find((a) => a.sessionId === s1!.id)!
    assert.deepEqual([own.mine!.rpe, own.mine!.comment], [7, "Buenas piernas"])
    assert.ok(!("athletes" in own))
  })

  // ─── estimate_plan ────────────────────────────────────────────────────────────

  it("estimate_plan con draft (inline v2): sin atleta usa defaults (estimated); con atleta y startDate, las zonas cambian a mitad del plan", async () => {
    const draft = {
      weeks: 2,
      routines: [{ key: "r", name: "Rodaje 1 km", discipline: "run", endurance: run1k() }],
      workouts: [{ week: 1, weekday: 1, routineKey: "r" }, { week: 2, weekday: 1, routineKey: "r" }, { week: 2, weekday: 3, routineId: strengthRoutine }],
    }
    const generic = await coach.ok<PlanEst>("estimate_plan", { draft, startDate: "2027-03-01" })
    assert.equal(generic.estimated, true)
    assert.equal(generic.totals.sessions, 3)
    assert.equal(generic.weeks[0]!.from, "2027-03-01")
    assert.equal(generic.weeks[0]!.disciplines[0]!.minutes, 6) // 1 km a 6:00/km por defecto

    const withZones = await coach.ok<PlanEst>("estimate_plan", { draft, athleteId, startDate: "2027-03-01" })
    assert.equal(withZones.estimated, false)
    assert.equal(withZones.weeks[0]!.disciplines[0]!.minutes, 5.2) // versión 2026-01-01: 5:10/km
    assert.deepEqual(withZones.weeks[1]!.disciplines.map((d) => [d.discipline, d.sessions]), [["run", 1], ["strength", 1]])
    assert.equal(withZones.weeks[1]!.disciplines[0]!.minutes, 4) // desde 2027-03-08 la zona 3 es 4:00/km
    // Sin startDate (hoy) las dos semanas usan la versión vigente a esas fechas
    const nowish = await coach.ok<PlanEst>("estimate_plan", { draft, athleteId })
    assert.equal(nowish.startDate, TODAY)
  })

  it("estimate_plan con planId (guardado) respeta permisos; el borrador se valida igual que create_plan y no guarda nada", async () => {
    const plan = await coach.ok<{ planId: string }>("create_plan", {
      name: "Plan P4c", weeks: 1, routines: [{ key: "n", name: "Nado", discipline: "swim", endurance: { steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 400 }, target: { zone: 2 } }] } }],
      workouts: [{ week: 1, weekday: 2, routineKey: "n" }, { week: 1, weekday: 4, routineId: runRoutine }],
    })
    const est = await coach.ok<PlanEst>("estimate_plan", { planId: plan.planId, startDate: "2027-03-01" })
    assert.equal(est.planId, plan.planId)
    assert.deepEqual(est.totals.disciplines.map((d) => [d.discipline, d.sessions]), [["swim", 1], ["run", 1]])
    // El atleta (miembro) lo estima con sus zonas; con las de otro, no
    assert.equal((await athlete.ok<PlanEst>("estimate_plan", { planId: plan.planId, athleteId, startDate: "2027-03-01" })).estimated, true) // sin zonas de natación
    assert.equal((await athlete.fail("estimate_plan", { planId: plan.planId, athleteId: fx.users.coachA.id })).code, "FORBIDDEN")
    assert.equal((await coachB.fail("estimate_plan", { planId: plan.planId })).code, "FORBIDDEN")
    // Validación de borrador
    const bad = await coach.fail("estimate_plan", { draft: { weeks: 1, routines: [{ key: "x", name: "N", discipline: "run", endurance: { steps: [{ type: "step", phase: "main" }] } }], workouts: [{ week: 1, weekday: 1, routineKey: "x" }] } })
    assert.equal(bad.code, "INVALID_INPUT")
    assert.equal((await coach.fail("estimate_plan", { draft: { weeks: 1, workouts: [{ week: 2, weekday: 1, routineId: runRoutine }] } })).code, "INVALID_INPUT")
    assert.equal((await coach.fail("estimate_plan", {})).code, "INVALID_INPUT")
    assert.equal((await coach.fail("estimate_plan", { planId: plan.planId, draft: { weeks: 1, workouts: [] } })).code, "INVALID_INPUT")
    const plans = await coach.ok<{ plans: unknown[] }>("list_plans", {})
    assert.equal(plans.plans.length, 1)
  })

  it("fechas extremas: endDate y startDate fuera de 2000–2100 son INVALID_INPUT (tool) y BAD_REQUEST (tRPC)", async () => {
    for (const endDate of ["0001-01-03", "9999-12-31", "1999-12-31", "2101-01-01"]) {
      assert.equal((await coach.fail("get_athlete_history", { athleteId, endDate })).code, "INVALID_INPUT", endDate)
    }
    assert.equal((await coach.ok<{ weeks: unknown[] }>("get_athlete_history", { athleteId, weeks: 1, endDate: "2100-12-31" })).weeks.length, 1)
    const draft = { weeks: 1, workouts: [{ week: 1, weekday: 1, routineId: runRoutine }] }
    for (const startDate of ["9999-12-31", "0001-01-01"]) assert.equal((await coach.fail("estimate_plan", { draft, startDate })).code, "INVALID_INPUT", startDate)
    await assert.rejects(fx.callers.coachA.plans.estimate({ teamId, draft, startDate: "9999-12-31" } as never), (e: { code?: string }) => e.code === "BAD_REQUEST")
    await coach.ok("estimate_plan", { draft, startDate: "2100-12-31" })
  })

  it("estimate_plan: un atleta no estima borradores; planId con teamId se rechaza; rutina borrada cuenta en withoutRoutine", async () => {
    const draft = { weeks: 1, workouts: [{ week: 1, weekday: 1, routineId: runRoutine }] }
    assert.equal((await athlete.fail("estimate_plan", { draft })).code, "FORBIDDEN")
    assert.equal((await athlete.fail("estimate_plan", { teamId, draft })).code, "FORBIDDEN")
    const r = await coach.ok<{ routineId: string }>("create_routine", { name: "Para borrar", discipline: "run", endurance: run1k() })
    const plan = await coach.ok<{ planId: string }>("create_plan", { name: "Con rutina borrada", weeks: 1, workouts: [{ week: 1, weekday: 1, routineId: r.routineId }, { week: 1, weekday: 2, routineId: runRoutine }] })
    assert.equal((await coach.fail("estimate_plan", { planId: plan.planId, teamId })).code, "INVALID_INPUT")
    const [{ db }, { routine }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    await db.delete(routine).where(eq(routine.id, r.routineId))
    const est = await coach.ok<PlanEst & { withoutRoutine: number }>("estimate_plan", { planId: plan.planId, startDate: "2027-03-01" })
    assert.equal(est.withoutRoutine, 1)
    assert.equal(est.totals.sessions, 1)
  })

  // ─── Flags y whoami ───────────────────────────────────────────────────────────

  it("sin el flag endurance no aparecen las herramientas nuevas ni limits.endurance; con él, whoami los publica", async () => {
    const names = (await noFlag.client.listTools()).tools.map((t) => t.name)
    for (const n of ["get_athlete_zones", "set_athlete_zones", "get_athlete_history", "estimate_plan"]) assert.ok(!names.includes(n), n)
    assert.ok(names.includes("create_plan"))
    const w0 = await noFlag.ok<{ limits: Record<string, unknown> }>("whoami")
    assert.equal(w0.limits.endurance, undefined)
    const w1 = await coach.ok<{ limits: { endurance: { maxNodes: number; maxZones: number } } }>("whoami")
    assert.deepEqual([w1.limits.endurance.maxNodes, w1.limits.endurance.maxZones], [100, 10])
    assert.equal((await noFlag.call("get_athlete_zones", { athleteId })).isError, true)
  })
})

