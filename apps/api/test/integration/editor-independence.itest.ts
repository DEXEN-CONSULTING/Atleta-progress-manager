// Plantilla y copia asignada no se sincronizan nunca (docs/diseno/editor-entrenamientos.md §2.1): editar la plantilla
// no cambia lo ya asignado y editar una sesión asignada no cambia la plantilla ni las demás sesiones creadas con ella.
// Vale para fuerza (v1) y para natación, ciclismo y carrera (v2). Incluye las reglas de sessions.updateContent con
// contenido de resistencia: disciplina que coincide, sesión planeada, un solo atleta, coach del equipo.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent, RoutineContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { catalogExerciseIds, createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const uuid = () => crypto.randomUUID()
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)

const swim = (meters: number, zone = 2): EnduranceContent => ({
  v: 2, format: "endurance", discipline: "swim", environment: "pool_25",
  steps: [
    { type: "step", id: uuid(), phase: "warmup", measure: { kind: "distance", meters }, target: { zone } },
    { type: "repeat", id: uuid(), times: 4, steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 20 } }] },
  ],
})
const bike = (seconds: number): EnduranceContent => ({
  v: 2, format: "endurance", discipline: "bike",
  steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "time", seconds }, target: { powerPctFtp: 75 } }],
})
const run = (meters: number): EnduranceContent => ({
  v: 2, format: "endurance", discipline: "run",
  steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "distance", meters }, target: { zone: 3 } }],
})
const strength = (exerciseIds: string[], reps = 10): RoutineContent => ({
  v: 1,
  items: exerciseIds.map((exerciseId, order) => ({
    type: "exercise" as const, id: uuid(), exerciseId, order,
    sets: [{ setNumber: 1, setType: "reps" as const, targetReps: reps }, { setNumber: 2, setType: "reps" as const, targetReps: reps }],
  })),
})

