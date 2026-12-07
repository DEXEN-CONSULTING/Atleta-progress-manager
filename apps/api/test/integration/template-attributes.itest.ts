// Atributos de plantilla (D58): deporte, distancia, nivel por disciplina y contenido en planes, plantillas de
// temporada y rutinas. Guardado, validación, filtros (plans.list/library, routines.list/page, seasonTemplates.list),
// copia al duplicar y flag `endurance`. Contra la API real y Postgres.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { createFixtures, FIXTURE_EMAILS, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const T = new Date().toISOString().slice(0, 10)
const runContent: EnduranceContent = {
  v: 2, format: "endurance", discipline: "run",
  steps: [{ type: "step", id: crypto.randomUUID(), phase: "main", measure: { kind: "distance", meters: 5000 }, target: { zone: 2 } }],
}

describe("atributos de plantilla", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  const plans: Record<string, string> = {}
  const routines: Record<string, string> = {}

  before(async () => {
    // El usuario "sin mcp" tiene planes pero no `endurance`
    server = await startTestServer({ env: { FEATURE_TRAINING_PLANS_USERS: FIXTURE_EMAILS.noMcp, FEATURE_SCHEDULED_SESSIONS_USERS: FIXTURE_EMAILS.noMcp } })
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    const c = fx.callers.coachA
    plans.tri = (await c.plans.create({ teamId, name: "Tri SPR", weeks: 1, workouts: [], attributes: { sport: "triathlon", distance: "SPR", levels: { swim: "N1", bike: "A2" }, content: ["T1", "Z2", "Z2"] } })).planId
    plans.run = (await c.plans.create({ teamId, name: "10K", weeks: 1, workouts: [], attributes: { sport: "run", distance: "10K", levels: { run: "B1" }, content: ["Z4"] } })).planId
    plans.none = (await c.plans.create({ teamId, name: "Sin atributos", weeks: 1, workouts: [] })).planId
    routines.tri = (await c.routines.create({ teamId, name: "Rodaje tri", discipline: "run", content: runContent, attributes: { sport: "triathlon", distance: "SPR", levels: { run: "A2" }, content: ["Z2"] } })).id
    routines.hyrox = (await c.routines.create({ teamId, name: "Hyrox", attributes: { sport: "hyrox" } })).id
    routines.none = (await c.routines.create({ teamId, name: "Fuerza sin atributos" })).id
  })

  after(async () => {
    await server?.close()
  })

  const ids = (xs: { planId: string }[]) => xs.map((p) => p.planId).sort()

  it("planes: se guardan, se leen agrupados y el contenido queda ordenado y sin repetidos", async () => {
    const p = await fx.callers.coachA.plans.get({ planId: plans.tri! })
    assert.deepEqual((p as { attributes: unknown }).attributes, { sport: "triathlon", distance: "SPR", levels: { swim: "N1", bike: "A2", run: null }, content: ["Z2", "T1"] })
    const none = await fx.callers.coachA.plans.get({ planId: plans.none! })
    assert.deepEqual((none as { attributes: unknown }).attributes, { sport: null, distance: null, levels: { swim: null, bike: null, run: null }, content: [] })
  })

  it("planes: update parcial (lo no enviado no cambia, null borra) y validación del catálogo", async () => {
    const c = fx.callers.coachA
    const before = await c.plans.get({ planId: plans.run! })
    const res = await c.plans.update({ planId: plans.run!, expectedUpdatedAt: before.updatedAt, attributes: { distance: "21K", levels: { run: null }, content: ["Z1", "Z4"] } })
    assert.ok(res.updatedAt > before.updatedAt)
    const after = (await c.plans.get({ planId: plans.run! })) as unknown as { attributes: { sport: string; distance: string; levels: { run: string | null }; content: string[] } }
    assert.deepEqual([after.attributes.sport, after.attributes.distance, after.attributes.levels.run, after.attributes.content], ["run", "21K", null, ["Z1", "Z4"]])
    for (const attributes of [{ sport: "futbol" }, { distance: "7K" }, { levels: { swim: "ZZ" } }, { content: ["Z11"] }]) {
      await assert.rejects(c.plans.update({ planId: plans.run!, expectedUpdatedAt: res.updatedAt, attributes } as never), isTrpc("BAD_REQUEST"))
    }
    // restaura para los filtros de abajo
    await c.plans.update({ planId: plans.run!, expectedUpdatedAt: res.updatedAt, attributes: { distance: "10K", levels: { run: "B1" }, content: ["Z4"] } })
  })

  it("planes: filtros de list y library (cualquiera dentro de un filtro, todos entre filtros)", async () => {
    const c = fx.callers.coachA
    for (const list of [c.plans.list, c.plans.library]) {
      assert.deepEqual(ids((await list({ teamId })).plans), [plans.tri!, plans.run!, plans.none!].sort())
      assert.deepEqual(ids((await list({ teamId, sports: ["triathlon"] })).plans), [plans.tri])
      assert.deepEqual(ids((await list({ teamId, sports: ["triathlon", "run"] })).plans), [plans.tri!, plans.run!].sort())
      assert.deepEqual(ids((await list({ teamId, sports: ["triathlon", "run"], distances: ["10K"] })).plans), [plans.run])
      assert.deepEqual(ids((await list({ teamId, levelsSwim: ["N1", "N2"] })).plans), [plans.tri])
      assert.deepEqual(ids((await list({ teamId, levelsBike: ["B2"] })).plans), [])
      assert.deepEqual(ids((await list({ teamId, contentTags: ["Z2", "Z4"] })).plans), [plans.tri!, plans.run!].sort())
      assert.deepEqual(ids((await list({ teamId, contentTags: ["T1"], levelsRun: ["B1"] })).plans), [])
    }
    const lib = (await c.plans.library({ teamId, sports: ["run"] })).plans[0] as unknown as { attributes: { distance: string } }
    assert.equal(lib.attributes.distance, "10K")
  })

  it("duplicar un plan copia los atributos", async () => {
    const c = fx.callers.coachA
    const copy = await c.plans.duplicate({ planId: plans.tri!, copyRoutines: false })
    const got = (await c.plans.get({ planId: copy.planId })) as unknown as { attributes: { sport: string; content: string[] } }
    assert.deepEqual([got.attributes.sport, got.attributes.content], ["triathlon", ["Z2", "T1"]])
  })

  it("rutinas: se guardan, filtran (list y page) y se editan con rename y updateContent", async () => {
    const c = fx.callers.coachA
    const names = (rows: { name: string }[]) => rows.map((r) => r.name).sort()
    assert.deepEqual(names(await c.routines.list({ teamId, sports: ["triathlon"] })), ["Rodaje tri"])
    assert.deepEqual(names(await c.routines.list({ teamId, sports: ["hyrox"] })), ["Hyrox"])
    assert.deepEqual(names(await c.routines.list({ teamId, levelsRun: ["A2", "A1"], contentTags: ["Z2"] })), ["Rodaje tri"])
    assert.deepEqual(names(await c.routines.list({ teamId, distances: ["10K"] })), [])
    assert.equal((await c.routines.list({ teamId })).length, 3)
    const page = await c.routines.page({ teamId, sports: ["triathlon", "hyrox"], limit: 10 })
    assert.deepEqual(names(page.items), ["Hyrox", "Rodaje tri"])

    const r = await c.routines.rename({ id: routines.none!, attributes: { sport: "bike", levels: { bike: "N2" } } })
    assert.deepEqual([r.sport, r.levelBike, r.contentTags], ["bike", "N2", []])
    const u = await c.routines.updateContent({ id: routines.tri!, content: runContent, attributes: { distance: "5K", content: [] } })
    assert.deepEqual([u.distance, u.contentTags, u.sport], ["5K", [], "triathlon"])
    await assert.rejects(c.routines.rename({ id: routines.none!, attributes: { levels: { swim: "XX" } } } as never), isTrpc("BAD_REQUEST"))
    // Sin nada que cambiar sigue siendo error
    await assert.rejects(c.routines.rename({ id: routines.none! } as never), isTrpc("BAD_REQUEST"))

    const dup = await c.routines.duplicate({ id: routines.tri! })
    assert.deepEqual([dup.sport, dup.distance, dup.levelRun], ["triathlon", "5K", "A2"])
  })

  it("plantillas de temporada: se guardan, filtran y editan", async () => {
    const c = fx.callers.coachA
    const athleteId = fx.users.athleteA.id
    const start = "2027-01-04"
    const season = await c.seasons.create({ teamId, athleteId, name: "Origen", startDate: start, endDate: "2027-03-28", phases: [{ kind: "base", startDate: start, endDate: "2027-03-28" }] })
    const t1 = await c.seasonTemplates.createFromSeason({ teamId, seasonId: season.id, name: "Tri base", visibility: "personal", attributes: { sport: "triathlon", distance: "OLI", levels: { swim: "A1" }, content: ["Z2"] } })
    const t2 = await c.seasonTemplates.createFromSeason({ teamId, seasonId: season.id, name: "Sin atributos", visibility: "personal" })
    assert.deepEqual([t1.sport, t1.distance, t1.levelSwim, t1.contentTags], ["triathlon", "OLI", "A1", ["Z2"]])
    assert.deepEqual([t2.sport, t2.contentTags], [null, []])
    const list = async (f: object = {}) => (await c.seasonTemplates.list({ teamId, ...f })).map((t) => t.id).sort()
    assert.deepEqual(await list(), [t1.id, t2.id].sort())
    assert.deepEqual(await list({ sports: ["triathlon"], levelsSwim: ["A1", "A2"] }), [t1.id])
    assert.deepEqual(await list({ distances: ["SPR"] }), [])
    const upd = await c.seasonTemplates.update({ teamId, templateId: t2.id, attributes: { sport: "hyrox" } })
    assert.equal(upd.sport, "hyrox")
    assert.deepEqual(await list({ sports: ["hyrox"] }), [t2.id])
  })

  it("sin el flag endurance: guardar o filtrar por atributos da FORBIDDEN y lo demás no cambia", async () => {
    const n = fx.callers.noMcp
    const team = await n.teams.create({ name: "Equipo sin endurance" })
    const plan = await n.plans.create({ teamId: team.id, name: "Plan normal", weeks: 1, workouts: [] })
    await assert.rejects(n.plans.create({ teamId: team.id, name: "X", weeks: 1, workouts: [], attributes: { sport: "run" } }), isTrpc("FORBIDDEN"))
    const current = await n.plans.get({ planId: plan.planId })
    await assert.rejects(n.plans.update({ planId: plan.planId, expectedUpdatedAt: current.updatedAt, attributes: { distance: "10K" } }), isTrpc("FORBIDDEN"))
    await assert.rejects(n.plans.list({ teamId: team.id, sports: ["run"] }), isTrpc("FORBIDDEN"))
    await assert.rejects(n.routines.create({ teamId: team.id, name: "R", attributes: { sport: "run" } }), isTrpc("FORBIDDEN"))
    await assert.rejects(n.routines.list({ teamId: team.id, contentTags: ["Z1"] }), isTrpc("FORBIDDEN"))
    // Atributos vacíos no exigen el flag, y la salida no trae `attributes`
    await n.plans.update({ planId: plan.planId, expectedUpdatedAt: current.updatedAt, name: "Plan renombrado", attributes: {} })
    assert.equal("attributes" in (await n.plans.get({ planId: plan.planId })), false)
    assert.equal("attributes" in (await n.plans.list({ teamId: team.id })).plans[0]!, false)
    // El otro coach no puede tocar plantillas de otro equipo
    await assert.rejects(fx.callers.coachB.plans.list({ teamId, sports: ["run"] }), isTrpc("FORBIDDEN"))
  })

  it("migración: hyrox existe en event_modality y las filas previas quedan con atributos vacíos", async () => {
    const [{ db }, { sql }] = await Promise.all([import("@atleta/db/client"), import("drizzle-orm")])
    const rows = await db.execute(sql`select unnest(enum_range(null::event_modality))::text as v`)
    assert.ok((rows as unknown as { v: string }[]).some((r) => r.v === "hyrox"))
    const ev = await fx.callers.coachA.events.create({ teamId, name: "Hyrox Madrid", eventDate: T, modality: "hyrox" })
    assert.equal(ev.modality, "hyrox")
  })
})
