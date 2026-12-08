// Una asignación es de un solo atleta y su copia (el snapshot de la sesión) se puede editar sin tocar
// la plantilla: asignación por atleta, sessions.updateContent y sessions.duplicate.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import type { RoutineContent } from "@atleta/db/schema"
import { callerFor, catalogExerciseIds, createFixtures, signUp, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)

function contentWith(exerciseIds: string[], reps = 10): RoutineContent {
  return {
    v: 1,
    items: exerciseIds.map((exerciseId, order) => ({
      type: "exercise" as const,
      id: crypto.randomUUID(),
      exerciseId,
      order,
      sets: [
        { setNumber: 1, setType: "reps" as const, targetReps: reps },
        { setNumber: 2, setType: "reps" as const, targetReps: reps },
      ],
    })),
  }
}

describe("sesión por atleta y edición de la copia", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  let otherId: string
  let ids: string[]
  let routineId: string

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    ids = await catalogExerciseIds(3)
    const { coachA } = fx.callers
    // Segundo atleta del equipo (por invitación; el equipo de prueba trae una sola plaza)
    const u = await signUp(server.baseUrl, "atleta-2-copia@test.local", "Atleta 2")
    otherId = u.id
    const { db } = await import("@atleta/db/client")
    const { team } = await import("@atleta/db/schema")
    const { eq } = await import("drizzle-orm")
    await db.update(team).set({ maxAthletes: 4 }).where(eq(team.id, teamId))
    const { token } = await coachA.teams.generateInviteLink({ teamId })
    await (await callerFor(u)).teams.joinViaInvite({ token })
    const r = await coachA.routines.create({ teamId, name: "Plantilla base" })
    await coachA.routines.updateContent({ id: r.id, content: contentWith(ids.slice(0, 2)) })
    routineId = r.id
  })
  after(async () => { await server.close() })

  const rowsOf = async (sessionId: string) => {
    const { db } = await import("@atleta/db/client")
    const { athleteSession, sessionExercise, sessionSetTarget } = await import("@atleta/db/schema")
    const { eq, inArray } = await import("drizzle-orm")
    const athletes = await db.select().from(athleteSession).where(eq(athleteSession.sessionId, sessionId))
    const exercises = await db.select().from(sessionExercise).where(eq(sessionExercise.sessionId, sessionId))
    const targets = exercises.length ? await db.select().from(sessionSetTarget).where(inArray(sessionSetTarget.sessionExerciseId, exercises.map((e) => e.id))) : []
    return { athletes, exercises, targets }
  }

  it("asignar a varios atletas crea una sesión por atleta y fecha, cada una con su orden del día", async () => {
    const { coachA } = fx.callers
    const date = day(5)
    const sessions = await coachA.sessions.createMany({ routineId, teamId, athleteIds: [athleteId, otherId], dates: [date, day(6)] })
    assert.equal(sessions.length, 4)
    assert.equal(new Set(sessions.map((s) => s.id)).size, 4)
    for (const s of sessions) assert.equal((await rowsOf(s.id)).athletes.length, 1)
    // Cada atleta tiene su propia sesión por fecha
    const perAthlete = (await Promise.all(sessions.map(async (s) => (await rowsOf(s.id)).athletes[0]!.athleteId))).sort()
    assert.deepEqual(perAthlete, [athleteId, athleteId, otherId, otherId].sort())
  })

  it("updateContent edita solo la copia: la plantilla y las demás sesiones no cambian", async () => {
    const { coachA } = fx.callers
    const [mine, other] = await coachA.sessions.createMany({ routineId, teamId, athleteIds: [athleteId, otherId], dates: [day(7)] })
    const edited = contentWith([ids[2]!, ids[0]!], 5)
    await coachA.sessions.updateContent({ id: mine!.id, content: edited })

    const copy = await rowsOf(mine!.id)
    assert.deepEqual(copy.exercises.sort((a, b) => a.order - b.order).map((e) => e.exerciseId), [ids[2], ids[0]])
    assert.equal(copy.targets.length, 4)
    assert.ok(copy.targets.every((t) => t.targetReps === 5))
    assert.deepEqual((await coachA.sessions.get({ id: mine!.id })).content, edited)

    // La plantilla y la sesión del otro atleta siguen como estaban
    const tpl = await coachA.routines.get({ id: routineId })
    assert.deepEqual(tpl.content.items.map((i) => (i.type === "exercise" ? i.exerciseId : null)), [ids[0], ids[1]])
    assert.deepEqual((await rowsOf(other!.id)).exercises.map((e) => e.exerciseId).sort(), [ids[0], ids[1]].sort())
  })

  it("updateContent rechaza sesiones iniciadas, canceladas y de otro equipo; la BD no admite dos atletas en una sesión", async () => {
    const { coachA, coachB, athleteA } = fx.callers
    const content = contentWith([ids[1]!])

    // Iniciada por el atleta: no se toca
    const [started] = await coachA.sessions.createMany({ routineId, teamId, athleteIds: [athleteId], dates: [day(0)] })
    await athleteA.sessions.activate({ id: started!.id })
    await assert.rejects(coachA.sessions.updateContent({ id: started!.id, content }), isTrpc("BAD_REQUEST"))

    // Una sesión no admite un segundo atleta: la BD lo rechaza (índice único)
    const [single] = await coachA.sessions.createMany({ routineId, teamId, athleteIds: [athleteId], dates: [day(8)] })
    const [{ db }, { athleteSession }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema")])
    await assert.rejects(db.insert(athleteSession).values({ sessionId: single!.id, athleteId: otherId, status: "scheduled" }))

    // Cancelada
    const [cancelled] = await coachA.sessions.createMany({ routineId, teamId, athleteIds: [athleteId], dates: [day(9)] })
    await coachA.sessions.cancel({ id: cancelled!.id })
    await assert.rejects(coachA.sessions.updateContent({ id: cancelled!.id, content }), isTrpc("BAD_REQUEST"))

    // Otro equipo y atleta
    const [ok] = await coachA.sessions.createMany({ routineId, teamId, athleteIds: [athleteId], dates: [day(10)] })
    await assert.rejects(coachB.sessions.updateContent({ id: ok!.id, content }), isTrpc("FORBIDDEN"))
    await assert.rejects(athleteA.sessions.updateContent({ id: ok!.id, content }), isTrpc("FORBIDDEN"))
    // Contenido inválido
    await assert.rejects(coachA.sessions.updateContent({ id: ok!.id, content: { v: 1, items: "x" } as never }), isTrpc("BAD_REQUEST"))
  })

  it("duplicate copia el contenido editado de la sesión, no el de la plantilla, solo para ese atleta", async () => {
    const { coachA } = fx.callers
    const [src] = await coachA.sessions.createMany({ routineId, teamId, athleteIds: [athleteId], dates: [day(11)] })
    const edited = contentWith([ids[2]!], 3)
    await coachA.sessions.updateContent({ id: src!.id, content: edited })

    const copy = await coachA.sessions.duplicate({ id: src!.id, athleteId, date: day(18) })
    assert.notEqual(copy.id, src!.id)
    assert.equal(copy.scheduledDate, day(18))
    assert.equal(copy.status, "scheduled")
    assert.deepEqual((await coachA.sessions.get({ id: copy.id })).content, edited)
    const rows = await rowsOf(copy.id)
    assert.deepEqual(rows.athletes.map((a) => a.athleteId), [athleteId])
    assert.deepEqual(rows.exercises.map((e) => e.exerciseId), [ids[2]])
    // La copia se puede seguir editando sin afectar al original
    await coachA.sessions.updateContent({ id: copy.id, content: contentWith([ids[1]!]) })
    assert.deepEqual((await coachA.sessions.get({ id: src!.id })).content, edited)

    // Un atleta que no está en la sesión no se puede duplicar
    await assert.rejects(coachA.sessions.duplicate({ id: src!.id, athleteId: otherId, date: day(12) }), isTrpc("BAD_REQUEST"))
  })
})
