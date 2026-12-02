// Herramientas MCP de rutinas de resistencia (P4a) contra la API real: create_routine con discipline y
// endurance, get_routine (outline con lines y estimate, con y sin athleteId; detail con ids), update_routine
// conservando ids, list_routines con discipline, fetch con lines, coach sin el flag y fuerza sin cambios.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { callerFor, catalogExerciseIds, createFixtures, signUp, type Fixtures } from "./fixtures"
import { mcpClientFor, type McpTestClient } from "./mcp-inmemory"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const NO_FLAG_EMAIL = "coach-sin-endurance@test.local"

type Step = { type: "step" | "repeat"; id: string; steps?: Step[]; measure?: { kind: string; meters?: number; seconds?: number }; [k: string]: unknown }
type Created = { routineId: string; teamId: string; discipline?: string; updatedAt: string; itemCount: number }
type Outline = {
  id: string; discipline?: string; updatedAt: string; lines?: string[]; items?: unknown[]; content?: unknown; endurance?: unknown
  estimate?: { estimated: boolean; durationSeconds: number; distanceMeters: number; byZone: Record<string, { seconds: number }> }
}
type Detail = { updatedAt: string; endurance?: { environment?: string; steps: Step[] }; content?: unknown; lines?: unknown }

const swimContent = () => ({
  environment: "pool_25",
  notes: "Técnica y series",
  steps: [
    { type: "step", phase: "warmup", measure: { kind: "distance", meters: 400 }, target: { zone: 1 }, swim: { stroke: "free" } },
    {
      type: "repeat", times: 6, label: "Serie principal", restAfterSeconds: 30,
      steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 3 }, swim: { stroke: "free" }, rest: { kind: "sendoff", seconds: 120 } }],
    },
  ],
})
const runContent = () => ({
  steps: [
    { type: "step", phase: "warmup", measure: { kind: "time", seconds: 600 }, target: { zone: 1 } },
    { type: "repeat", times: 4, steps: [
      { type: "step", phase: "main", measure: { kind: "distance", meters: 1000 }, target: { zone: 3 } },
      { type: "step", phase: "recovery", measure: { kind: "time", seconds: 120 }, target: { zone: 1 } },
    ] },
  ],
})
const bikeContent = () => ({
  environment: "indoor",
  steps: [{ type: "step", phase: "main", measure: { kind: "time", seconds: 1200 }, target: { powerPctFtp: 85, cadenceRpm: [85, 95] } }],
})

const ids = (nodes: Step[]): string[] => nodes.flatMap((n) => (n.type === "repeat" ? [n.id, ...ids(n.steps ?? [])] : [n.id]))