describe("plantilla y copia asignada son independientes (fuerza y resistencia)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  let ids: string[]

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    ids = await catalogExerciseIds(3)
  })
  after(async () => { await server.close() })

  const rowsOf = async (sessionId: string) => {
    const [{ db }, schema, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    const [row] = await db.select().from(schema.trainingSession).where(eq(schema.trainingSession.id, sessionId))
    const exercises = await db.select().from(schema.sessionExercise).where(eq(schema.sessionExercise.sessionId, sessionId))
    return { content: row!.content, exercises }
  }

  it("fuerza: editar la plantilla no cambia la sesión asignada, y editar la sesión no cambia la plantilla", async () => {
    const { coachA } = fx.callers
    const original = strength(ids.slice(0, 2), 10)
    const r = await coachA.routines.create({ teamId, name: "Fuerza independiente", content: original })
    const [s1, s2] = [
      (await coachA.sessions.createMany({ routineId: r.id, teamId, athleteIds: [athleteId], dates: [day(20)] }))[0]!,
      (await coachA.sessions.createMany({ routineId: r.id, teamId, athleteIds: [athleteId], dates: [day(21)] }))[0]!,
    ]
    const before1 = await rowsOf(s1.id)

    // Plantilla → asignado: la sesión conserva su contenido y sus filas de ejercicios
    const tplEdit = strength([ids[2]!], 3)
    await coachA.routines.updateContent({ id: r.id, content: tplEdit })
    assert.deepEqual((await rowsOf(s1.id)).content, before1.content)
    assert.deepEqual((await rowsOf(s1.id)).exercises.map((e) => e.exerciseId).sort(), ids.slice(0, 2).sort())
    assert.deepEqual((await coachA.sessions.get({ id: s1.id })).content, original)

    // Asignado → plantilla: la plantilla y la otra sesión conservan el suyo
    const sessionEdit = strength([ids[1]!], 7)
    await coachA.sessions.updateContent({ id: s1.id, content: sessionEdit })
    assert.deepEqual((await coachA.routines.get({ id: r.id })).content, tplEdit)
    assert.deepEqual((await rowsOf(s2.id)).content, original)
    assert.deepEqual((await coachA.sessions.get({ id: s1.id })).content, sessionEdit)

    // Lo que se asigna desde ahora sí usa la plantilla nueva
    const [s3] = await coachA.sessions.createMany({ routineId: r.id, teamId, athleteIds: [athleteId], dates: [day(22)] })
    assert.deepEqual((await rowsOf(s3!.id)).content, tplEdit)
  })

  for (const [name, make, edit, editTpl] of [
    ["natación", () => swim(400), () => swim(600, 3), () => swim(1000, 1)],
    ["ciclismo", () => bike(1800), () => bike(2400), () => bike(3600)],
    ["carrera", () => run(5000), () => run(8000), () => run(10000)],
  ] as const) {
    it(`${name}: editar la plantilla no cambia la sesión asignada, y editar la sesión no cambia la plantilla`, async () => {
      const { coachA } = fx.callers
      const original = make()
      const r = await coachA.routines.create({ teamId, name: `${name} independiente`, discipline: original.discipline, content: original })
      const [s1] = await coachA.sessions.createMany({ routineId: r.id, teamId, athleteIds: [athleteId], dates: [day(30)] })
      const [s2] = await coachA.sessions.createMany({ routineId: r.id, teamId, athleteIds: [athleteId], dates: [day(31)] })
      assert.deepEqual(s1!.endurance, original)

      // Plantilla → asignado
      const tplEdit = editTpl()
      await coachA.routines.updateContent({ id: r.id, content: tplEdit })
      assert.deepEqual((await rowsOf(s1!.id)).content, original)
      assert.deepEqual((await coachA.sessions.get({ id: s1!.id })).endurance, original)

      // Asignado → plantilla
      const sessionEdit = edit()
      const saved = await coachA.sessions.updateContent({ id: s1!.id, content: sessionEdit })
      assert.deepEqual(saved.endurance, sessionEdit)
      assert.deepEqual(saved.content, { v: 1, items: [] })
      assert.deepEqual((await coachA.sessions.get({ id: s1!.id })).endurance, sessionEdit)
      assert.deepEqual((await coachA.routines.get({ id: r.id })).endurance, tplEdit)
      assert.deepEqual((await rowsOf(s2!.id)).content, original)
      assert.equal((await rowsOf(s1!.id)).exercises.length, 0)
    })
  }

  it("resistencia: sessions.updateContent valida la disciplina del contenido contra la de la sesión", async () => {
    const { coachA } = fx.callers
    const r = await coachA.routines.create({ teamId, name: "Natación disciplina", discipline: "swim", content: swim(400) })
    const [s] = await coachA.sessions.createMany({ routineId: r.id, teamId, athleteIds: [athleteId], dates: [day(32)] })
    // Contenido de otra disciplina, o de fuerza, en una sesión de natación
    await assert.rejects(coachA.sessions.updateContent({ id: s!.id, content: bike(600) }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.sessions.updateContent({ id: s!.id, content: strength([ids[0]!]) }), isTrpc("BAD_REQUEST"))
    // Contenido de resistencia en una sesión de fuerza
    const rs = await coachA.routines.create({ teamId, name: "Fuerza disciplina", content: strength([ids[0]!]) })
    const [ss] = await coachA.sessions.createMany({ routineId: rs.id, teamId, athleteIds: [athleteId], dates: [day(33)] })
    await assert.rejects(coachA.sessions.updateContent({ id: ss!.id, content: swim(400) }), isTrpc("BAD_REQUEST"))
    // Nada de lo anterior cambió la sesión
    assert.deepEqual((await coachA.sessions.get({ id: s!.id })).endurance, s!.endurance)
    // Contenido que no cumple el esquema (salida en un paso sin medida)
    const bad = swim(400)
    bad.steps = [{ type: "step", id: uuid(), phase: "main", measure: { kind: "open" }, rest: { kind: "sendoff", seconds: 90 } }]
    await assert.rejects(coachA.sessions.updateContent({ id: s!.id, content: bad }), isTrpc("BAD_REQUEST"))
  })

  it("resistencia: solo sesiones planeadas de un coach del equipo (en curso, canceladas, otro equipo y atletas no)", async () => {
    const { coachA, coachB, athleteA } = fx.callers
    const r = await coachA.routines.create({ teamId, name: "Natación reglas", discipline: "swim", content: swim(400) })
    const edited = swim(800)

    // Iniciada por el atleta
    const [started] = await coachA.sessions.createMany({ routineId: r.id, teamId, athleteIds: [athleteId], dates: [day(0)] })
    await athleteA.sessions.activate({ id: started!.id })
    await assert.rejects(coachA.sessions.updateContent({ id: started!.id, content: edited }), isTrpc("BAD_REQUEST"))

    // Cancelada
    const [cancelled] = await coachA.sessions.createMany({ routineId: r.id, teamId, athleteIds: [athleteId], dates: [day(34)] })
    await coachA.sessions.cancel({ id: cancelled!.id })
    await assert.rejects(coachA.sessions.updateContent({ id: cancelled!.id, content: edited }), isTrpc("BAD_REQUEST"))

    // Otro equipo y atleta; sesión que no existe
    const [ok] = await coachA.sessions.createMany({ routineId: r.id, teamId, athleteIds: [athleteId], dates: [day(35)] })
    await assert.rejects(coachB.sessions.updateContent({ id: ok!.id, content: edited }), isTrpc("FORBIDDEN"))
    await assert.rejects(athleteA.sessions.updateContent({ id: ok!.id, content: edited }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachA.sessions.updateContent({ id: uuid(), content: edited }), isTrpc("NOT_FOUND"))

    // La planeada sí se edita
    const saved = await coachA.sessions.updateContent({ id: ok!.id, content: edited })
    assert.deepEqual(saved.endurance, edited)
  })

  it("un plan ya aplicado conserva sus sesiones al editar la plantilla, y editar una de esas sesiones no cambia la plantilla", async () => {
    const { coachA } = fx.callers
    const original = swim(400)
    const r = await coachA.routines.create({ teamId, name: "Natación del plan", discipline: "swim", content: original })
    const plan = await coachA.plans.create({ teamId, name: "Plan independiente", weeks: 1, workouts: [{ week: 1, weekday: 1, routineId: r.id }] } as never)
    const start = new Date(Date.now() + 28 * 86_400_000)
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7))
    await coachA.plans.schedule({ planId: plan.planId, athleteIds: [athleteId], startDate: start.toISOString().slice(0, 10), dryRun: false })
    const { db } = await import("@atleta/db/client")
    const { trainingSession } = await import("@atleta/db/schema")
    const { and, eq } = await import("drizzle-orm")
    const applied = await db.select().from(trainingSession).where(and(eq(trainingSession.routineId, r.id), eq(trainingSession.teamId, teamId)))
    assert.equal(applied.length, 1)
    assert.deepEqual(applied[0]!.content, original)

    // Plantilla → sesión del plan aplicado
    const tplEdit = swim(1500, 3)
    await coachA.routines.updateContent({ id: r.id, content: tplEdit })
    assert.deepEqual((await rowsOf(applied[0]!.id)).content, original)

    // Sesión del plan aplicado → plantilla (y el plan, que solo guarda la referencia a la plantilla)
    const sessionEdit = swim(900, 1)
    await coachA.sessions.updateContent({ id: applied[0]!.id, content: sessionEdit })
    assert.deepEqual((await coachA.routines.get({ id: r.id })).endurance, tplEdit)
    assert.deepEqual((await coachA.sessions.get({ id: applied[0]!.id })).endurance, sessionEdit)
  })
})
