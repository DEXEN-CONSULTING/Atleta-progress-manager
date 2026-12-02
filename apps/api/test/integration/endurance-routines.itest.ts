// Rutinas y asignación de resistencia (P3a): routines.* con la unión v1|v2, el flag `endurance`,
// disciplina heredada por las sesiones, visibilidad para el atleta sin flag y share/MCP sin reventar.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { callerFor, catalogExerciseIds, createFixtures, signUp, type Caller, type Fixtures } from "./fixtures"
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
    server = await startTestServer()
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

  it("el atleta sin flag no ve ni abre la sesión endurance; con flag sí; fuerza intacta", async () => {
    const { coachA, athleteA } = fx.callers
    const date = addDays(today(), 10)
    const [e] = await coachA.sessions.createMany({ routineId: routines.run, teamId, athleteIds: [athleteId, flaglessAthleteId], dates: [date] })
    const [s] = await coachA.sessions.createMany({ routineId: strengthId, teamId, athleteIds: [athleteId, flaglessAthleteId], dates: [date] })

    const range = { from: date, to: date }
    // Atleta con flag
    assert.ok((await athleteA.sessions.myList({ teamId })).some((x) => x.id === e!.id))
    assert.ok((await athleteA.sessions.myPending()).some((x) => x.id === e!.id))
    assert.ok((await athleteA.sessions.myCalendar(range)).some((x) => x.sessionId === e!.id))
    // Atleta sin flag
    assert.ok(!(await flaglessAthlete.sessions.myList({ teamId })).some((x) => x.id === e!.id))
    assert.ok(!(await flaglessAthlete.sessions.myPending()).some((x) => x.id === e!.id))
    assert.ok(!(await flaglessAthlete.sessions.myCalendar(range)).some((x) => x.sessionId === e!.id))
    await assert.rejects(flaglessAthlete.sessions.get({ id: e!.id }), isTrpc("FORBIDDEN"))
    await assert.rejects(flaglessAthlete.sessions.myProgress({ sessionId: e!.id }), isTrpc("FORBIDDEN"))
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
      const got = await mcp.ok<{ id: string; items: unknown[] }>("get_routine", { routineId: routines.run })
      assert.equal(got.id, routines.run)
      assert.deepEqual(got.items, [])
      await mcp.ok("get_routine", { routineId: routines.run, format: "detail" })
      const err = await mcp.fail("edit_routine", { routineId: routines.run, ops: [{ op: "remove_item", itemId: uuid() }] })
      assert.match(JSON.stringify(err), /resistencia/)
    } finally {
      await mcp.close()
    }
  })
})
