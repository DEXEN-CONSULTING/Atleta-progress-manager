// Rutinas y asignación de resistencia (P3a): routines.* con la unión v1|v2, ENABLED_SPORTS,
// disciplina heredada por las sesiones, visibilidad con deportes deshabilitados y share/MCP sin reventar.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, eq } from "drizzle-orm"
import { catalogExerciseIds, createFixtures, type Fixtures } from "./fixtures"
import { mcpClientFor, type McpTestClient } from "./mcp-inmemory"
import { integrationSkip, startTestServer, withSports, type TestServer } from "./setup"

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
  let exerciseId: string
  const routines: Record<"swim" | "bike" | "run", string> = { swim: "", bike: "", run: "" }
  let strengthId: string

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    exerciseId = (await catalogExerciseIds(1))[0]!
    const [{ db }, { team }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    await db.update(team).set({ maxAthletes: 5 }).where(eq(team.id, teamId))
  })

  after(async () => {
    await server?.close()
  })

  it("crea rutinas de natación, bici y carrera ; la salida proyecta content y endurance", async () => {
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

  it("sin deportes de resistencia habilitados: FORBIDDEN al crear/leer y las rutinas quedan ocultas en list", async () => {
    const { noMcp, coachA, athleteA } = fx.callers
    // El usuario noMcp no es miembro del equipo A: se prueba en su propio equipo
    const own = await noMcp.teams.create({ name: "Equipo propio" })
    await withSports("strength", async () => {
      await assert.rejects(noMcp.routines.create({ teamId: own.id, name: "Nadar", discipline: "swim", content: enduranceContent("swim") }), isTrpc("FORBIDDEN"))
      // Fuerza funciona igual que siempre
      const ok = await noMcp.routines.create({ teamId: own.id, name: "Fuerza", content: { v: 1, items: [] } })
      assert.equal(ok.discipline, "strength")

      // Las rutinas de resistencia existentes quedan ocultas
      await assert.rejects(athleteA.routines.get({ id: routines.swim }), isTrpc("FORBIDDEN"))
      const visible = await athleteA.routines.list({ teamId })
      assert.deepEqual(visible.map((r) => r.id), [strengthId])
      assert.deepEqual(await athleteA.routines.list({ teamId, discipline: "swim" }), [])
    })
    // Con todos los deportes se ven las 4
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
    // Con los deportes de resistencia deshabilitados no se puede duplicar
    await withSports("strength", async () => {
      await assert.rejects(coachA.routines.duplicate({ id: routines.bike }), isTrpc("FORBIDDEN"))
    })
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

  it("plans.schedule copia discipline a las sesiones; duplicate_plan copia la disciplina", async () => {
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

  it("con deportes de resistencia deshabilitados el atleta no ve ni abre la sesión endurance; con ellos sí; fuerza intacta", async () => {
    const { coachA, athleteA } = fx.callers
    const date = addDays(today(), 10)
    const [e] = await coachA.sessions.createMany({ routineId: routines.run, teamId, athleteIds: [athleteId], dates: [date] })
    const [s] = await coachA.sessions.createMany({ routineId: strengthId, teamId, athleteIds: [athleteId], dates: [date] })

    const range = { from: date, to: date }
    // Todos los deportes habilitados
    assert.ok((await athleteA.sessions.myList({ teamId })).some((x) => x.id === e!.id))
    assert.ok((await athleteA.sessions.myPending()).some((x) => x.id === e!.id))
    assert.ok((await athleteA.sessions.myCalendar(range)).some((x) => x.sessionId === e!.id))
    await withSports("strength", async () => {
      // Asignar resistencia se rechaza
      await assert.rejects(coachA.sessions.createMany({ routineId: routines.run, teamId, athleteIds: [athleteId], dates: [date] }), isTrpc("FORBIDDEN"))
      assert.ok(!(await athleteA.sessions.myList({ teamId })).some((x) => x.id === e!.id))
      assert.ok(!(await athleteA.sessions.myPending()).some((x) => x.id === e!.id))
      assert.ok(!(await athleteA.sessions.myCalendar(range)).some((x) => x.sessionId === e!.id))
      await assert.rejects(athleteA.sessions.get({ id: e!.id }), isTrpc("FORBIDDEN"))
      await assert.rejects(athleteA.sessions.myProgress({ sessionId: e!.id }), isTrpc("FORBIDDEN"))
      // La de fuerza se ve igual
      assert.ok((await athleteA.sessions.myList({ teamId })).some((x) => x.id === s!.id))
      assert.ok((await athleteA.sessions.myPending()).some((x) => x.id === s!.id))
      assert.ok((await athleteA.sessions.myCalendar(range)).some((x) => x.sessionId === s!.id))
      await athleteA.sessions.get({ id: s!.id })
    })
    // sessions.list (coach con todos los deportes ve ambas)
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

  it("D31: asignar resistencia con los deportes deshabilitados es FORBIDDEN en create, createMany, createSequence y plans.schedule", async () => {
    const { coachA, athleteA } = fx.callers
    const date = addDays(today(), 20)
    const plan = await coachA.plans.create({ teamId, name: "Plan resistencia", weeks: 1, workouts: [{ week: 1, weekday: 7, routineId: routines.bike }] })
    await withSports("strength", async () => {
      await assert.rejects(coachA.sessions.create({ routineId: routines.bike, teamId, athleteIds: [athleteId] }), isTrpc("FORBIDDEN"))
      await assert.rejects(coachA.sessions.createMany({ routineId: routines.bike, teamId, athleteIds: [athleteId], dates: [date] }), isTrpc("FORBIDDEN"))
      await assert.rejects(coachA.sessions.createSequence({ teamId, athleteIds: [athleteId], dates: [date], steps: [{ routineId: routines.bike }] }), isTrpc("FORBIDDEN"))
      await assert.rejects(coachA.plans.schedule({ planId: plan.planId, athleteIds: [athleteId], startDate: addDays(today(), 14) }), isTrpc("FORBIDDEN"))
      // Fuerza al mismo atleta sí se puede
      await coachA.sessions.createMany({ routineId: strengthId, teamId, athleteIds: [athleteId], dates: [date] })
      // plans.get: el atleta no ve la rutina de resistencia
      const seen = await athleteA.plans.get({ planId: plan.planId })
      const w = seen.schedule[0]!.days[0]!.workouts[0]!
      assert.equal(w.routineId, null)
      assert.ok(!/bike|Rutina bike/i.test(JSON.stringify(seen)))
    })
    assert.equal((await coachA.plans.get({ planId: plan.planId })).schedule[0]!.days[0]!.workouts[0]!.routineId, routines.bike)
  })

  it("D31: una sesión de resistencia oculta no bloquea las de fuerza del día", async () => {
    const { coachA, athleteA } = fx.callers
    const { db } = await import("@atleta/db/client")
    const { athleteSession } = await import("@atleta/db/schema")
    const date = today()
    // Resistencia primero y después fuerza
    const [e] = await coachA.sessions.createMany({ routineId: routines.run, teamId, athleteIds: [athleteId], dates: [date], position: 0 })
    const [s] = await coachA.sessions.createMany({ routineId: strengthId, teamId, athleteIds: [athleteId], dates: [date], position: 1 })
    // Con todos los deportes, la de fuerza espera a la de resistencia
    const flagged = (await athleteA.sessions.myList({ teamId })).find((x) => x.id === s!.id)
    assert.equal(flagged?.lockReason, "PREVIOUS_STEP_PENDING")
    await withSports("strength", async () => {
      const mine = (await athleteA.sessions.myList({ teamId })).find((x) => x.id === s!.id)
      assert.equal(mine?.locked, false)
      assert.equal(mine?.lockReason, null)
      // La de resistencia activa oculta tampoco da ANOTHER_ACTIVE
      await db.update(athleteSession).set({ status: "active", startedAt: new Date() }).where(and(eq(athleteSession.sessionId, e!.id), eq(athleteSession.athleteId, athleteId)))
      const afterActive = (await athleteA.sessions.myList({ teamId })).find((x) => x.id === s!.id)
      assert.equal(afterActive?.lockReason, null)
      // myMomentum no cuenta resistencia terminada con el deporte deshabilitado
      await db.update(athleteSession).set({ status: "completed", completedAt: new Date() }).where(and(eq(athleteSession.sessionId, e!.id), eq(athleteSession.athleteId, athleteId)))
      assert.equal((await athleteA.sessions.myMomentum()).length, 0)
    })
  })

  it("con deportes de resistencia deshabilitados y una rutina existente: todo FORBIDDEN u oculto", async () => {
    const { noMcp } = fx.callers
    const { db } = await import("@atleta/db/client")
    const { routine, trainingSession, athleteSession } = await import("@atleta/db/schema")
    const own = await noMcp.teams.create({ name: "Coach sin resistencia" })
    const content = enduranceContent("run")
    const [r] = await db.insert(routine).values({ teamId: own.id, name: "Carrera heredada", createdBy: fx.users.noMcp.id, discipline: "run", content: content as never }).returning()
    const id = r!.id
    await withSports("strength", async () => {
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
    })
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
