// Cierre de sesión con RPE y comentario (P3c, D35): completar resistencia sin activar, reglas de fecha, orden del día,
// cancelaciones, re-completar, validación de rpe/comment, vista del coach y fuerza sin cambios.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { callerFor, catalogExerciseIds, createFixtures, shareSessionWith, signUp, type Caller, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const reasonOf = (err: unknown) => ((err as TRPCError).cause as { details?: { reason?: string } } | undefined)?.details?.reason

const uuid = () => crypto.randomUUID()
const DAY_MS = 86_400_000
const today = () => new Date().toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)

const runContent: EnduranceContent = {
  v: 2, format: "endurance", discipline: "run",
  steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "distance", meters: 1000 }, target: { zone: 3 } }],
}

describe("completeMySession con RPE y comentario (P3c)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  let athlete2: Caller
  let athlete2Id: string
  let flagless: Caller
  let flaglessId: string
  let runRoutine: string
  let strengthRoutine: string
  const T = today()
  let nextDay = 1 // un día pasado distinto por prueba: el orden del día no se mezcla entre pruebas
  const day = () => addDays(T, -nextDay++)

  const db = async () => (await import("@atleta/db/client")).db
  const rowOf = async (sessionId: string, who = athleteId) => {
    const [{ athleteSession }, { and, eq }] = await Promise.all([import("@atleta/db/schema"), import("drizzle-orm")])
    const [r] = await (await db()).select().from(athleteSession).where(and(eq(athleteSession.sessionId, sessionId), eq(athleteSession.athleteId, who)))
    return r!
  }
  const parentStatus = async (sessionId: string) => {
    const [{ trainingSession }, { eq }] = await Promise.all([import("@atleta/db/schema"), import("drizzle-orm")])
    const [r] = await (await db()).select({ status: trainingSession.status }).from(trainingSession).where(eq(trainingSession.id, sessionId))
    return r!.status
  }
  const assign = async (routineId: string, date: string, opts: { position?: number; ids?: string[] } = {}) => {
    const ids = opts.ids ?? [athleteId]
    const [s] = await fx.callers.coachA.sessions.createMany({ routineId, teamId, athleteIds: [ids[0]!], dates: [date], position: opts.position ?? 0 })
    // Cada asignación es de un solo atleta; la sesión compartida es una fila heredada que se arma a mano
    if (ids.length > 1) await shareSessionWith(s!.id, ids.slice(1))
    return s!.id
  }
  const refusal = async (p: Promise<unknown>) => {
    try { await p } catch (err) { assert.ok(err instanceof TRPCError && err.code === "BAD_REQUEST"); return reasonOf(err) ?? "BAD_REQUEST" }
    assert.fail("debía rechazar")
  }

  before(async () => {
    server = await startTestServer({ env: { FEATURE_ENDURANCE_USERS: "atleta-2@test.local" } })
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    const u = await signUp(server.baseUrl, "atleta-2@test.local", "Atleta 2")
    athlete2 = await callerFor(u)
    athlete2Id = u.id
    const u3 = await signUp(server.baseUrl, "atleta-sin-flag@test.local", "Atleta sin flag")
    flagless = await callerFor(u3)
    flaglessId = u3.id
    const [{ db: d }, { team }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    await d.update(team).set({ maxAthletes: 6 }).where(eq(team.id, teamId))
    for (const c of [athlete2, flagless]) {
      const { token } = await fx.callers.coachA.teams.generateInviteLink({ teamId })
      await c.teams.joinViaInvite({ token })
    }
    const { coachA } = fx.callers
    runRoutine = (await coachA.routines.create({ teamId, name: "Carrera", discipline: "run", content: runContent })).id
    const exerciseId = (await catalogExerciseIds(1))[0]!
    strengthRoutine = (await coachA.routines.create({
      teamId, name: "Fuerza",
      content: { v: 1, items: [{ type: "exercise", id: uuid(), exerciseId, order: 0, sets: [{ setNumber: 1, setType: "reps", targetReps: 5 }] } as never] },
    })).id
  })

  after(async () => {
    await server?.close()
  })

  it("completa una de hoy sin activar con rpe/comment: fija startedAt, cierra el padre y el coach lo ve", async () => {
    const { athleteA, coachA } = fx.callers
    const id = await assign(runRoutine, T)
    assert.equal((await rowOf(id)).status, "scheduled")
    const done = await athleteA.sessions.completeMySession({ sessionId: id, rpe: 7, comment: "  Buen ritmo, piernas pesadas  " })
    assert.equal(done.status, "completed")
    assert.equal(done.rpe, 7)
    assert.equal(done.comment, "Buen ritmo, piernas pesadas")
    assert.ok(done.startedAt && done.completedAt)
    assert.equal(await parentStatus(id), "completed")

    const detail = await coachA.sessions.get({ id })
    assert.equal(detail.athletes[0]!.rpe, 7)
    assert.equal(detail.athletes[0]!.comment, "Buen ritmo, piernas pesadas")
    assert.ok(detail.athletes[0]!.completedAt)
    // El atleta ve lo suyo en get y en myList
    assert.equal((await athleteA.sessions.get({ id })).athletes.find((a) => a.athleteId === athleteId)?.rpe, 7)
    const mine = (await athleteA.sessions.myList({ teamId })).find((x) => x.id === id)
    assert.equal(mine?.rpe, 7)
    assert.equal(mine?.comment, "Buen ritmo, piernas pesadas")
    // myCalendar (tarjeta de la app) trae el rpe; una pendiente lo trae null
    const inCalendar = (await athleteA.sessions.myCalendar({ from: T, to: T, localDate: T })).find((x) => x.sessionId === id)
    assert.equal(inCalendar?.status, "completed")
    assert.equal(inCalendar?.rpe, 7)
    // sessions.list del coach (withAssignedAthletes)
    const listed = (await coachA.sessions.list({ teamId })).find((x) => x.id === id)
    assert.equal(listed?.athletes[0]?.rpe, 7)
    assert.equal(listed?.athletes[0]?.comment, "Buen ritmo, piernas pesadas")
  })

  it("sin rpe ni comment también completa (llamada anterior {sessionId}); comment vacío queda null", async () => {
    const { athleteA } = fx.callers
    const a = await assign(runRoutine, day())
    const done = await athleteA.sessions.completeMySession({ sessionId: a })
    assert.equal(done.status, "completed")
    assert.equal(done.rpe, null)
    assert.equal(done.comment, null)
    const b = await assign(runRoutine, day())
    assert.equal((await athleteA.sessions.completeMySession({ sessionId: b, comment: "   " })).comment, null)
  })

  it("rechaza una sesión futura (FUTURE_SESSION); con la fecha local del atleta ya en ese día, se permite y cierra el padre programado", async () => {
    const { athleteA } = fx.callers
    const far = await assign(runRoutine, addDays(T, 5))
    assert.equal(await refusal(athleteA.sessions.completeMySession({ sessionId: far, rpe: 5 })), "FUTURE_SESSION")
    assert.equal(await refusal(athleteA.sessions.completeMySession({ sessionId: far, localDate: addDays(T, 5) })), "FUTURE_SESSION")
    assert.equal((await rowOf(far)).status, "scheduled")
    // Las sesiones con fecha posterior a hoy nacen con el padre "scheduled" (bug de cierre: solo cerraba si "active")
    const id = await assign(runRoutine, addDays(T, 1))
    assert.equal(await parentStatus(id), "scheduled")
    assert.equal(await refusal(athleteA.sessions.completeMySession({ sessionId: id })), "FUTURE_SESSION")
    const done = await athleteA.sessions.completeMySession({ sessionId: id, localDate: addDays(T, 1) })
    assert.equal(done.status, "completed")
    assert.equal(await parentStatus(id), "completed")
  })

  it("rechaza una sesión cancelada por el coach o saltada por el atleta", async () => {
    const { athleteA, coachA } = fx.callers
    const a = await assign(runRoutine, day())
    await coachA.sessions.cancel({ id: a })
    await assert.rejects(athleteA.sessions.completeMySession({ sessionId: a }), isTrpc("BAD_REQUEST"))
    assert.notEqual((await rowOf(a)).status, "completed")

    const b = await assign(runRoutine, day())
    await athleteA.sessions.skipMyStep({ sessionId: b })
    assert.equal((await rowOf(b)).status, "cancelled")
    await assert.rejects(athleteA.sessions.completeMySession({ sessionId: b }), isTrpc("BAD_REQUEST"))
    assert.equal((await rowOf(b)).status, "cancelled")
  })

  it("respeta el orden del día (PREVIOUS_STEP_PENDING) y no hay otra en curso (ANOTHER_ACTIVE)", async () => {
    const { athleteA } = fx.callers
    const d = day()
    const first = await assign(runRoutine, d, { position: 0 })
    const second = await assign(runRoutine, d, { position: 1 })
    assert.equal(await refusal(athleteA.sessions.completeMySession({ sessionId: second })), "PREVIOUS_STEP_PENDING")
    await athleteA.sessions.completeMySession({ sessionId: first })
    await athleteA.sessions.completeMySession({ sessionId: second })
    assert.equal(await parentStatus(second), "completed")

    const d2 = day()
    const strength = await assign(strengthRoutine, d2, { position: 0 })
    const run = await assign(runRoutine, d2, { position: 0 })
    await athleteA.sessions.activate({ id: strength })
    assert.equal(await refusal(athleteA.sessions.completeMySession({ sessionId: run })), "ANOTHER_ACTIVE")
    await athleteA.sessions.completeMySession({ sessionId: strength })
    await athleteA.sessions.completeMySession({ sessionId: run })
    assert.equal(await parentStatus(run), "completed")
  })

  it("myProgress de resistencia devuelve el estado efectivo del atleta (completed tras completar)", async () => {
    const { athleteA } = fx.callers
    const id = await assign(runRoutine, T)
    const before = await athleteA.sessions.myProgress({ sessionId: id })
    assert.equal(before.discipline, "run")
    assert.equal(before.status, "scheduled")
    await athleteA.sessions.completeMySession({ sessionId: id })
    const after = await athleteA.sessions.myProgress({ sessionId: id })
    assert.equal(after.status, "completed")
    assert.equal(after.discipline, "run")
  })

  it("re-completar actualiza rpe/comment sin cambiar completedAt; sin ellos es idempotente", async () => {
    const { athleteA } = fx.callers
    const id = await assign(runRoutine, day())
    const first = await athleteA.sessions.completeMySession({ sessionId: id, rpe: 6, comment: "ok" })
    const same = await athleteA.sessions.completeMySession({ sessionId: id })
    assert.equal(same.rpe, 6)
    assert.equal(same.comment, "ok")
    const upd = await athleteA.sessions.completeMySession({ sessionId: id, rpe: 9 })
    assert.equal(upd.rpe, 9)
    assert.equal(upd.comment, "ok")
    assert.deepEqual(upd.completedAt, first.completedAt)
    assert.deepEqual(upd.startedAt, first.startedAt)
    assert.equal((await athleteA.sessions.completeMySession({ sessionId: id, comment: "" })).comment, null)
    assert.equal(await parentStatus(id), "completed")
  })

  it("el padre se cierra cuando el último atleta completa (con varios atletas)", async () => {
    const id = await assign(runRoutine, day(), { ids: [athleteId, athlete2Id] })
    await fx.callers.athleteA.sessions.completeMySession({ sessionId: id, rpe: 3 })
    assert.equal(await parentStatus(id), "active")
    await athlete2.sessions.completeMySession({ sessionId: id, rpe: 8 })
    assert.equal(await parentStatus(id), "completed")
    // El coach ve a ambos; el atleta no ve el rpe del otro
    const coachView = await fx.callers.coachA.sessions.get({ id })
    assert.deepEqual(coachView.athletes.map((a) => a.rpe).sort(), [3, 8])
    const own = await fx.callers.athleteA.sessions.get({ id })
    assert.equal(own.athletes.find((a) => a.athleteId === athlete2Id)?.rpe, null)
    assert.equal(own.athletes.find((a) => a.athleteId === athleteId)?.rpe, 3)
  })

  it("validación: rpe 0, 11 o decimal y comment > 500 son BAD_REQUEST; 500 exactos se aceptan", async () => {
    const { athleteA } = fx.callers
    const id = await assign(runRoutine, day())
    for (const rpe of [0, 11, 5.5]) {
      await assert.rejects(athleteA.sessions.completeMySession({ sessionId: id, rpe }), isTrpc("BAD_REQUEST"))
    }
    await assert.rejects(athleteA.sessions.completeMySession({ sessionId: id, comment: "x".repeat(501) }), isTrpc("BAD_REQUEST"))
    assert.equal((await rowOf(id)).status, "scheduled")
    const done = await athleteA.sessions.completeMySession({ sessionId: id, rpe: 10, comment: "x".repeat(500) })
    assert.equal(done.rpe, 10)
    assert.equal(done.comment?.length, 500)
  })

  it("fuerza: con rpe/comment funciona, y sin ellos se comporta como antes (padre solo se cierra si estaba activo)", async () => {
    const { athleteA } = fx.callers
    // Activada: cierra el padre
    const a = await assign(strengthRoutine, day())
    await athleteA.sessions.activate({ id: a })
    const done = await athleteA.sessions.completeMySession({ sessionId: a, rpe: 8, comment: "pesado" })
    assert.equal(done.rpe, 8)
    assert.equal(done.comment, "pesado")
    assert.equal(await parentStatus(a), "completed")
    // Sin activar (sesión futura, padre "scheduled"): se completa igual que antes y el padre no se cierra (sin cambio, D35)
    const b = await assign(strengthRoutine, addDays(T, 2))
    const doneB = await athleteA.sessions.completeMySession({ sessionId: b })
    assert.equal(doneB.status, "completed")
    assert.equal(doneB.startedAt, null)
    assert.equal(await parentStatus(b), "scheduled")
  })

  it("sin flag endurance: FORBIDDEN; atleta no asignado: NOT_FOUND", async () => {
    const id = await assign(runRoutine, day())
    const { athleteSession } = await import("@atleta/db/schema")
    await (await db()).insert(athleteSession).values({ sessionId: id, athleteId: flaglessId, status: "scheduled" })
    await assert.rejects(flagless.sessions.completeMySession({ sessionId: id, rpe: 5 }), isTrpc("FORBIDDEN"))
    assert.equal((await rowOf(id, flaglessId)).status, "scheduled")
    // athlete2 tiene el flag pero no está asignado
    await assert.rejects(athlete2.sessions.completeMySession({ sessionId: id }), isTrpc("NOT_FOUND"))
  })

  it("restricción CHECK de la BD rechaza un rpe fuera de rango", async () => {
    const id = await assign(runRoutine, day())
    const [{ athleteSession }, { eq }] = await Promise.all([import("@atleta/db/schema"), import("drizzle-orm")])
    await assert.rejects((await db()).update(athleteSession).set({ rpe: 11 }).where(eq(athleteSession.sessionId, id)))
  })

  it("comment con NUL o control es BAD_REQUEST; \\n y \\t se conservan; rpe string o null es BAD_REQUEST", async () => {
    const { athleteA } = fx.callers
    const id = await assign(runRoutine, day())
    await assert.rejects(athleteA.sessions.completeMySession({ sessionId: id, comment: "a\u0000b" }), isTrpc("BAD_REQUEST"))
    await assert.rejects(athleteA.sessions.completeMySession({ sessionId: id, comment: "a\u0007b" }), isTrpc("BAD_REQUEST"))
    await assert.rejects(athleteA.sessions.completeMySession({ sessionId: id, rpe: "5" as never }), isTrpc("BAD_REQUEST"))
    await assert.rejects(athleteA.sessions.completeMySession({ sessionId: id, rpe: null as never }), isTrpc("BAD_REQUEST"))
    assert.equal((await rowOf(id)).status, "scheduled")
    assert.equal((await athleteA.sessions.completeMySession({ sessionId: id, comment: "uno\n\tdos" })).comment, "uno\n\tdos")
    assert.equal((await athleteA.sessions.completeMySession({ sessionId: id, comment: "   " })).comment, null)
  })

  it("con varios atletas, get y lists de otro atleta no muestran rpe/comment ajenos", async () => {
    const { athleteA, coachA } = fx.callers
    const id = await assign(runRoutine, day(), { ids: [athleteId, athlete2Id] })
    await athleteA.sessions.completeMySession({ sessionId: id, rpe: 4, comment: "secreto A" })
    await athlete2.sessions.completeMySession({ sessionId: id, rpe: 9, comment: "secreto 2" })
    const asAthlete2 = await athlete2.sessions.get({ id })
    const other = asAthlete2.athletes.find((a) => a.athleteId === athleteId)!
    assert.deepEqual([other.rpe, other.comment, other.completedAt], [null, null, null])
    assert.equal(asAthlete2.athletes.find((a) => a.athleteId === athlete2Id)?.comment, "secreto 2")
    // list: el coach ve ambos; el atleta no ve atletas ajenos
    const coachRow = (await coachA.sessions.list({ teamId })).find((x) => x.id === id)!
    assert.deepEqual(coachRow.athletes.map((a) => a.comment).sort(), ["secreto 2", "secreto A"])
    const athleteRow = (await athlete2.sessions.list({ teamId })).find((x) => x.id === id)
    assert.deepEqual(athleteRow?.athletes ?? [], [])
    const mine = (await athlete2.sessions.myList({ teamId })).find((x) => x.id === id)
    assert.deepEqual([mine?.rpe, mine?.comment], [9, "secreto 2"])
  })

  it("re-completar tras cancelar el coach (D36) actualiza solo rpe/comment; el padre cancelado no pasa a completed", async () => {
    const { athleteA, coachA } = fx.callers
    const id = await assign(runRoutine, day())
    const first = await athleteA.sessions.completeMySession({ sessionId: id, rpe: 5 })
    await coachA.sessions.cancel({ id })
    const upd = await athleteA.sessions.completeMySession({ sessionId: id, rpe: 8, comment: "tarde" })
    assert.equal(upd.status, "completed")
    assert.deepEqual([upd.rpe, upd.comment], [8, "tarde"])
    assert.deepEqual(upd.completedAt, first.completedAt)
    assert.equal(await parentStatus(id), "cancelled")
  })

  it("el padre cancelado no pasa a completed al completar (carrera en curso) y una sesión saltada no se completa", async () => {
    const { athleteA } = fx.callers
    // Padre cancelado con el athlete_session aún pendiente: se rechaza y nada cambia
    const id = await assign(runRoutine, day())
    const [{ trainingSession }, { eq }] = await Promise.all([import("@atleta/db/schema"), import("drizzle-orm")])
    await (await db()).update(trainingSession).set({ status: "cancelled" }).where(eq(trainingSession.id, id))
    await assert.rejects(athleteA.sessions.completeMySession({ sessionId: id }), isTrpc("BAD_REQUEST"))
    assert.equal(await parentStatus(id), "cancelled")
    // Saltada: no se puede completar ni, con rpe, "re-completar"
    const b = await assign(runRoutine, day())
    await athleteA.sessions.skipMyStep({ sessionId: b })
    await assert.rejects(athleteA.sessions.completeMySession({ sessionId: b, rpe: 5 }), isTrpc("BAD_REQUEST"))
    assert.equal((await rowOf(b)).status, "cancelled")
    assert.equal((await rowOf(b)).rpe, null)
    // Fuerza saltada: tampoco se completa (guarda de estado)
    const c = await assign(strengthRoutine, day())
    await athleteA.sessions.skipMyStep({ sessionId: c })
    await assert.rejects(athleteA.sessions.completeMySession({ sessionId: c }), isTrpc("CONFLICT"))
    assert.equal((await rowOf(c)).status, "cancelled")
  })
})
