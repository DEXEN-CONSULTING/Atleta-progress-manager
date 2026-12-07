// insights.athleteWeek (P3d, D38–D43): semana mixta contra Postgres, volumen/zonas contra estimate de @atleta/endurance,
// RPE/sRPE, comentarios, estimated, zonas que cambian a mitad de semana, validación de rango y permisos.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { estimate } from "@atleta/endurance"
import { TRPCError } from "@trpc/server"
import { callerFor, catalogExerciseIds, createFixtures, shareSessionWith, signUp, type Caller, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code

const uuid = () => crypto.randomUUID()
const DAY_MS = 86_400_000
const T = new Date().toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
const round1 = (n: number) => Math.round(n * 10) / 10

const step = (measure: EnduranceContent["steps"][number] extends infer S ? S extends { measure: infer M } ? M : never : never, target?: object) =>
  ({ type: "step", id: uuid(), phase: "main", measure, ...(target ? { target } : {}) }) as EnduranceContent["steps"][number]
const swimContent: EnduranceContent = { v: 2, format: "endurance", discipline: "swim", steps: [step({ kind: "distance", meters: 400 }, { zone: 2 })] }
const bikeContent: EnduranceContent = { v: 2, format: "endurance", discipline: "bike", steps: [step({ kind: "time", seconds: 1200 }, { powerPctFtp: 75 })] }
const runContent: EnduranceContent = { v: 2, format: "endurance", discipline: "run", steps: [step({ kind: "distance", meters: 5000 }, { zone: 3 })] }
// Z3 al ritmo dado (s/km); las demás zonas solo completan la numeración 1..3
const runZones = (pace: number) => [
  { zone: 1, paceMin: 400, paceMax: 420 },
  { zone: 2, paceMin: 350, paceMax: 370 },
  { zone: 3, paceMin: pace, paceMax: pace },
]

describe("insights.athleteWeek", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  let athlete2: Caller
  let athlete2Id: string
  const routines: Record<string, string> = {}
  const FROM = addDays(T, -10)
  const TO = addDays(T, 3)
  const zonesV1 = runZones(300)
  const zonesV2 = runZones(240)
  const V2_FROM = addDays(T, -7)
  let sessionIds: Record<string, string> = {}

  const assign = async (routineId: string, date: string, ids = [athleteId]) => {
    const [s] = await fx.callers.coachA.sessions.createMany({ routineId, teamId, athleteIds: [ids[0]!], dates: [date], position: 0 })
    // Cada asignación es de un solo atleta; la sesión compartida es una fila heredada que se arma a mano
    if (ids.length > 1) await shareSessionWith(s!.id, ids.slice(1))
    return s!.id
  }
  const week = (c: Caller, from = FROM, to = TO, who = athleteId) => c.insights.athleteWeek({ teamId, athleteId: who, from, to })
  const dis = (w: Awaited<ReturnType<typeof week>>, d: string) => w.disciplines.find((x) => x.discipline === d)!

  before(async () => {
    server = await startTestServer({ env: { FEATURE_ENDURANCE_USERS: "atleta-2-insights@test.local" } })
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    const { coachA, athleteA } = fx.callers
    const u2 = await signUp(server.baseUrl, "atleta-2-insights@test.local", "Atleta 2")
    athlete2 = await callerFor(u2)
    athlete2Id = u2.id
    const [{ db }, { team }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    await db.update(team).set({ maxAthletes: 6 }).where(eq(team.id, teamId))
    const { token } = await coachA.teams.generateInviteLink({ teamId })
    await athlete2.teams.joinViaInvite({ token })

    for (const [name, discipline, content] of [["Nado", "swim", swimContent], ["Bici", "bike", bikeContent], ["Carrera", "run", runContent]] as const) {
      routines[name] = (await coachA.routines.create({ teamId, name, discipline, content })).id
    }
    const exerciseId = (await catalogExerciseIds(1))[0]!
    routines.Fuerza = (await coachA.routines.create({
      teamId, name: "Fuerza",
      content: { v: 1, items: [{ type: "exercise", id: uuid(), exerciseId, order: 0, sets: [{ setNumber: 1, setType: "reps", targetReps: 5 }] } as never] },
    })).id

    // Las zonas de carrera cambian a mitad de semana; ciclismo con FTP; natación sin zonas (ritmo por defecto)
    await coachA.zones.set({ teamId, athleteId, discipline: "run", zones: zonesV1, effectiveFrom: addDays(T, -30) })
    await coachA.zones.set({ teamId, athleteId, discipline: "run", zones: zonesV2, effectiveFrom: V2_FROM })
    await coachA.zones.set({ teamId, athleteId, discipline: "bike", zones: [{ zone: 1, powerMin: 0, powerMax: 150 }], reference: { ftp: 240 }, effectiveFrom: addDays(T, -30) })

    const d = (n: number) => addDays(T, n)
    sessionIds = {
      swim: await assign(routines.Nado!, d(-10)),
      bike: await assign(routines.Bici!, d(-9)),
      run1: await assign(routines.Carrera!, d(-8)), // zonas v1
      strength: await assign(routines.Fuerza!, d(-7)), // zonas v2 desde aquí
      runSkipped: await assign(routines.Carrera!, d(-6)),
      runOverdue: await assign(routines.Carrera!, d(-5)),
      runCoachCancelled: await assign(routines.Carrera!, d(-4)),
      run2: await assign(routines.Carrera!, d(-3)),
      runFuture: await assign(routines.Carrera!, d(3)),
    }
    // Otro atleta del equipo: no debe mezclarse con el primero
    await assign(routines.Carrera!, d(-2), [athlete2Id])

    await athleteA.sessions.completeMySession({ sessionId: sessionIds.swim!, rpe: 6, comment: "Brazada fluida" })
    await athleteA.sessions.completeMySession({ sessionId: sessionIds.bike!, rpe: 8, comment: "Viento en contra" })
    await athleteA.sessions.completeMySession({ sessionId: sessionIds.run1!, rpe: 7 })
    await athleteA.sessions.activate({ id: sessionIds.strength! })
    await athleteA.sessions.completeMySession({ sessionId: sessionIds.strength!, rpe: 5, comment: "Piernas cargadas" })
    await athleteA.sessions.skipMyStep({ sessionId: sessionIds.runSkipped! })
    await coachA.sessions.cancel({ id: sessionIds.runCoachCancelled! })
    await athleteA.sessions.completeMySession({ sessionId: sessionIds.run2!, rpe: 4, comment: "  Suave  " })
  })

  after(async () => {
    await server?.close()
  })

  it("semana mixta: conteos por disciplina, cancelada por el coach fuera, cumplimiento sin futuras", async () => {
    const w = await week(fx.callers.coachA)
    assert.deepEqual(w.disciplines.map((x) => x.discipline), ["swim", "bike", "run", "strength"])
    assert.equal(w.today, T)
    assert.deepEqual(dis(w, "swim").sessions, { planned: 1, completed: 1, skipped: 0, pending: 0, overdue: 0 })
    assert.deepEqual(dis(w, "bike").sessions, { planned: 1, completed: 1, skipped: 0, pending: 0, overdue: 0 })
    // run: d-8 ok, d-6 saltada, d-5 vencida, d-3 ok, d+3 futura; la cancelada por el coach (d-4) no cuenta
    assert.deepEqual(dis(w, "run").sessions, { planned: 5, completed: 2, skipped: 1, pending: 2, overdue: 1 })
    assert.equal(dis(w, "run").compliancePct, 50)
    assert.equal(dis(w, "swim").compliancePct, 100)
    assert.deepEqual(dis(w, "strength").sessions, { planned: 1, completed: 1, skipped: 0, pending: 0, overdue: 0 })
    assert.deepEqual(w.totals.sessions, { planned: 8, completed: 5, skipped: 1, pending: 2, overdue: 1 })
    assert.equal(w.totals.compliancePct, round1((5 / 7) * 100))
  })

  it("sessions: todas las del rango con fecha del agregado, estado efectivo del atleta y estimate (D57)", async () => {
    const w = await week(fx.callers.coachA)
    const d = (n: number) => addDays(T, n)
    // Mismas sesiones que el agregado más la cancelada por el coach (d-4), por fecha
    assert.deepEqual(w.sessions.map((x) => [x.id, x.date, x.status]), [
      [sessionIds.swim, d(-10), "completed"],
      [sessionIds.bike, d(-9), "completed"],
      [sessionIds.run1, d(-8), "completed"],
      [sessionIds.strength, d(-7), "completed"],
      [sessionIds.runSkipped, d(-6), "skipped"],
      [sessionIds.runOverdue, d(-5), "missed"],
      [sessionIds.runCoachCancelled, d(-4), "cancelled"],
      [sessionIds.run2, d(-3), "completed"],
      [sessionIds.runFuture, d(3), "pending"],
    ])
    const counted = w.sessions.filter((x) => x.status !== "cancelled").length
    assert.equal(counted, w.totals.sessions.planned)
    const swim = w.sessions[0]!
    assert.deepEqual({ discipline: swim.discipline, name: swim.name, rpe: swim.rpe, comment: swim.comment }, { discipline: "swim", name: "Nado", rpe: 6, comment: "Brazada fluida" })
    const e = estimate(swimContent)
    assert.deepEqual(swim.estimate, { durationSeconds: e.durationSeconds, distanceMeters: e.distanceMeters, estimated: true })
    // Fuerza: sin estimate
    assert.equal(w.sessions.find((x) => x.id === sessionIds.strength)!.estimate, null)
    // La pendiente de hoy o futura no es "missed"; sin RPE ni comentario salen null
    const future = w.sessions.find((x) => x.id === sessionIds.runFuture)!
    assert.deepEqual({ rpe: future.rpe, comment: future.comment }, { rpe: null, comment: null })
    // El atleta lee lo mismo que el coach
    assert.deepEqual((await week(fx.callers.athleteA)).sessions, w.sessions)
  })

  it("teamWeek: una fila por atleta con cumplimiento, RPE y sRPE iguales a athleteWeek; solo el coach del equipo", async () => {
    const { coachA, coachB, athleteA } = fx.callers
    const team = await coachA.insights.teamWeek({ teamId, from: FROM, to: TO })
    const mine = team.find((r) => r.athleteId === athleteId)!
    const w = await week(coachA)
    assert.deepEqual({ ...mine, sessions: undefined }, {
      sessions: undefined,
      athleteId,
      name: mine.name,
      sessionsPlanned: 8,
      sessionsCompleted: 5,
      compliance: w.totals.compliancePct,
      rpeAvg: w.totals.rpe.mean,
      sRPE: w.totals.srpe.total,
    })
    assert.ok(mine.name.length > 0)
    assert.equal(mine.rpeAvg, 6)
    const other = team.find((r) => r.athleteId === athlete2Id)!
    const w2 = await week(coachA, FROM, TO, athlete2Id)
    assert.deepEqual([other.sessionsPlanned, other.sessionsCompleted, other.compliance, other.rpeAvg, other.sRPE], [1, 0, 0, null, null])
    assert.equal(other.sessionsPlanned, w2.totals.sessions.planned)
    // Los coaches no son atletas; un rango vacío da planeadas 0 y cumplimiento null
    assert.ok(!team.some((r) => r.athleteId === fx.users.coachA.id))
    const empty = await coachA.insights.teamWeek({ teamId, from: addDays(T, -60), to: addDays(T, -40) })
    assert.ok(empty.every((r) => r.sessionsPlanned === 0 && r.compliance === null && r.rpeAvg === null && r.sRPE === null))
    await assert.rejects(athleteA.insights.teamWeek({ teamId, from: FROM, to: TO }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.insights.teamWeek({ teamId, from: FROM, to: TO }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachA.insights.teamWeek({ teamId, from: TO, to: FROM }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.insights.teamWeek({ teamId, from: addDays(T, -63), to: T }), isTrpc("BAD_REQUEST"))
    await assert.doesNotReject(coachA.insights.teamWeek({ teamId, from: addDays(T, -62), to: T }))
  })

  it("minutos, metros y zonas coinciden con estimate y las zonas vigentes de cada fecha (cambian a mitad de semana)", async () => {
    const w = await week(fx.callers.coachA)
    const e1 = estimate(runContent, zonesV1)
    const e2 = estimate(runContent, zonesV2)
    assert.equal(e1.estimated, false)
    assert.notEqual(e1.durationSeconds, e2.durationSeconds)
    const run = dis(w, "run")
    // planeadas: d-8 con v1; d-6, d-5, d-3 y d+3 con v2. Completadas: d-8 (v1) y d-3 (v2)
    assert.deepEqual(run.minutes, { planned: round1((e1.durationSeconds + 4 * e2.durationSeconds) / 60), completed: round1((e1.durationSeconds + e2.durationSeconds) / 60) })
    assert.deepEqual(run.meters, { planned: Math.round(e1.distanceMeters + 4 * e2.distanceMeters), completed: Math.round(e1.distanceMeters + e2.distanceMeters) })
    assert.equal(run.byZone?.length, 1)
    assert.deepEqual(run.byZone![0], {
      zone: 3,
      plannedMinutes: round1((e1.byZone[3]!.seconds + 4 * e2.byZone[3]!.seconds) / 60),
      plannedMeters: Math.round(e1.byZone[3]!.meters + 4 * e2.byZone[3]!.meters),
      completedMinutes: round1((e1.byZone[3]!.seconds + e2.byZone[3]!.seconds) / 60),
      completedMeters: Math.round(e1.byZone[3]!.meters + e2.byZone[3]!.meters),
    })
    assert.equal(run.estimated, false)

    const swim = estimate(swimContent)
    assert.equal(dis(w, "swim").minutes?.planned, round1(swim.durationSeconds / 60))
    assert.equal(dis(w, "swim").meters?.completed, Math.round(swim.distanceMeters))
    assert.deepEqual(dis(w, "swim").byZone?.map((z) => z.zone), [2])
    const bike = estimate(bikeContent, undefined, { ftp: 240 })
    assert.equal(dis(w, "bike").minutes?.completed, round1(bike.durationSeconds / 60))

    const sum = (f: (d: typeof run) => number) => ["swim", "bike", "run"].reduce((a, d) => a + f(dis(w, d)), 0)
    assert.equal(w.totals.minutes.planned, round1(sum((d) => d.minutes!.planned)))
    assert.equal(w.totals.meters.completed, sum((d) => d.meters!.completed))
    // Fuerza: solo conteos, sin volumen
    assert.equal(dis(w, "strength").minutes, null)
    assert.equal(dis(w, "strength").meters, null)
    assert.equal(dis(w, "strength").byZone, null)
  })

  it("RPE medio y sRPE (RPE × minutos programados); fuerza cuenta RPE pero no sRPE", async () => {
    const w = await week(fx.callers.coachA)
    const e1 = estimate(runContent, zonesV1)
    const e2 = estimate(runContent, zonesV2)
    const run = dis(w, "run")
    assert.deepEqual(run.rpe, { count: 2, mean: 5.5, ecs: 2.8 })
    assert.deepEqual(run.srpe, { sessions: 2, total: Math.round((7 * e1.durationSeconds + 4 * e2.durationSeconds) / 60) })
    assert.deepEqual(dis(w, "strength").rpe, { count: 1, mean: 5, ecs: 2.5 })
    assert.deepEqual(dis(w, "strength").srpe, { sessions: 0, total: null })
    assert.deepEqual(w.totals.rpe, { count: 5, mean: round1((6 + 8 + 7 + 5 + 4) / 5), ecs: 3 })
    const swimMin = estimate(swimContent).durationSeconds / 60
    const bikeMin = estimate(bikeContent, undefined, { ftp: 240 }).durationSeconds / 60
    assert.equal(w.totals.srpe.total, Math.round(6 * swimMin + 8 * bikeMin + (7 * e1.durationSeconds + 4 * e2.durationSeconds) / 60))
    assert.equal(w.totals.srpe.sessions, 4)
  })

  it("comentarios de las completadas, con fecha, sesión, nombre, disciplina y RPE, en orden", async () => {
    const w = await week(fx.callers.coachA)
    assert.deepEqual(w.comments, [
      { date: addDays(T, -10), sessionId: sessionIds.swim, name: "Nado", discipline: "swim", rpe: 6, ecs: 3, comment: "Brazada fluida" },
      { date: addDays(T, -9), sessionId: sessionIds.bike, name: "Bici", discipline: "bike", rpe: 8, ecs: 4, comment: "Viento en contra" },
      { date: addDays(T, -7), sessionId: sessionIds.strength, name: "Fuerza", discipline: "strength", rpe: 5, ecs: 2.5, comment: "Piernas cargadas" },
      { date: addDays(T, -3), sessionId: sessionIds.run2, name: "Carrera", discipline: "run", rpe: 4, ecs: 2, comment: "Suave" },
    ])
  })

  it("estimated: true con ritmo por defecto (natación sin zonas), false si las zonas cubren la sesión", async () => {
    const { coachA } = fx.callers
    const swim = await week(coachA, FROM, FROM)
    assert.equal(dis(swim, "swim").estimated, true)
    assert.equal(swim.totals.estimated, true)
    const run = await week(coachA, addDays(T, -8), addDays(T, -8))
    assert.equal(dis(run, "run").estimated, false)
    assert.equal(run.totals.estimated, false)
    assert.equal((await week(coachA)).totals.estimated, true)
  })

  it("rango vacío, aislamiento entre atletas y fecha de las sesiones sin scheduledDate", async () => {
    const { coachA } = fx.callers
    const empty = await week(coachA, addDays(T, -60), addDays(T, -40))
    assert.equal(empty.totals.sessions.planned, 0)
    assert.equal(empty.totals.compliancePct, null)
    assert.deepEqual(empty.comments, [])
    // El segundo atleta solo tiene su carrera de d-2 (pendiente vencida)
    const other = await week(coachA, FROM, TO, athlete2Id)
    assert.deepEqual(dis(other, "run").sessions, { planned: 1, completed: 0, skipped: 0, pending: 1, overdue: 1 })
    assert.equal(other.totals.sessions.planned, 1)
    // Una sesión "Ahora" (sin fecha) cae en el día UTC en que se creó
    const now = await coachA.sessions.create({ routineId: routines.Carrera!, teamId, athleteIds: [athlete2Id] })
    const w = await week(coachA, T, T, athlete2Id)
    assert.equal(w.totals.sessions.planned, 1)
    assert.equal(dis(w, "run").sessions.pending, 1)
    assert.ok(now)
  })

  it("rango inválido: from > to y más de 62 días son BAD_REQUEST; 62 días exactos vale", async () => {
    const { coachA } = fx.callers
    await assert.rejects(week(coachA, TO, FROM), isTrpc("BAD_REQUEST"))
    await assert.rejects(week(coachA, addDays(T, -63), T), isTrpc("BAD_REQUEST"))
    await assert.doesNotReject(week(coachA, addDays(T, -62), T))
    await assert.rejects(coachA.insights.athleteWeek({ teamId, athleteId, from: "2026-13-01", to: "2026-13-02" }), isTrpc("BAD_REQUEST"))
  })

  it("permisos: coach del equipo y el propio atleta sí; otro equipo, atleta a otro y sin flag no", async () => {
    const { coachA, coachB, athleteA, noMcp } = fx.callers
    assert.equal((await week(athleteA)).totals.sessions.planned, 8)
    assert.deepEqual(await week(athleteA), await week(coachA))
    // Atleta pidiendo a otro (otro atleta o el coach)
    await assert.rejects(week(athleteA, FROM, TO, athlete2Id), isTrpc("FORBIDDEN"))
    await assert.rejects(week(athleteA, FROM, TO, fx.users.coachA.id), isTrpc("FORBIDDEN"))
    // Coach de otro equipo
    await assert.rejects(week(coachB), isTrpc("FORBIDDEN"))
    // Atleta del equipo sin el flag (athlete2 sí lo tiene; noMcp no tiene ninguno) y atleta fuera del equipo
    await assert.rejects(week(noMcp), isTrpc("FORBIDDEN"))
    await assert.rejects(week(coachA, FROM, TO, fx.users.coachB.id), isTrpc("NOT_FOUND"))
    // Otro atleta con flag lee lo suyo pero no lo del primero
    await assert.rejects(week(athlete2), isTrpc("FORBIDDEN"))
    assert.equal((await week(athlete2, FROM, TO, athlete2Id)).totals.sessions.planned, 2)
  })

  it("sesión \"Ahora\" vieja y pendiente: cae en hoy (como myCalendar), no es vencida y no aparece en la semana pasada", async () => {
    const { coachA } = fx.callers
    const [{ db }, { trainingSession }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    const before = await week(coachA, addDays(T, -1), T, athlete2Id)
    const s = await coachA.sessions.create({ routineId: routines.Carrera!, teamId, athleteIds: [athlete2Id] })
    const id = (Array.isArray(s) ? s[0] : s)!.id
    // Creada hace 5 días y sin fecha
    await db.update(trainingSession).set({ scheduledDate: null, startedAt: new Date(Date.now() - 5 * DAY_MS) }).where(eq(trainingSession.id, id))
    const cur = await week(coachA, addDays(T, -1), T, athlete2Id)
    assert.equal(dis(cur, "run").sessions.planned, dis(before, "run").sessions.planned + 1)
    assert.equal(dis(cur, "run").sessions.overdue, dis(before, "run").sessions.overdue)
    const past = await week(coachA, addDays(T, -8), addDays(T, -3), athlete2Id)
    assert.equal(past.totals.sessions.planned, 0)
  })

  it("cancelaciones: cancelada por el coach fuera; tras un salto o con cancelAthlete cuenta como saltada (D38)", async () => {
    const { coachA, athlete2: _ } = { ...fx.callers, athlete2 }
    const d4 = addDays(T, -4)
    const a = await assign(routines.Carrera!, d4, [athlete2Id])
    await athlete2.sessions.skipMyStep({ sessionId: a })
    assert.equal(dis(await week(coachA, d4, d4, athlete2Id), "run").sessions.skipped, 1)
    // Saltar ya cerró el padre como cancelado; que el coach lo cancele después no cambia nada (sigue saltada)
    await coachA.sessions.cancel({ id: a })
    assert.deepEqual(dis(await week(coachA, d4, d4, athlete2Id), "run").sessions, { planned: 1, completed: 0, skipped: 1, pending: 0, overdue: 0 })
    // Cancelada por el coach sin que el atleta la haya saltado: fuera
    const b = await assign(routines.Carrera!, d4, [athlete2Id])
    await coachA.sessions.cancel({ id: b })
    assert.equal(dis(await week(coachA, d4, d4, athlete2Id), "run").sessions.planned, 1)

    // Evaluación: cancelAthlete deja al atleta en "cancelled", indistinguible de un salto
    const d1 = addDays(T, -1)
    const ev = await coachA.routines.create({ teamId, name: "Eval insights", category: "evaluation", content: { v: 1, items: [] } })
    const [es] = await coachA.sessions.createMany({ routineId: ev.id, teamId, athleteIds: [athlete2Id], dates: [d1] })
    const base = (await week(coachA, d1, d1, athlete2Id)).disciplines.find((x) => x.discipline === "strength")!.sessions
    assert.equal(base.planned, 1)
    // El propio atleta sin el flag `evaluation` no la ve
    assert.equal(dis(await week(athlete2, d1, d1, athlete2Id), "strength").sessions.planned, 0)
    await coachA.sessions.cancelAthlete({ sessionId: es!.id, athleteId: athlete2Id })
    assert.equal(dis(await week(coachA, d1, d1, athlete2Id), "strength").sessions.skipped, 1)
  })

  it("varias personas en la misma sesión: solo cuenta el atleta pedido", async () => {
    const { coachA, athleteA } = fx.callers
    const d = addDays(T, -12)
    const id = await assign(routines.Carrera!, d, [athleteId, athlete2Id])
    await athleteA.sessions.completeMySession({ sessionId: id, rpe: 9, comment: "Solo mío" })
    const mine = await week(coachA, d, d)
    assert.deepEqual(mine.totals.sessions, { planned: 1, completed: 1, skipped: 0, pending: 0, overdue: 0 })
    assert.equal(mine.comments.length, 1)
    const other = await week(coachA, d, d, athlete2Id)
    assert.deepEqual(other.totals.sessions, { planned: 1, completed: 0, skipped: 0, pending: 1, overdue: 1 })
    assert.equal(other.totals.rpe.count, 0)
    assert.deepEqual(other.comments, [])
  })

  it("atleta completada y padre cancelado después por el coach: sigue completada, con su RPE, en athleteWeek y teamWeek", async () => {
    const { coachA, athleteA } = fx.callers
    const [{ db }, { trainingSession }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    const d = addDays(T, -20)
    const id = await assign(routines.Carrera!, d)
    await athleteA.sessions.completeMySession({ sessionId: id, rpe: 7 })
    // El coach cancela el padre después (si la API lo rechaza, se fuerza en BD: lo que importa es la fila del atleta)
    await coachA.sessions.cancel({ id }).catch(() => undefined)
    await db.update(trainingSession).set({ status: "cancelled" }).where(eq(trainingSession.id, id))
    const w = await week(coachA, d, d)
    assert.deepEqual(w.sessions.map((x) => [x.id, x.status, x.rpe]), [[id, "completed", 7]])
    assert.deepEqual(w.totals.sessions, { planned: 1, completed: 1, skipped: 0, pending: 0, overdue: 0 })
    const row = (await coachA.insights.teamWeek({ teamId, from: d, to: d })).find((r) => r.athleteId === athleteId)!
    assert.deepEqual([row.sessionsPlanned, row.sessionsCompleted, row.rpeAvg], [1, 1, 7])
  })

  it("cancelada por el coach sin scheduledDate: no cae en hoy, queda en su día de creación y no cuenta", async () => {
    const { coachA } = fx.callers
    const [{ db }, { trainingSession }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    const created = addDays(T, -25)
    const s = await coachA.sessions.create({ routineId: routines.Carrera!, teamId, athleteIds: [athleteId] })
    const id = (Array.isArray(s) ? s[0] : s)!.id
    await db.update(trainingSession).set({ scheduledDate: null, startedAt: new Date(`${created}T12:00:00Z`) }).where(eq(trainingSession.id, id))
    await coachA.sessions.cancel({ id })
    // Hoy: no aparece (antes caía aquí por "sin fecha y pendiente")
    const today = await week(coachA, T, T)
    assert.equal(today.sessions.find((x) => x.id === id), undefined)
    assert.equal(today.totals.sessions.planned, 0)
    // Su día de creación: listada como cancelled, sin contar
    const onCreated = await week(coachA, created, created)
    assert.deepEqual(onCreated.sessions.map((x) => [x.id, x.date, x.status]), [[id, created, "cancelled"]])
    assert.equal(onCreated.totals.sessions.planned, 0)
  })

  it("sesión compartida (uno salta, otro completa): estados independientes en athleteWeek y cifras coherentes en teamWeek", async () => {
    const { coachA, athleteA } = fx.callers
    const d = addDays(T, -22)
    const id = await assign(routines.Carrera!, d, [athleteId, athlete2Id])
    await athleteA.sessions.skipMyStep({ sessionId: id })
    await athlete2.sessions.completeMySession({ sessionId: id, rpe: 6 })
    const a = await week(coachA, d, d)
    const b = await week(coachA, d, d, athlete2Id)
    assert.deepEqual(a.sessions.map((x) => [x.id, x.status, x.rpe]), [[id, "skipped", null]])
    assert.deepEqual(b.sessions.map((x) => [x.id, x.status, x.rpe]), [[id, "completed", 6]])
    const team = await coachA.insights.teamWeek({ teamId, from: d, to: d })
    const ra = team.find((r) => r.athleteId === athleteId)!
    const rb = team.find((r) => r.athleteId === athlete2Id)!
    assert.deepEqual([ra.sessionsPlanned, ra.sessionsCompleted, ra.compliance, ra.rpeAvg], [1, 0, 0, null])
    assert.deepEqual([rb.sessionsPlanned, rb.sessionsCompleted, rb.compliance, rb.rpeAvg], [1, 1, 100, 6])
    assert.equal(rb.sRPE, b.totals.srpe.total)
  })

  it("coach selfAthlete pidiéndose a sí mismo; ex-miembro FORBIDDEN; 63 días exactos BAD_REQUEST", async () => {
    const { coachA } = fx.callers
    const me = fx.users.coachA.id
    await assert.rejects(week(coachA, FROM, TO, me), isTrpc("NOT_FOUND"))
    await coachA.teams.toggleSelfTraining({ teamId, enabled: true })
    const own = await week(coachA, FROM, TO, me)
    assert.equal(own.totals.sessions.planned, 0)
    await assert.rejects(week(coachA, addDays(T, -63), T), isTrpc("BAD_REQUEST"))
    // Ex-miembro: ya no es del equipo
    await coachA.teams.removeMember({ teamId, userId: athlete2Id })
    await assert.rejects(week(athlete2, FROM, TO, athlete2Id), isTrpc("FORBIDDEN"))
    await assert.rejects(week(coachA, FROM, TO, athlete2Id), isTrpc("NOT_FOUND"))
  })
})
