// Lecturas de sesiones de resistencia (P3b): estimate/lines con las zonas vigentes del atleta (por fecha, equipo y
// versión), %FTP a W, calendario, vista del coach con varios atletas, proyección del content (D27) e insertIndex
// del coach sin flag (hueco de P3a).

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { callerFor, catalogExerciseIds, createFixtures, shareSessionWith, signUp, type Caller, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code

const uuid = () => crypto.randomUUID()
const DAY_MS = 86_400_000
const today = () => new Date().toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)

// 1 km en Z3: sin zonas 6:00/km (estimado); con zonas, el ritmo medio de la Z3
const runContent: EnduranceContent = {
  v: 2, format: "endurance", discipline: "run",
  steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "distance", meters: 1000 }, target: { zone: 3 } }],
}
const bikeContent: EnduranceContent = {
  v: 2, format: "endurance", discipline: "bike",
  steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "time", seconds: 1200 }, target: { powerPctFtp: 75 } }],
}
const runZones = (pace: number, hr: number) =>
  [1, 2, 3, 4, 5].map((z) => ({ zone: z, paceMin: z === 3 ? pace - 10 : 400 - z * 20, paceMax: z === 3 ? pace + 10 : 410 - z * 20, hrMin: z === 3 ? hr : 100 + z, hrMax: z === 3 ? hr + 10 : 105 + z }))

