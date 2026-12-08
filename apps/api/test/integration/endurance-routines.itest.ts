// Rutinas y asignación de resistencia (P3a): routines.* con la unión v1|v2, el flag `endurance`,
// disciplina heredada por las sesiones, visibilidad para el atleta sin flag y share/MCP sin reventar.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, eq } from "drizzle-orm"
import { callerFor, catalogExerciseIds, createFixtures, FIXTURE_EMAILS, signUp, type Caller, type Fixtures } from "./fixtures"
import { mcpClientFor, type McpTestClient } from "./mcp-inmemory"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code

const uuid = () => crypto.randomUUID()
const DAY_MS = 86_400_000
const today = () => new Date().toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)

function enduranceContent(discipline: "swim" | "bike" | "run"): EnduranceContent {
  return {
    v: 2,
    format: "endurance",
    discipline,
    steps: [
      { type: "step", id: uuid(), phase: "warmup", measure: { kind: "distance", meters: 400 }, target: { zone: 1 } },
      {
        type: "repeat",
        id: uuid(),
        times: 4,
        steps: [
          { type: "step", id: uuid(), phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 20 } },
          { type: "step", id: uuid(), phase: "main", measure: { kind: "time", seconds: 60 }, target: { rpe: 3 } },
        ],
      },
    ],
  }
}

function stepIds(nodes: EnduranceContent["steps"]): string[] {
  return nodes.flatMap((n) => (n.type === "repeat" ? [n.id, ...stepIds(n.steps)] : [n.id]))
}