describe("MCP: rutinas de resistencia (P4a)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let mcp: McpTestClient
  let noFlag: McpTestClient
  let athleteId: string
  const created: Record<string, Created> = {}

  before(async () => {
    // El coach "sin flag" tiene el conector (mcp) pero no endurance
    server = await startTestServer({ env: { FEATURE_MCP_USERS: NO_FLAG_EMAIL } })
    fx = await createFixtures(server.baseUrl)
    athleteId = fx.users.athleteA.id
    mcp = await mcpClientFor(fx.users.coachA)
    const u = await signUp(server.baseUrl, NO_FLAG_EMAIL, "Coach sin endurance")
    await (await callerFor(u)).teams.create({ name: "Equipo sin endurance" })
    noFlag = await mcpClientFor(u)
    // Zonas de carrera del atleta de A: la zona 3 a 4:40–5:00 por km
    await fx.callers.coachA.zones.set({
      teamId: fx.teams.a.id, athleteId, discipline: "run",
      zones: [
        { zone: 1, paceMin: 360, paceMax: 420, hrMin: 110, hrMax: 130 },
        { zone: 2, paceMin: 320, paceMax: 360, hrMin: 130, hrMax: 150 },
        { zone: 3, paceMin: 280, paceMax: 300, hrMin: 150, hrMax: 165 },
      ],
    })
  })

  after(async () => {
    await mcp?.close()
    await noFlag?.close()
    await server?.close()
  })

  it("create_routine crea natación, ciclismo y carrera con endurance y devuelve la disciplina", async () => {
    created.swim = await mcp.ok<Created>("create_routine", { name: "Natación series", discipline: "swim", endurance: swimContent() })
    created.bike = await mcp.ok<Created>("create_routine", { name: "Bici sweet spot", discipline: "bike", endurance: bikeContent() })
    created.run = await mcp.ok<Created>("create_routine", { name: "Carrera 4 × 1 km", discipline: "run", endurance: runContent() })
    for (const [d, r] of Object.entries(created)) {
      assert.equal(r.discipline, d)
      assert.equal(r.teamId, fx.teams.a.id)
      assert.equal(r.itemCount, 2 - (d === "bike" ? 1 : 0))
    }
    // Quedó guardada como v2 de su disciplina, con los ids generados
    const [{ db }, { routine }, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    const [row] = await db.select().from(routine).where(eq(routine.id, created.swim!.routineId))
    assert.equal(row!.discipline, "swim")
    const stored = row!.content as unknown as { v: number; discipline: string; steps: Step[] }
    assert.deepEqual([stored.v, stored.discipline], [2, "swim"])
    assert.ok(ids(stored.steps).every((id) => /^[0-9a-f-]{36}$/.test(id)))
  })

  it("create_routine: discipline y endurance se exigen entre sí y son excluyentes con content", async () => {
    const base = { name: "Inválida" }
    for (const bad of [
      { discipline: "swim" },
      { endurance: swimContent() },
      { discipline: "swim", endurance: swimContent(), content: { items: [] } },
      { discipline: "strength", endurance: swimContent() },
      { discipline: "run", endurance: swimContent() },
      { discipline: "swim", endurance: { steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 0 } }] } },
    ]) {
      const e = await mcp.fail("create_routine", { ...base, ...bad })
      assert.equal(e.code, "INVALID_INPUT", JSON.stringify(bad).slice(0, 80))
    }
  })

  it("create_routine rechaza ids repetidos diciendo cuál y un paso sin measure con el campo real", async () => {
    const id = crypto.randomUUID()
    const dup = await mcp.fail("create_routine", {
      name: "Ids repetidos", discipline: "run",
      endurance: { steps: [
        { type: "step", id, phase: "main", measure: { kind: "time", seconds: 600 } },
        { type: "step", id, phase: "cooldown", measure: { kind: "open" } },
      ] },
    })
    assert.equal(dup.code, "INVALID_INPUT")
    assert.ok(dup.message.includes(`El id ${id} está repetido`), dup.message)
    assert.match(dup.message, /endurance\.steps\.1\.id/)
    const missing = await mcp.fail("create_routine", { name: "Sin measure", discipline: "run", endurance: { steps: [{ type: "step", phase: "main" }] } })
    assert.match(missing.message, /endurance\.steps\.0\.measure: es obligatorio/)
    const deep = await mcp.fail("create_routine", {
      name: "Muy anidada", discipline: "run",
      endurance: { steps: [{ type: "repeat", times: 2, steps: [{ type: "repeat", times: 2, steps: [{ type: "repeat", times: 2, steps: [{ type: "step", phase: "main", measure: { kind: "open" } }] }] }] }] },
    })
    assert.match(deep.message, /Máximo 2 niveles/)
  })

  it("get_routine outline: lines y estimate sin athleteId (zonas por defecto, estimated) y con athleteId (zonas vigentes)", async () => {
    const plain = await mcp.ok<Outline>("get_routine", { routineId: created.run!.routineId })
    assert.equal(plain.discipline, "run")
    assert.equal(plain.items, undefined)
    assert.equal(plain.content, undefined)
    assert.ok(plain.lines!.length >= 2)
    assert.equal(plain.estimate!.estimated, true)

    const withZones = await mcp.ok<Outline>("get_routine", { routineId: created.run!.routineId, athleteId })
    assert.equal(withZones.estimate!.estimated, false)
    assert.ok(withZones.lines!.some((l) => l.includes("lpm")), "las líneas muestran el rango de FC de la zona")
    assert.ok(withZones.estimate!.durationSeconds < plain.estimate!.durationSeconds, "ritmo de zona 3 más rápido que el de por defecto")

    // Natación: sin zonas guardadas con athleteId sigue siendo estimado
    const swimNoZones = await mcp.ok<Outline>("get_routine", { routineId: created.swim!.routineId, athleteId })
    assert.equal(swimNoZones.estimate!.estimated, true)
    assert.ok(swimNoZones.lines!.length >= 2)
  })

  it("get_routine con athleteId: el atleta lee las suyas (OK) y no las de otro (FORBIDDEN)", async () => {
    const athlete = await mcpClientFor(fx.users.athleteA)
    try {
      const own = await athlete.ok<Outline>("get_routine", { routineId: created.run!.routineId, athleteId })
      assert.equal(own.estimate!.estimated, false)
      const other = await athlete.fail("get_routine", { routineId: created.run!.routineId, athleteId: fx.users.coachA.id })
      assert.equal(other.code, "FORBIDDEN")
    } finally {
      await athlete.close()
    }
  })

  it("get_routine con athleteId: solo el coach del equipo; atleta de otro equipo es NOT_FOUND", async () => {
    const wrongTeam = await mcp.fail("get_routine", { routineId: created.run!.routineId, athleteId: fx.users.coachB.id })
    assert.equal(wrongTeam.code, "NOT_FOUND")
    const coachB = await mcpClientFor(fx.users.coachB)
    try {
      const e = await coachB.fail("get_routine", { routineId: created.run!.routineId, athleteId })
      assert.ok(["FORBIDDEN", "NOT_FOUND"].includes(e.code), e.code)
    } finally {
      await coachB.close()
    }
  })

  it("get_routine detail: endurance con ids y sin content; update_routine los conserva", async () => {
    const detail = await mcp.ok<Detail>("get_routine", { routineId: created.swim!.routineId, format: "detail" })
    assert.equal(detail.content, undefined)
    assert.equal(detail.lines, undefined)
    assert.equal(detail.endurance!.environment, "pool_25")
    const before = ids(detail.endurance!.steps)
    assert.equal(before.length, 3)

    // Cambia la serie principal (100 → 150 m) conservando los ids tal cual
    const edited = structuredClone(detail.endurance!)
    const repeat = edited.steps[1]!
    repeat.steps![0]!.measure = { kind: "distance", meters: 150 }
    const updated = await mcp.ok<Created>("update_routine", { routineId: created.swim!.routineId, expectedUpdatedAt: detail.updatedAt, endurance: edited })
    assert.equal(updated.discipline, "swim")
    assert.notEqual(updated.updatedAt, detail.updatedAt)

    const after = await mcp.ok<Detail>("get_routine", { routineId: created.swim!.routineId, format: "detail" })
    assert.deepEqual(ids(after.endurance!.steps), before)
    assert.equal(after.endurance!.steps[1]!.steps![0]!.measure!.meters, 150)

    // Sin ids se generan nuevos; con expectedUpdatedAt viejo falla con CONFLICT
    const noIds = JSON.parse(JSON.stringify(edited, (k, v) => (k === "id" ? undefined : v)))
    const conflict = await mcp.fail("update_routine", { routineId: created.swim!.routineId, expectedUpdatedAt: detail.updatedAt, endurance: noIds })
    assert.equal(conflict.code, "CONFLICT")
    await mcp.ok("update_routine", { routineId: created.swim!.routineId, expectedUpdatedAt: after.updatedAt, endurance: noIds })
    const regenerated = await mcp.ok<Detail>("get_routine", { routineId: created.swim!.routineId, format: "detail" })
    assert.equal(ids(regenerated.endurance!.steps).length, 3)
    assert.ok(ids(regenerated.endurance!.steps).every((id) => !before.includes(id)))
  })

  it("update_routine: content en una de resistencia y endurance en una de fuerza fallan (la disciplina no cambia)", async () => {
    const swimDetail = await mcp.ok<Detail>("get_routine", { routineId: created.swim!.routineId, format: "detail" })
    const a = await mcp.fail("update_routine", { routineId: created.swim!.routineId, expectedUpdatedAt: swimDetail.updatedAt, content: { items: [] } })
    assert.equal(a.code, "INVALID_INPUT")
    const both = await mcp.fail("update_routine", { routineId: created.swim!.routineId, expectedUpdatedAt: swimDetail.updatedAt, content: { items: [] }, endurance: swimContent() })
    assert.equal(both.code, "INVALID_INPUT")

    const strength = await mcp.ok<Created>("create_routine", { name: "Fuerza", content: { items: [] } })
    assert.equal(strength.discipline, undefined)
    const b = await mcp.fail("update_routine", { routineId: strength.routineId, expectedUpdatedAt: strength.updatedAt, endurance: swimContent() })
    assert.equal(b.code, "INVALID_INPUT")
    // Solo renombrar una de resistencia sigue funcionando
    const renamed = await mcp.ok<Created & { name: string }>("update_routine", { routineId: created.swim!.routineId, expectedUpdatedAt: swimDetail.updatedAt, name: "Natación renombrada" })
    assert.equal(renamed.name, "Natación renombrada")
    assert.equal(renamed.discipline, "swim")
  })

  it("las herramientas de edición fina rechazan rutinas de resistencia con un mensaje que apunta a update_routine", async () => {
    const e = await mcp.fail("update_sets", { routineId: created.run!.routineId, itemId: crypto.randomUUID(), sets: [{ setType: "reps", targetReps: 5 }] })
    assert.equal(e.code, "BAD_REQUEST")
    assert.match(e.message, /update_routine/)
    assert.doesNotMatch(e.message, /P4/)
  })

  it("list_routines: filtro discipline y discipline en el resumen de resistencia (fuerza sin cambios)", async () => {
    const all = await mcp.ok<{ routines: { id: string; discipline?: string; exerciseCount: number }[] }>("list_routines", {})
    const byId = new Map(all.routines.map((r) => [r.id, r]))
    assert.equal(byId.get(created.swim!.routineId)?.discipline, "swim")
    assert.equal(byId.get(created.run!.routineId)?.discipline, "run")
    const strength = all.routines.find((r) => r.discipline === undefined)
    assert.ok(strength, "hay rutinas de fuerza sin campo discipline")

    const runs = await mcp.ok<{ total: number; routines: { id: string; discipline?: string }[] }>("list_routines", { discipline: "run" })
    assert.deepEqual(runs.routines.map((r) => r.id), [created.run!.routineId])
    const str = await mcp.ok<{ routines: { id: string; discipline?: string }[] }>("list_routines", { discipline: "strength" })
    assert.ok(str.routines.length > 0 && str.routines.every((r) => r.discipline === undefined))
    assert.ok(!str.routines.some((r) => r.id === created.run!.routineId))
  })

  it("search y fetch: el documento de una rutina de resistencia trae las líneas en notación", async () => {
    const found = await mcp.ok<{ results: { id: string }[] }>("search", { query: "Carrera 4" })
    assert.ok(found.results.some((r) => r.id === `routine:${created.run!.routineId}`))
    const doc = await mcp.ok<{ text: string; id: string }>("fetch", { id: `routine:${created.run!.routineId}` })
    assert.match(doc.text, /Rutina de resistencia \(run\)/)
    assert.match(doc.text, /Z3/)
    assert.doesNotMatch(doc.text, /llega en P4/)
  })

  it("fuerza no cambia: outline con items, sin lines ni estimate; detail con content", async () => {
    const exerciseId = (await catalogExerciseIds(1))[0]!
    const c = await mcp.ok<Created>("create_routine", { name: "Fuerza idéntica", content: { items: [{ type: "exercise", exerciseId, sets: { count: 3, setType: "reps", targetReps: 5 } }] } })
    assert.equal("discipline" in c, false)
    const outline = await mcp.ok<Outline>("get_routine", { routineId: c.routineId })
    assert.equal(outline.items!.length, 1)
    assert.equal(outline.lines, undefined)
    assert.equal(outline.estimate, undefined)
    assert.equal("discipline" in outline, false)
    // athleteId se ignora en fuerza
    const withAthlete = await mcp.ok<Outline>("get_routine", { routineId: c.routineId, athleteId })
    assert.equal(withAthlete.items!.length, 1)
    const detail = await mcp.ok<Detail>("get_routine", { routineId: c.routineId, format: "detail" })
    assert.equal(detail.endurance, undefined)
    assert.ok(detail.content)
  })

  it("coach sin el flag endurance: no ve discipline/endurance/athleteId en tools/list y endurance es INVALID_INPUT", async () => {
    const { tools } = await noFlag.client.listTools()
    const props = (name: string) => Object.keys(tools.find((t) => t.name === name)!.inputSchema.properties as object)
    for (const n of ["create_routine", "update_routine", "list_routines", "get_routine"]) {
      assert.ok(!props(n).some((k) => ["discipline", "endurance", "athleteId"].includes(k)), `${n} no debe publicar parámetros de resistencia`)
    }
    const e = await noFlag.fail("create_routine", { name: "X", discipline: "swim", endurance: swimContent() })
    assert.equal(e.code, "INVALID_INPUT")
    const e2 = await noFlag.fail("create_routine", { name: "X", endurance: swimContent() })
    assert.equal(e2.code, "INVALID_INPUT")
    // Fuerza sigue funcionando para él
    const ok = await noFlag.ok<Created>("create_routine", { name: "Fuerza sin flag", content: { items: [] } })
    assert.equal(ok.discipline, undefined)
    // Y con el flag los parámetros sí se publican
    const withFlag = (await mcp.client.listTools()).tools.find((t) => t.name === "create_routine")!
    assert.ok("discipline" in (withFlag.inputSchema.properties as object))
  })

  it("tools/list sigue por debajo del límite de peso con el flag endurance", async () => {
    const size = JSON.stringify((await mcp.client.listTools()).tools).length
    assert.ok(size < 80_000, `con flag pesa ${size}`)
  })
})