describe("lecturas de resistencia con zonas (P3b)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  let athlete2: Caller
  let athlete2Id: string
  let runRoutine: string
  let bikeRoutine: string
  let strengthRoutine: string
  const sessions: Record<string, string> = {}

  const T = today()
  const dPre = addDays(T, -100) // antes de cualquier versión
  const dV1 = addDays(T, -20) // versión 1 (desde T-60)
  const dV2 = addDays(T, -5) // versión 2 (desde T-10)
  const dFuture = addDays(T, 3)

  before(async () => {
    server = await startTestServer({ env: { FEATURE_ENDURANCE_USERS: "atleta-2@test.local" } })
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    const u = await signUp(server.baseUrl, "atleta-2@test.local", "Atleta 2")
    athlete2 = await callerFor(u)
    athlete2Id = u.id
    const [{ db }, { team }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    await db.update(team).set({ maxAthletes: 5 }).where(eq(team.id, teamId))
    const { token } = await fx.callers.coachA.teams.generateInviteLink({ teamId })
    await athlete2.teams.joinViaInvite({ token })

    const { coachA } = fx.callers
    runRoutine = (await coachA.routines.create({ teamId, name: "Carrera Z3", discipline: "run", content: runContent })).id
    bikeRoutine = (await coachA.routines.create({ teamId, name: "Bici FTP", discipline: "bike", content: bikeContent })).id
    const exerciseId = (await catalogExerciseIds(1))[0]!
    strengthRoutine = (await coachA.routines.create({
      teamId, name: "Fuerza",
      content: { v: 1, items: [{ type: "exercise", id: uuid(), exerciseId, order: 0, sets: [{ setNumber: 1, setType: "reps", targetReps: 5 }] } as never] },
    })).id

    // Dos versiones de zonas de carrera y una de ciclismo con FTP
    await coachA.zones.set({ teamId, athleteId, discipline: "run", zones: runZones(300, 150), effectiveFrom: addDays(T, -60) })
    await coachA.zones.set({ teamId, athleteId, discipline: "run", zones: runZones(270, 160), effectiveFrom: addDays(T, -10) })
    await coachA.zones.set({ teamId, athleteId, discipline: "bike", zones: [{ zone: 1, powerMin: 0, powerMax: 150 }], reference: { ftp: 240 }, effectiveFrom: addDays(T, -60) })

    const one = async (key: string, routineId: string, date: string, ids = [athleteId]) => {
      const [s] = await coachA.sessions.createMany({ routineId, teamId, athleteIds: [ids[0]!], dates: [date] })
      // Cada asignación es de un solo atleta; la sesión compartida es una fila heredada que se arma a mano
      if (ids.length > 1) await shareSessionWith(s!.id, ids.slice(1))
      sessions[key] = s!.id
    }
    await one("pre", runRoutine, dPre)
    await one("v1", runRoutine, dV1)
    await one("v2", runRoutine, dV2)
    await one("future", runRoutine, dFuture)
    await one("bikePre", bikeRoutine, dPre)
    await one("bike", bikeRoutine, dV2)
    await one("strength", strengthRoutine, dV2)
    await one("multi", runRoutine, dV2, [athleteId, athlete2Id])
  })

  after(async () => {
    await server?.close()
  })

  it("estimate/lines con la versión de zonas vigente en la fecha de la sesión (estimated solo sin zonas)", async () => {
    const { athleteA } = fx.callers
    const pre = await athleteA.sessions.get({ id: sessions.pre! })
    assert.equal(pre.estimate?.estimated, true)
    assert.equal(pre.estimate?.durationSeconds, 360)
    assert.deepEqual(pre.lines, ["1 km Z3"])

    const v1 = await athleteA.sessions.get({ id: sessions.v1! })
    assert.equal(v1.estimate?.estimated, false)
    assert.equal(v1.estimate?.durationSeconds, 300)
    assert.deepEqual(v1.lines, ["1 km Z3 (150–160 lpm)"])

    const v2 = await athleteA.sessions.get({ id: sessions.v2! })
    assert.equal(v2.estimate?.estimated, false)
    assert.equal(v2.estimate?.durationSeconds, 270)
    assert.deepEqual(v2.lines, ["1 km Z3 (160–170 lpm)"])
    // Una sesión futura usa la versión ya vigente (la 2)
    assert.equal((await athleteA.sessions.get({ id: sessions.future! })).estimate?.durationSeconds, 270)
  })

  it("ciclismo: %FTP a W con el ftp de las zonas vigentes; sin zonas, sin W", async () => {
    const { athleteA } = fx.callers
    assert.deepEqual((await athleteA.sessions.get({ id: sessions.bike! })).lines, ["20 min 75 % FTP (≈ 180 W)"])
    assert.deepEqual((await athleteA.sessions.get({ id: sessions.bikePre! })).lines, ["20 min 75 % FTP"])
  })

  it("myList, myPending y myCalendar usan las zonas propias y no devuelven el content v2", async () => {
    const { athleteA } = fx.callers
    const list = await athleteA.sessions.myList({ teamId })
    const pending = await athleteA.sessions.myPending()
    for (const rows of [list, pending]) {
      const byId = new Map(rows.map((r) => [r.id, r]))
      assert.equal(byId.get(sessions.v1!)?.estimate?.durationSeconds, 300)
      assert.equal(byId.get(sessions.v2!)?.estimate?.durationSeconds, 270)
      assert.equal(byId.get(sessions.pre!)?.estimate?.estimated, true)
      assert.deepEqual(byId.get(sessions.bike!)?.lines, ["20 min 75 % FTP (≈ 180 W)"])
      assert.equal(byId.get(sessions.v2!)?.discipline, "run")
      for (const r of rows) assert.ok(!("content" in r))
    }

    const cal = await athleteA.sessions.myCalendar({ from: addDays(T, -30), to: addDays(T, 5) })
    const c = new Map(cal.map((i) => [i.sessionId, i]))
    assert.equal(c.get(sessions.v1!)?.estimate?.durationSeconds, 300)
    assert.equal(c.get(sessions.v1!)?.estimate?.estimated, false)
    assert.equal(c.get(sessions.v2!)?.estimate?.durationSeconds, 270)
    assert.equal(c.get(sessions.future!)?.estimate?.durationSeconds, 270)
    assert.equal(c.get(sessions.v2!)?.discipline, "run")
    assert.equal(c.get(sessions.bike!)?.discipline, "bike")
    // Fuera del rango no sale (la de antes de las zonas está a 100 días)
    assert.ok(!c.has(sessions.pre!))
    const wide = await athleteA.sessions.myCalendar({ from: addDays(T, -100), to: addDays(T, -100) })
    assert.equal(wide.find((i) => i.sessionId === sessions.pre!)?.estimate?.estimated, true)
    // Mismo resultado que sessions.get
    const got = await athleteA.sessions.get({ id: sessions.v2! })
    assert.deepEqual(c.get(sessions.v2!)?.estimate, got.estimate)
  })

  it("fuerza no cambia: estimate y lines null, content y endurance null", async () => {
    const { athleteA, coachA } = fx.callers
    const g = await athleteA.sessions.get({ id: sessions.strength! })
    assert.equal(g.discipline, "strength")
    assert.equal(g.estimate, null)
    assert.equal(g.lines, null)
    assert.equal(g.endurance, null)
    assert.equal((g.content as { items: unknown[] }).items.length, 1)
    const c = (await athleteA.sessions.myCalendar({ from: dV2, to: dV2 })).find((i) => i.sessionId === sessions.strength!)
    assert.equal(c?.discipline, "strength")
    assert.equal(c?.estimate, null)
    assert.equal(c?.exerciseCount, 1)
    for (const r of [(await athleteA.sessions.myList({ teamId })).find((x) => x.id === sessions.strength!), (await coachA.sessions.list({ teamId })).find((x) => x.id === sessions.strength!)]) {
      assert.equal(r?.estimate, null)
      assert.equal(r?.lines, null)
      assert.equal(r?.discipline, "strength")
    }
  })

  it("sessions.get: content placeholder v1 y el contenido v2 en endurance; create/createMany/createSequence igual", async () => {
    const { athleteA, coachA } = fx.callers
    const g = await athleteA.sessions.get({ id: sessions.v2! })
    assert.deepEqual(g.content, { v: 1, items: [] })
    assert.deepEqual(g.endurance, runContent)
    assert.equal(g.discipline, "run")

    const created = await coachA.sessions.create({ routineId: runRoutine, teamId, athleteIds: [athleteId], scheduledDate: addDays(T, 40) })
    assert.deepEqual(created.content, { v: 1, items: [] })
    assert.deepEqual(created.endurance, runContent)
    const many = await coachA.sessions.createMany({ routineId: runRoutine, teamId, athleteIds: [athleteId], dates: [addDays(T, 41)] })
    assert.deepEqual(many[0]!.endurance, runContent)
    assert.deepEqual(many[0]!.content, { v: 1, items: [] })
    const seq = await coachA.sessions.createSequence({ teamId, athleteIds: [athleteId], dates: [addDays(T, 42)], steps: [{ routineId: runRoutine }, { routineId: strengthRoutine }] })
    assert.deepEqual(seq.map((s) => s.endurance !== null), [true, false])
    assert.deepEqual(seq[0]!.content, { v: 1, items: [] })
    assert.equal((seq[1]!.content as { items: unknown[] }).items.length, 1)
    // cancelar también proyecta
    const cancelled = await coachA.sessions.cancel({ id: created.id })
    assert.deepEqual(cancelled?.content, { v: 1, items: [] })
    assert.deepEqual(cancelled?.endurance, runContent)
  })

  it("coach con varios atletas: sin athleteId no hay zonas; con athleteId, las de ese atleta", async () => {
    const { coachA, athleteA } = fx.callers
    // Un solo atleta: se usan sus zonas sin pedir athleteId
    assert.equal((await coachA.sessions.get({ id: sessions.v2! })).estimate?.durationSeconds, 270)
    // Varios: sin zonas, marcado estimated
    const none = await coachA.sessions.get({ id: sessions.multi! })
    assert.equal(none.estimate?.estimated, true)
    assert.equal(none.estimate?.durationSeconds, 360)
    assert.deepEqual(none.lines, ["1 km Z3"])
    // Con athleteId
    const withA = await coachA.sessions.get({ id: sessions.multi!, athleteId })
    assert.equal(withA.estimate?.estimated, false)
    assert.equal(withA.estimate?.durationSeconds, 270)
    assert.deepEqual(withA.lines, ["1 km Z3 (160–170 lpm)"])
    // Un atleta sin zonas definidas sigue estimated
    assert.equal((await coachA.sessions.get({ id: sessions.multi!, athleteId: athlete2Id })).estimate?.estimated, true)
    // Atleta no asignado
    await assert.rejects(coachA.sessions.get({ id: sessions.v2!, athleteId: athlete2Id }), isTrpc("BAD_REQUEST"))
    // Un atleta no puede pedir las zonas de otro; las suyas, sí
    await assert.rejects(athleteA.sessions.get({ id: sessions.multi!, athleteId: athlete2Id }), isTrpc("FORBIDDEN"))
    assert.equal((await athleteA.sessions.get({ id: sessions.multi!, athleteId })).estimate?.durationSeconds, 270)
    // Sin athleteId un atleta usa las suyas aunque la sesión tenga más gente
    assert.equal((await athleteA.sessions.get({ id: sessions.multi! })).estimate?.durationSeconds, 270)

    // list: con varios atletas sin zonas; con el filtro athleteId, las de ese atleta; con uno solo, las suyas
    const range = { teamId, from: dV2, to: dV2 }
    const listed = await coachA.sessions.list(range)
    assert.equal(listed.find((r) => r.id === sessions.multi!)?.estimate?.estimated, true)
    assert.equal(listed.find((r) => r.id === sessions.v2!)?.estimate?.durationSeconds, 270)
    assert.ok(listed.every((r) => !("content" in r)))
    const filtered = await coachA.sessions.list({ ...range, athleteId })
    assert.equal(filtered.find((r) => r.id === sessions.multi!)?.estimate?.durationSeconds, 270)
    assert.deepEqual(filtered.find((r) => r.id === sessions.multi!)?.lines, ["1 km Z3 (160–170 lpm)"])
  })

  it("myProgress de una sesión de resistencia devuelve el shape vacío sin tocar el contenido v2; fuerza intacta", async () => {
    const { athleteA } = fx.callers
    const e = await athleteA.sessions.myProgress({ sessionId: sessions.v2! })
    assert.equal(e.id, sessions.v2)
    assert.equal(e.routineName, "Carrera Z3")
    assert.deepEqual(e.exercises, [])
    // Nuevo shape: discipline, lines y estimate con las zonas vigentes del atleta en la fecha de la sesión
    assert.equal(e.discipline, "run")
    assert.deepEqual(e.lines, ["1 km Z3 (160–170 lpm)"])
    assert.equal(e.estimate?.estimated, false)
    const old = await athleteA.sessions.myProgress({ sessionId: sessions.pre! })
    assert.equal(old.discipline, "run")
    assert.equal(old.estimate?.estimated, true)
    assert.ok(!("content" in e) && !("endurance" in e))
    const f = await athleteA.sessions.myProgress({ sessionId: sessions.strength! })
    assert.equal(f.routineName, "Fuerza")
    assert.equal(f.exercises.length, 1)
    assert.equal(f.discipline, "strength")
    assert.equal(f.lines, null)
    assert.equal(f.estimate, null)
  })

  it("getZonesForDates resuelve igual que getEffectiveZones", async () => {
    const { getEffectiveZones, getZonesForDates } = await import("../../src/services/athlete-zones")
    const dates = [dPre, addDays(T, -61), addDays(T, -60), addDays(T, -11), addDays(T, -10), dV2, T, dFuture, addDays(T, 400)]
    for (const who of [athleteId, athlete2Id]) {
      const resolve = await getZonesForDates(who, teamId, ["run", "bike", "swim"], dates)
      for (const discipline of ["run", "bike", "swim"] as const) {
        for (const date of dates) {
          const one = await getEffectiveZones(who, teamId, discipline, date)
          assert.deepEqual(resolve(discipline, date), one, `${who} ${discipline} ${date}`)
        }
      }
    }
    // Otro equipo no ve las zonas (D24)
    const other = await getZonesForDates(athleteId, fx.teams.b.id, ["run"], [T])
    assert.equal(other("run", T), null)
  })

  it("el índice visible se traduce a la posición real y no desordena lo visible", async () => {
    const { noMcp } = fx.callers
    const { db } = await import("@atleta/db/client")
    const { athleteSession, routine, trainingSession } = await import("@atleta/db/schema")
    const { asc, eq } = await import("drizzle-orm")
    const own = await noMcp.teams.create({ name: "Equipo sin endurance" })
    const u = await signUp(server.baseUrl, "atleta-3@test.local", "Atleta 3")
    await callerFor(u).then(async (c) => c.teams.joinViaInvite(await noMcp.teams.generateInviteLink({ teamId: own.id })))
    const strength = (name: string) => noMcp.routines.create({ teamId: own.id, name, content: { v: 1, items: [] } })
    const [rA, rB, rC, rD] = await Promise.all(["A", "B", "C", "D"].map(strength))
    const date = today()
    const assign = (routineId: string, insertIndex?: number) => noMcp.sessions.create({ routineId, teamId: own.id, athleteIds: [u.id], insertIndex })

    await assign(rA!.id)
    // Sesión de resistencia oculta para este coach, en medio del día
    const [er] = await db.insert(routine).values({ teamId: own.id, name: "Carrera", createdBy: fx.users.noMcp.id, discipline: "run", content: { v: 2, format: "endurance", discipline: "run", steps: [] } as never }).returning()
    const [es] = await db.insert(trainingSession).values({ routineId: er!.id, discipline: "run", teamId: own.id, startedBy: fx.users.noMcp.id, scheduledDate: date, status: "active", content: er!.content as never, kind: "main", position: 1 }).returning()
    await db.insert(athleteSession).values({ sessionId: es!.id, athleteId: u.id, status: "scheduled" })
    await assign(rB!.id) // al final: posición 2

    const names = async () => (await noMcp.sessions.dayPlan({ teamId: own.id, athleteIds: [u.id], date })).map((e) => e.routineName)
    const real = async () => (await db.select({ name: routine.name }).from(trainingSession).innerJoin(routine, eq(trainingSession.routineId, routine.id)).where(eq(trainingSession.teamId, own.id)).orderBy(asc(trainingSession.position))).map((r) => r.name)
    assert.deepEqual(await names(), ["A", "B"])

    // Al final de lo visible (índice 2 = n): debe quedar después de B
    await assign(rC!.id, 2)
    assert.deepEqual(await names(), ["A", "B", "C"])
    // Entre A y B (índice 1): A, D, B, C
    await assign(rD!.id, 1)
    assert.deepEqual(await names(), ["A", "D", "B", "C"])
    // La nueva queda justo antes de la B visible; la de resistencia conserva su lugar (después de A)
    assert.deepEqual(await real(), ["A", "Carrera", "D", "B", "C"])
    // Un índice fuera de lo visible es BAD_REQUEST
    await assert.rejects(assign(rA!.id, 5), isTrpc("BAD_REQUEST"))
  })

  it("list: un atleta que pide el athleteId de otro es FORBIDDEN; el suyo, no", async () => {
    const { athleteA } = fx.callers
    const range = { teamId, from: dV2, to: dV2 }
    await assert.rejects(athleteA.sessions.list({ ...range, athleteId: athlete2Id }), isTrpc("FORBIDDEN"))
    const own = await athleteA.sessions.list({ ...range, athleteId })
    assert.equal(own.find((r) => r.id === sessions.v2!)?.estimate?.durationSeconds, 270)
    // Sin filtro, el atleta usa sus zonas aunque la sesión sea de varios
    const all = await athleteA.sessions.list(range)
    assert.equal(all.find((r) => r.id === sessions.multi!)?.estimate?.durationSeconds, 270)
  })

  it("get: atleta no asignado con su propio athleteId es BAD_REQUEST", async () => {
    await assert.rejects(athlete2.sessions.get({ id: sessions.v2!, athleteId: athlete2Id }), isTrpc("BAD_REQUEST"))
    await assert.rejects(fx.callers.athleteA.sessions.get({ id: sessions.multi!, athleteId: athlete2Id }), isTrpc("FORBIDDEN"))
  })

  it("activate de evaluación y cancel devuelven la proyección (endurance null en fuerza)", async () => {
    const { coachA } = fx.callers
    const { db } = await import("@atleta/db/client")
    const { trainingSession } = await import("@atleta/db/schema")
    const { eq } = await import("drizzle-orm")
    const ev = await coachA.routines.create({ teamId, name: "Eval", category: "evaluation", content: { v: 1, items: [] } })
    const [es] = await coachA.sessions.createMany({ routineId: ev.id, teamId, athleteIds: [athleteId], dates: [T] })
    await db.update(trainingSession).set({ status: "scheduled" }).where(eq(trainingSession.id, es!.id))
    const activated = await coachA.sessions.activate({ id: es!.id })
    assert.equal(activated?.status, "active")
    assert.equal(activated?.endurance, null)
    assert.deepEqual(activated?.content, { v: 1, items: [] })
    const cancelled = await coachA.sessions.cancel({ id: sessions.strength! })
    assert.equal(cancelled?.endurance, null)
    assert.equal((cancelled?.content as { items: unknown[] }).items.length, 1)
  })

  it("atleta en dos equipos con zonas distintas: myCalendar usa las del equipo de cada sesión (D24)", async () => {
    const { coachB, athleteA, coachA } = fx.callers
    const teamB = fx.teams.b.id
    const { token } = await coachB.teams.generateInviteLink({ teamId: teamB })
    await athleteA.teams.joinViaInvite({ token })
    const rB = await coachB.routines.create({ teamId: teamB, name: "Carrera B", discipline: "run", content: runContent })
    await coachB.zones.set({ teamId: teamB, athleteId, discipline: "run", zones: runZones(240, 170), effectiveFrom: addDays(T, -60) })
    const date = addDays(T, -2)
    const [sB] = await coachB.sessions.createMany({ routineId: rB.id, teamId: teamB, athleteIds: [athleteId], dates: [date] })
    const [sA] = await coachA.sessions.createMany({ routineId: runRoutine, teamId, athleteIds: [athleteId], dates: [date] })
    const cal = await athleteA.sessions.myCalendar({ from: date, to: date })
    assert.equal(cal.find((i) => i.sessionId === sB!.id)?.estimate?.durationSeconds, 240)
    assert.equal(cal.find((i) => i.sessionId === sA!.id)?.estimate?.durationSeconds, 270)
    assert.deepEqual((await athleteA.sessions.get({ id: sB!.id })).lines, ["1 km Z3 (170–180 lpm)"])
  })

  it("createMany con varias fechas: coach con flag cuenta todo; coach sin flag, solo lo visible (ocultas distintas por día)", async () => {
    const { coachA, noMcp } = fx.callers
    const { db } = await import("@atleta/db/client")
    const { athleteSession, routine, trainingSession } = await import("@atleta/db/schema")
    const { and, asc, eq } = await import("drizzle-orm")
    const d1 = addDays(T, -7)
    const d2 = addDays(T, -8)
    const namesOn = async (tid: string, date: string) =>
      (await db.select({ name: routine.name }).from(trainingSession).innerJoin(routine, eq(trainingSession.routineId, routine.id)).where(and(eq(trainingSession.teamId, tid), eq(trainingSession.scheduledDate, date))).orderBy(asc(trainingSession.position))).map((r) => r.name)

    // Con flag: S1 en ambos días, la carrera al inicio (0) y S2 en el índice 1 → R, S2, S1
    const s1 = await coachA.routines.create({ teamId, name: "S1", content: { v: 1, items: [] } })
    const s2 = await coachA.routines.create({ teamId, name: "S2", content: { v: 1, items: [] } })
    await coachA.sessions.createMany({ routineId: s1.id, teamId, athleteIds: [athleteId], dates: [d1, d2] })
    await coachA.sessions.createMany({ routineId: runRoutine, teamId, athleteIds: [athleteId], dates: [d1, d2], insertIndex: 0 })
    await coachA.sessions.createMany({ routineId: s2.id, teamId, athleteIds: [athleteId], dates: [d1, d2], insertIndex: 1 })
    for (const d of [d1, d2]) assert.deepEqual(await namesOn(teamId, d), ["Carrera Z3", "S2", "S1"])

    // Sin flag, equipo propio: día 1 = A, E(oculta), B; día 2 = E2(oculta), C
    const own = await noMcp.teams.create({ name: "Equipo sin endurance 2" })
    const u = await signUp(server.baseUrl, "atleta-4@test.local", "Atleta 4")
    const uc = await callerFor(u)
    await uc.teams.joinViaInvite(await noMcp.teams.generateInviteLink({ teamId: own.id }))
    const mk = async (name: string) => (await noMcp.routines.create({ teamId: own.id, name, content: { v: 1, items: [] } })).id
    const [A, B, C, N] = await Promise.all(["A", "B", "C", "N"].map(mk))
    const hidden = async (name: string, date: string, position: number, status: "scheduled" | "completed" = "scheduled") => {
      const [r] = await db.insert(routine).values({ teamId: own.id, name, createdBy: fx.users.noMcp.id, discipline: "run", content: runContent as never }).returning()
      const [t] = await db.insert(trainingSession).values({ routineId: r!.id, discipline: "run", teamId: own.id, startedBy: fx.users.noMcp.id, scheduledDate: date, status: "active", content: runContent as never, kind: "main", position }).returning()
      await db.insert(athleteSession).values({ sessionId: t!.id, athleteId: u.id, status })
    }
    await noMcp.sessions.createMany({ routineId: A!, teamId: own.id, athleteIds: [u.id], dates: [d1] })
    await hidden("E", d1, 1)
    await noMcp.sessions.createMany({ routineId: B!, teamId: own.id, athleteIds: [u.id], dates: [d1] })
    await hidden("E2", d2, 0)
    await noMcp.sessions.createMany({ routineId: C!, teamId: own.id, athleteIds: [u.id], dates: [d2] })
    await noMcp.sessions.createMany({ routineId: N!, teamId: own.id, athleteIds: [u.id], dates: [d1, d2], insertIndex: 1 })
    assert.deepEqual(await namesOn(own.id, d1), ["A", "E", "N", "B"])
    assert.deepEqual(await namesOn(own.id, d2), ["E2", "C", "N"])

    // Una oculta ya completada que bloquea: el error no la revela
    const d3 = addDays(T, -9)
    await noMcp.sessions.createMany({ routineId: A!, teamId: own.id, athleteIds: [u.id], dates: [d3] })
    await hidden("E3", d3, 1, "completed")
    await assert.rejects(
      noMcp.sessions.createMany({ routineId: N!, teamId: own.id, athleteIds: [u.id], dates: [d3], insertIndex: 0 }),
      (err: unknown) => err instanceof TRPCError && err.code === "BAD_REQUEST" && !/complet/.test(err.message),
    )
  })
})