describe("rutinas de resistencia (P3a)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  let flaglessAthlete: Caller
  let flaglessAthleteId: string
  let exerciseId: string
  const routines: Record<"swim" | "bike" | "run", string> = { swim: "", bike: "", run: "" }
  let strengthId: string

  before(async () => {
    const PLAN_FLAGS = [FIXTURE_EMAILS.noMcp, "atleta-sin-flag@test.local"].join(",")
    // Planes habilitados para los dos usuarios sin `endurance`, para probar solo ese flag
    server = await startTestServer({ env: { FEATURE_TRAINING_PLANS_USERS: PLAN_FLAGS, FEATURE_SCHEDULED_SESSIONS_USERS: PLAN_FLAGS } })
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    exerciseId = (await catalogExerciseIds(1))[0]!
    // Atleta del equipo A sin ningún flag
    const u = await signUp(server.baseUrl, "atleta-sin-flag@test.local", "Atleta sin flag")
    flaglessAthlete = await callerFor(u)
    flaglessAthleteId = u.id
    const [{ db }, { team }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    await db.update(team).set({ maxAthletes: 5 }).where(eq(team.id, teamId))
    const { token } = await fx.callers.coachA.teams.generateInviteLink({ teamId })
    await flaglessAthlete.teams.joinViaInvite({ token })
  })

  after(async () => {
    await server?.close()
  })

  it("crea rutinas de natación, bici y carrera con el flag; la salida proyecta content y endurance", async () => {
    const { coachA } = fx.callers
    for (const d of ["swim", "bike", "run"] as const) {
      const content = enduranceContent(d)
      const r = await coachA.routines.create({ teamId, name: `Rutina ${d}`, discipline: d, content })
      routines[d] = r.id
      assert.equal(r.discipline, d)
      assert.deepEqual(r.content, { v: 1, items: [] })
      assert.deepEqual(r.endurance, content)
      // get y list devuelven la misma proyección
      const got = await coachA.routines.get({ id: r.id })
      assert.deepEqual(got.content, { v: 1, items: [] })
      assert.deepEqual(got.endurance, content)
      assert.deepEqual(got.exerciseNames, {})
    }
    const list = await coachA.routines.list({ teamId, discipline: "bike" })
    assert.deepEqual(list.map((r) => r.id), [routines.bike])
    assert.equal(list[0]!.endurance?.discipline, "bike")
    // Fuerza: igual que antes y endurance null
    const s = await coachA.routines.create({
      teamId, name: "Fuerza",
      content: { v: 1, items: [{ type: "exercise", id: uuid(), exerciseId, order: 0, sets: [{ setNumber: 1, setType: "reps", targetReps: 5 }] } as never] },
    })
    strengthId = s.id
    assert.equal(s.discipline, "strength")
    assert.equal(s.endurance, null)
    assert.equal(s.content.items.length, 1)
    const all = await coachA.routines.list({ teamId })
    assert.equal(all.length, 4)
  })

  it("sin el flag endurance: FORBIDDEN al crear/leer y las rutinas quedan ocultas en list", async () => {
    const { noMcp, coachA } = fx.callers
    // El usuario sin flags no es miembro del equipo A: se prueba en su propio equipo
    const own = await noMcp.teams.create({ name: "Equipo sin flags" })
    await assert.rejects(noMcp.routines.create({ teamId: own.id, name: "Nadar", discipline: "swim", content: enduranceContent("swim") }), isTrpc("FORBIDDEN"))
    // Fuerza sin flag funciona igual que siempre
    const ok = await noMcp.routines.create({ teamId: own.id, name: "Fuerza", content: { v: 1, items: [] } })
    assert.equal(ok.discipline, "strength")

    // Una rutina endurance en un equipo donde el coach sí tiene flag, vista por un atleta sin flag
    await assert.rejects(flaglessAthlete.routines.get({ id: routines.swim }), isTrpc("FORBIDDEN"))
    const visible = await flaglessAthlete.routines.list({ teamId })
    assert.deepEqual(visible.map((r) => r.id), [strengthId])
    assert.deepEqual(await flaglessAthlete.routines.list({ teamId, discipline: "swim" }), [])
    // Con flag se ven las 4
    assert.equal((await coachA.routines.list({ teamId })).length, 4)
  })

  it("disciplina y contenido deben coincidir (BAD_REQUEST)", async () => {
    const { coachA } = fx.callers
    await assert.rejects(coachA.routines.create({ teamId, name: "x", discipline: "swim", content: enduranceContent("bike") }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.routines.create({ teamId, name: "x", discipline: "run", content: { v: 1, items: [] } }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.routines.create({ teamId, name: "x", discipline: "strength", content: enduranceContent("run") }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.routines.create({ teamId, name: "x", discipline: "run" }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.routines.create({ teamId, name: "x", category: "evaluation", discipline: "run", content: enduranceContent("run") }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.routines.create({ teamId, name: "x", discipline: "run", content: { v: 2, format: "endurance", discipline: "run", steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 99 } }] } as never }), isTrpc("BAD_REQUEST"))
  })

  it("updateContent acepta v2 de la misma disciplina y no cambia la disciplina de la rutina", async () => {
    const { coachA } = fx.callers
    const next = enduranceContent("swim")
    const updated = await coachA.routines.updateContent({ id: routines.swim, content: next })
    assert.deepEqual(updated.endurance, next)
    assert.deepEqual(updated.content, { v: 1, items: [] })
    await assert.rejects(coachA.routines.updateContent({ id: routines.swim, content: enduranceContent("run") }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.routines.updateContent({ id: routines.swim, content: { v: 1, items: [] } }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.routines.updateContent({ id: strengthId, content: enduranceContent("swim") }), isTrpc("BAD_REQUEST"))
    assert.equal((await coachA.routines.get({ id: routines.swim })).discipline, "swim")
    // rename y archive también proyectan
    const renamed = await coachA.routines.rename({ id: routines.swim, name: "Natación 2" })
    assert.deepEqual(renamed.endurance, next)
    const archived = await coachA.routines.archive({ id: routines.swim })
    assert.ok(archived.archivedAt)
    assert.deepEqual(archived.content, { v: 1, items: [] })
    await coachA.routines.archive({ id: routines.swim, archived: false })
  })

  it("duplicate copia la disciplina y crea uuids nuevos recursivos", async () => {
    const { coachA } = fx.callers
    const original = await coachA.routines.get({ id: routines.bike })
    const copy = await coachA.routines.duplicate({ id: routines.bike })
    assert.equal(copy.discipline, "bike")
    assert.ok(copy.endurance)
    const oldIds = new Set(stepIds(original.endurance!.steps))
    const newIds = stepIds(copy.endurance!.steps)
    assert.equal(newIds.length, oldIds.size)
    assert.ok(newIds.every((id) => !oldIds.has(id)))
    assert.deepEqual({ ...copy.endurance!, steps: [] }, { ...original.endurance!, steps: [] })
    // Fuerza sigue duplicándose normal
    const sCopy = await coachA.routines.duplicate({ id: strengthId })
    assert.equal(sCopy.discipline, "strength")
    assert.equal(sCopy.endurance, null)
    // Sin flag no se puede duplicar
    await assert.rejects(flaglessAthlete.routines.duplicate({ id: routines.bike }), isTrpc("FORBIDDEN"))
  })

  it("asignar: sessions.create/createMany/createSequence copian discipline y el snapshot v2", async () => {
    const { coachA } = fx.callers
    const { db } = await import("@atleta/db/client")
    const { trainingSession } = await import("@atleta/db/schema")
    const { eq } = await import("drizzle-orm")
    const snapshot = async (id: string) => (await db.select().from(trainingSession).where(eq(trainingSession.id, id)))[0]!

    const one = await coachA.sessions.create({ routineId: routines.run, teamId, athleteIds: [athleteId] })
    const row = await snapshot(one.id)
    assert.equal(row.discipline, "run")
    assert.equal((row.content as unknown as EnduranceContent).v, 2)

    const many = await coachA.sessions.createMany({ routineId: routines.bike, teamId, athleteIds: [athleteId], dates: [addDays(today(), 1), addDays(today(), 2)] })
    assert.equal(many.length, 2)
    for (const s of many) assert.equal((await snapshot(s.id)).discipline, "bike")

    const seq = await coachA.sessions.createSequence({ teamId, athleteIds: [athleteId], dates: [addDays(today(), 3)], steps: [{ routineId: routines.swim }, { routineId: strengthId }] })
    assert.equal(seq.length, 2)
    assert.deepEqual((await Promise.all(seq.map((s) => snapshot(s.id)))).map((s) => s.discipline), ["swim", "strength"])
  })

  it("plans.schedule copia discipline a las sesiones y exige el flag; duplicate_plan copia la disciplina", async () => {
    const { coachA } = fx.callers
    const { db } = await import("@atleta/db/client")
    const { trainingSession, routine } = await import("@atleta/db/schema")
    const { and, eq, isNotNull } = await import("drizzle-orm")
    const plan = await coachA.plans.create({
      teamId, name: "Mesociclo", weeks: 1,
      workouts: [{ week: 1, weekday: 7, routineId: routines.run }, { week: 1, weekday: 7, routineId: strengthId }],
    })
    const start = addDays(today(), 7)
    const res = await coachA.plans.schedule({ planId: plan.planId, athleteIds: [athleteId], startDate: start })
    assert.ok(res)
    const sessions = await db.select().from(trainingSession).where(and(eq(trainingSession.teamId, teamId), isNotNull(trainingSession.planAssignmentId)))
    assert.equal(sessions.length, 2)
    assert.deepEqual(sessions.map((s) => s.discipline).sort(), ["run", "strength"])

    const dup = await coachA.plans.duplicate({ planId: plan.planId, copyRoutines: true })
    assert.equal(dup.createdRoutines.length, 2)
    const copied = await db.select().from(routine).where(eq(routine.name, "Rutina run (copia)"))
    assert.equal(copied.length, 1)
    assert.equal(copied[0]!.discipline, "run")
    assert.equal((copied[0]!.content as unknown as EnduranceContent).v, 2)
  })

  /** Sesión de resistencia del atleta sin flag: asignada cuando tenía el flag (se simula pasándole la fila por BD). */
  const flaglessEndurance = async (date: string, position?: number): Promise<string> => {
    const [{ db }, { athleteSession }, { eq: eqOp }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    const [e] = await fx.callers.coachA.sessions.createMany({ routineId: routines.run, teamId, athleteIds: [athleteId], dates: [date], position })
    await db.update(athleteSession).set({ athleteId: flaglessAthleteId }).where(eqOp(athleteSession.sessionId, e!.id))
    return e!.id
  }

  it("el atleta sin flag no ve ni abre la sesión endurance; con flag sí; fuerza intacta", async () => {
    const { coachA, athleteA } = fx.callers
    const date = addDays(today(), 10)
    const [e] = await coachA.sessions.createMany({ routineId: routines.run, teamId, athleteIds: [athleteId], dates: [date] })
    // Asignarla al atleta sin flag se rechaza (D31); aquí se simula una sesión previa (o un flag retirado) por BD
    await assert.rejects(coachA.sessions.createMany({ routineId: routines.run, teamId, athleteIds: [flaglessAthleteId], dates: [date] }), isTrpc("BAD_REQUEST"))
    const ef = await flaglessEndurance(date)
    const [s] = await coachA.sessions.createMany({ routineId: strengthId, teamId, athleteIds: [flaglessAthleteId], dates: [date] })

    const range = { from: date, to: date }
    // Atleta con flag
    assert.ok((await athleteA.sessions.myList({ teamId })).some((x) => x.id === e!.id))
    assert.ok((await athleteA.sessions.myPending()).some((x) => x.id === e!.id))
    assert.ok((await athleteA.sessions.myCalendar(range)).some((x) => x.sessionId === e!.id))
    // Atleta sin flag
    assert.ok(!(await flaglessAthlete.sessions.myList({ teamId })).some((x) => x.id === ef))
    assert.ok(!(await flaglessAthlete.sessions.myPending()).some((x) => x.id === ef))
    assert.ok(!(await flaglessAthlete.sessions.myCalendar(range)).some((x) => x.sessionId === ef))
    await assert.rejects(flaglessAthlete.sessions.get({ id: ef }), isTrpc("FORBIDDEN"))
    await assert.rejects(flaglessAthlete.sessions.myProgress({ sessionId: ef }), isTrpc("FORBIDDEN"))
    // La de fuerza se ve igual
    assert.ok((await flaglessAthlete.sessions.myList({ teamId })).some((x) => x.id === s!.id))
    assert.ok((await flaglessAthlete.sessions.myPending()).some((x) => x.id === s!.id))
    assert.ok((await flaglessAthlete.sessions.myCalendar(range)).some((x) => x.sessionId === s!.id))
    await flaglessAthlete.sessions.get({ id: s!.id })
    // sessions.list (coach con flag ve ambas)
    const listed = await coachA.sessions.list({ teamId, from: date, to: date })
    assert.ok(listed.some((x) => x.id === e!.id) && listed.some((x) => x.id === s!.id))
  })

  it("compartir una rutina de resistencia por enlace es BAD_REQUEST", async () => {
    const { coachA } = fx.callers
    await assert.rejects(coachA.share.createLink({ routineId: routines.run }), (err: unknown) => err instanceof TRPCError && err.code === "BAD_REQUEST" && /resistencia/.test(err.message))
  })

  it("MCP: list_routines y get_routine no revientan con una rutina v2; la edición fina da un error claro", async () => {
    const mcp: McpTestClient = await mcpClientFor(fx.users.coachA)
    try {
      const list = await mcp.ok<{ routines: { id: string; itemCount: number; discipline?: string }[] }>("list_routines", { teamId })
      const run = list.routines.find((r) => r.id === routines.run)
      assert.ok(run)
      assert.equal(run.discipline, "run")
      assert.equal(run.itemCount, 2)
      const got = await mcp.ok<{ id: string; items?: unknown[]; lines: string[] }>("get_routine", { routineId: routines.run })
      assert.equal(got.id, routines.run)
      // Desde P4a: resistencia devuelve lines y estimate en vez de items
      assert.equal(got.items, undefined)
      assert.ok(got.lines.length > 0)
      await mcp.ok("get_routine", { routineId: routines.run, format: "detail" })
      const err = await mcp.fail("edit_routine", { routineId: routines.run, ops: [{ op: "remove_item", itemId: uuid() }] })
      assert.match(JSON.stringify(err), /resistencia/)
      assert.match(err.message, /update_routine/)
    } finally {
      await mcp.close()
    }
  })

  it("D31: asignar resistencia a un atleta sin flag es BAD_REQUEST en create, createMany, createSequence y plans.schedule", async () => {
    const { coachA } = fx.callers
    const date = addDays(today(), 20)
    await assert.rejects(coachA.sessions.create({ routineId: routines.bike, teamId, athleteIds: [flaglessAthleteId] }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.sessions.createMany({ routineId: routines.bike, teamId, athleteIds: [athleteId, flaglessAthleteId], dates: [date] }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.sessions.createSequence({ teamId, athleteIds: [flaglessAthleteId], dates: [date], steps: [{ routineId: routines.bike }] }), isTrpc("BAD_REQUEST"))
    const plan = await coachA.plans.create({ teamId, name: "Plan resistencia", weeks: 1, workouts: [{ week: 1, weekday: 7, routineId: routines.bike }] })
    await assert.rejects(coachA.plans.schedule({ planId: plan.planId, athleteIds: [flaglessAthleteId], startDate: addDays(today(), 14) }), isTrpc("BAD_REQUEST"))
    // Fuerza al mismo atleta sí se puede
    await coachA.sessions.createMany({ routineId: strengthId, teamId, athleteIds: [flaglessAthleteId], dates: [date] })
    // plans.get: el atleta sin flag no ve la rutina de resistencia
    const seen = await flaglessAthlete.plans.get({ planId: plan.planId })
    const w = seen.schedule[0]!.days[0]!.workouts[0]!
    assert.equal(w.routineId, null)
    assert.ok(!/bike|Rutina bike/i.test(JSON.stringify(seen)))
    assert.equal((await coachA.plans.get({ planId: plan.planId })).schedule[0]!.days[0]!.workouts[0]!.routineId, routines.bike)
  })

  it("D31: una sesión de resistencia que el atleta sin flag no ve no bloquea las de fuerza del día", async () => {
    const { coachA } = fx.callers
    const { db } = await import("@atleta/db/client")
    const { athleteSession } = await import("@atleta/db/schema")
    const date = today()
    // Atleta sin flag: resistencia (heredada) y después fuerza
    const ef = await flaglessEndurance(date, 0)
    const [s] = await coachA.sessions.createMany({ routineId: strengthId, teamId, athleteIds: [flaglessAthleteId], dates: [date], position: 1 })
    const mine = (await flaglessAthlete.sessions.myList({ teamId })).find((x) => x.id === s!.id)
    assert.equal(mine?.locked, false)
    assert.equal(mine?.lockReason, null)
    // Con el flag, la de fuerza sí espera a la de resistencia
    await coachA.sessions.createMany({ routineId: routines.run, teamId, athleteIds: [athleteId], dates: [date], position: 0 })
    const [s2] = await coachA.sessions.createMany({ routineId: strengthId, teamId, athleteIds: [athleteId], dates: [date], position: 1 })
    const flagged = (await fx.callers.athleteA.sessions.myList({ teamId })).find((x) => x.id === s2!.id)
    assert.equal(flagged?.lockReason, "PREVIOUS_STEP_PENDING")
    // La de resistencia activa del atleta sin flag tampoco da ANOTHER_ACTIVE
    await db.update(athleteSession).set({ status: "active", startedAt: new Date() }).where(and(eq(athleteSession.sessionId, ef), eq(athleteSession.athleteId, flaglessAthleteId)))
    const afterActive = (await flaglessAthlete.sessions.myList({ teamId })).find((x) => x.id === s!.id)
    assert.equal(afterActive?.lockReason, null)
    // myMomentum no cuenta resistencia terminada sin flag
    await db.update(athleteSession).set({ status: "completed", completedAt: new Date() }).where(and(eq(athleteSession.sessionId, ef), eq(athleteSession.athleteId, flaglessAthleteId)))
    assert.equal((await flaglessAthlete.sessions.myMomentum()).length, 0)
  })

  it("sin flag sobre una rutina de resistencia existente: todo FORBIDDEN u oculto", async () => {
    const { noMcp } = fx.callers
    const { db } = await import("@atleta/db/client")
    const { routine, trainingSession, athleteSession } = await import("@atleta/db/schema")
    const own = await noMcp.teams.create({ name: "Coach sin endurance" })
    const content = enduranceContent("run")
    const [r] = await db.insert(routine).values({ teamId: own.id, name: "Carrera heredada", createdBy: fx.users.noMcp.id, discipline: "run", content: content as never }).returning()
    const id = r!.id
    await assert.rejects(noMcp.routines.duplicate({ id }), isTrpc("FORBIDDEN"))
    await assert.rejects(noMcp.routines.archive({ id }), isTrpc("FORBIDDEN"))
    await assert.rejects(noMcp.routines.updateContent({ id, content }), isTrpc("FORBIDDEN"))
    await assert.rejects(noMcp.routines.delete({ id }), isTrpc("FORBIDDEN"))
    await assert.rejects(noMcp.routines.pendingAssignments({ id }), isTrpc("FORBIDDEN"))
    await assert.rejects(noMcp.routines.get({ id }), isTrpc("FORBIDDEN"))
    assert.deepEqual(await noMcp.routines.list({ teamId: own.id }), [])
    assert.deepEqual(await noMcp.routines.list({ teamId: own.id, discipline: "run" }), [])
    // Planes con esa rutina
    await assert.rejects(noMcp.plans.create({ teamId: own.id, name: "P", weeks: 1, workouts: [{ week: 1, weekday: 1, routineId: id }] }), isTrpc("FORBIDDEN"))
    const ok = await noMcp.plans.create({ teamId: own.id, name: "P2", weeks: 1, workouts: [] })
    const upd = await noMcp.plans.get({ planId: ok.planId })
    await assert.rejects(noMcp.plans.update({ planId: ok.planId, expectedUpdatedAt: upd.updatedAt, addWorkouts: [{ week: 1, weekday: 1, routineId: id }] }), isTrpc("FORBIDDEN"))
    // Sesiones de resistencia existentes: ocultas en list, myList, myPending y myCalendar
    const [ses] = await db.insert(trainingSession).values({ teamId: own.id, routineId: id, startedBy: fx.users.noMcp.id, discipline: "run", scheduledDate: today(), status: "active", content: content as never, kind: "main" }).returning()
    await db.insert(athleteSession).values({ sessionId: ses!.id, athleteId: fx.users.noMcp.id, status: "active" })
    assert.ok(!(await noMcp.sessions.list({ teamId: own.id })).some((x) => x.id === ses!.id))
    assert.ok(!(await noMcp.sessions.myList({ teamId: own.id })).some((x) => x.id === ses!.id))
    assert.ok(!(await noMcp.sessions.myPending()).some((x) => x.id === ses!.id))
    assert.ok(!(await noMcp.sessions.myCalendar({ from: today(), to: today() })).some((x) => x.sessionId === ses!.id))
    assert.deepEqual(await noMcp.sessions.dayPlan({ teamId: own.id, athleteIds: [fx.users.noMcp.id], date: today() }), [])
  })

  it("MCP get_routine en detail de una rutina v2 no devuelve el placeholder y trae endurance con ids", async () => {
    const mcp: McpTestClient = await mcpClientFor(fx.users.coachA)
    try {
      const d = await mcp.ok<{ content?: unknown; endurance?: { steps: { id: string }[] } }>("get_routine", { routineId: routines.run, format: "detail" })
      assert.equal(d.content, undefined)
      assert.ok(d.endurance && d.endurance.steps.every((n) => typeof n.id === "string"))
    } finally {
      await mcp.close()
    }
  })
})
