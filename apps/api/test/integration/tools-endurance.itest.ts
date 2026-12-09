// Herramientas MCP de rutinas de resistencia (P4a) contra la API real: create_routine con discipline y
// endurance, get_routine (outline con lines y estimate, con y sin athleteId; detail con ids), update_routine
// conservando ids, list_routines con discipline, fetch con lines, coach sin el flag y fuerza sin cambios.
// P4b: edit_endurance_routine (edición fina por operaciones), planes con rutinas inline de resistencia y duplicate_routine v2.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { callerFor, catalogExerciseIds, createFixtures, signUp, type Fixtures } from "./fixtures"
import { mcpClientFor, type McpTestClient } from "./mcp-inmemory"
import { integrationSkip, startTestServer, withSports, type TestServer } from "./setup"

const SOLO_FUERZA_EMAIL = "coach-solo-fuerza@test.local"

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

describe("MCP: rutinas de resistencia (P4a, P4b)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let mcp: McpTestClient
  let noFlagUser: Awaited<ReturnType<typeof signUp>>
  let athleteId: string
  const created: Record<string, Created> = {}
  /** Cliente MCP del coach de equipo propio con ENABLED_SPORTS=strength (la lista de herramientas se arma al conectar). */
  const withoutEndurance = <T,>(fn: (c: McpTestClient) => Promise<T>): Promise<T> =>
    withSports("strength", async () => {
      const c = await mcpClientFor(noFlagUser)
      try { return await fn(c) } finally { await c.close() }
    })

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    athleteId = fx.users.athleteA.id
    mcp = await mcpClientFor(fx.users.coachA)
    // Coach con equipo propio para probar el entorno sin deportes de resistencia (ENABLED_SPORTS=strength)
    const u = await signUp(server.baseUrl, SOLO_FUERZA_EMAIL, "Coach solo fuerza")
    noFlagUser = u
    await (await callerFor(u)).teams.create({ name: "Equipo solo fuerza" })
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

  it("las herramientas de edición fina de fuerza rechazan rutinas de resistencia y apuntan a edit_endurance_routine", async () => {
    const e = await mcp.fail("update_sets", { routineId: created.run!.routineId, itemId: crypto.randomUUID(), sets: [{ setType: "reps", targetReps: 5 }] })
    assert.equal(e.code, "BAD_REQUEST")
    assert.match(e.message, /edit_endurance_routine/)
    assert.doesNotMatch(e.message, /P4/)
    const e2 = await mcp.fail("edit_routine", { routineId: created.run!.routineId, ops: [{ op: "remove_item", itemId: crypto.randomUUID() }] })
    assert.match(e2.message, /edit_endurance_routine/)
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

  it("sin deportes de resistencia: no ve discipline/endurance/athleteId en tools/list y endurance es INVALID_INPUT", async () => {
    await withoutEndurance(async (noEnd) => {
      const { tools } = await noEnd.client.listTools()
      const props = (name: string) => Object.keys(tools.find((t) => t.name === name)!.inputSchema.properties as object)
      for (const n of ["create_routine", "update_routine", "list_routines", "get_routine"]) {
        assert.ok(!props(n).some((k) => ["discipline", "endurance", "athleteId"].includes(k)), `${n} no debe publicar parámetros de resistencia`)
      }
      const e = await noEnd.fail("create_routine", { name: "X", discipline: "swim", endurance: swimContent() })
      assert.equal(e.code, "INVALID_INPUT")
      const e2 = await noEnd.fail("create_routine", { name: "X", endurance: swimContent() })
      assert.equal(e2.code, "INVALID_INPUT")
      // Fuerza sigue funcionando
      const ok = await noEnd.ok<Created>("create_routine", { name: "Fuerza sin resistencia", content: { items: [] } })
      assert.equal(ok.discipline, undefined)
    })
    // Con todos los deportes los parámetros sí se publican
    const all = (await mcp.client.listTools()).tools.find((t) => t.name === "create_routine")!
    assert.ok("discipline" in (all.inputSchema.properties as object))
  })

  it("edit_endurance_routine: ciclo completo (agregar, actualizar, mover, quitar, meta), ids y lines", async () => {
    const r = await mcp.ok<Created>("create_routine", { name: "Edición fina", discipline: "swim", endurance: swimContent() })
    const d0 = await mcp.ok<Detail>("get_routine", { routineId: r.routineId, format: "detail" })
    const [warm, rep] = d0.endurance!.steps as [Step, Step]
    const inner = rep.steps![0]!

    const out = await mcp.ok<{ updatedAt: string; changes: { opIndex: number; type: string; nodeId?: string; summary: string }[]; lines: string[] }>("edit_endurance_routine", {
      routineId: r.routineId,
      expectedUpdatedAt: d0.updatedAt,
      ops: [
        { op: "add_step", step: { phase: "cooldown", measure: { kind: "distance", meters: 200 }, label: "vuelta a la calma" } },
        { op: "update_step", nodeId: inner.id, patch: { measure: { kind: "distance", meters: 200 }, target: { zone: 4 }, rest: null } },
        { op: "update_repeat", nodeId: rep.id, patch: { times: 8, restAfterSeconds: null } },
        { op: "add_step", parentId: rep.id, index: 0, step: { phase: "drills", measure: { kind: "distance", meters: 50 }, swim: { variant: "kick" } } },
        { op: "move_node", nodeId: warm.id, index: 1 },
        { op: "set_meta", notes: "Editada", environment: "pool_50" },
      ],
    })
    assert.equal(out.changes.length, 6)
    assert.deepEqual(out.changes.map((c) => c.type), ["add_step", "update_step", "update_repeat", "add_step", "move_node", "set_meta"])
    assert.ok(out.changes[0]!.nodeId && /^[0-9a-f-]{36}$/.test(out.changes[0]!.nodeId!))
    assert.ok(out.lines.length > 0)
    assert.ok(Date.parse(out.updatedAt) > Date.parse(d0.updatedAt))

    const d1 = await mcp.ok<Detail>("get_routine", { routineId: r.routineId, format: "detail" })
    assert.equal(d1.updatedAt, out.updatedAt)
    assert.equal(d1.endurance!.environment, "pool_50")
    const steps = d1.endurance!.steps
    assert.equal(steps[0]!.type, "repeat")
    assert.equal(steps[1]!.id, warm.id) // el paso movido conserva su id
    assert.equal(steps[0]!.id, rep.id)
    assert.equal((steps[0] as Step & { times: number }).times, 8)
    assert.equal(steps[0]!.steps![1]!.id, inner.id)
    assert.equal(steps[0]!.steps![0]!.measure!.meters, 50)
    assert.equal(steps.at(-1)!.label, "vuelta a la calma")

    // remove_node de un bloque quita sus pasos
    const rm = await mcp.ok<{ changes: { summary: string }[] }>("edit_endurance_routine", { routineId: r.routineId, ops: [{ op: "remove_node", nodeId: rep.id }] })
    assert.match(rm.changes[0]!.summary, /Quitó bloque/)
    const d2 = await mcp.ok<Detail>("get_routine", { routineId: r.routineId, format: "detail" })
    assert.deepEqual(ids(d2.endurance!.steps), [warm.id, steps.at(-1)!.id])
  })

  it("edit_endurance_routine es atómica y los errores traen el índice de la operación", async () => {
    const r = await mcp.ok<Created>("create_routine", { name: "Atómica", discipline: "run", endurance: runContent() })
    const before = await mcp.ok<Detail>("get_routine", { routineId: r.routineId, format: "detail" })
    const first = before.endurance!.steps[0]!
    const e = await mcp.fail("edit_endurance_routine", {
      routineId: r.routineId,
      ops: [{ op: "update_step", nodeId: first.id, patch: { label: "cambiado" } }, { op: "remove_node", nodeId: crypto.randomUUID() }],
    })
    assert.equal(e.code, "BAD_REQUEST")
    assert.match(e.message, /ops\.1 \(remove_node\).*no existe/)
    assert.equal(e.details?.opIndex, 1)
    // regla de la disciplina: ritmo de natación en carrera
    const bad = await mcp.fail("edit_endurance_routine", { routineId: r.routineId, ops: [{ op: "update_step", nodeId: first.id, patch: { target: { paceSecondsPer100m: 100 } } }] })
    assert.match(bad.message, /ops\.0 \(update_step\).*paceSecondsPer100m/)
    // entrada mal formada: ZodError con la ruta ops.N
    const shape = await mcp.fail("edit_endurance_routine", { routineId: r.routineId, ops: [{ op: "update_step", nodeId: first.id, patch: {} }] })
    assert.equal(shape.code, "INVALID_INPUT")
    assert.match(shape.message, /ops\.0\.patch/)
    const unknownOp = await mcp.fail("edit_endurance_routine", { routineId: r.routineId, ops: [{ op: "explode" }] })
    assert.equal(unknownOp.code, "INVALID_INPUT")
    const after = await mcp.ok<Detail>("get_routine", { routineId: r.routineId, format: "detail" })
    assert.equal(after.updatedAt, before.updatedAt)
    assert.deepEqual(after.endurance, before.endurance)
  })

  it("edit_endurance_routine: CONFLICT con expectedUpdatedAt viejo; rutina de fuerza rechazada", async () => {
    const r = await mcp.ok<Created>("create_routine", { name: "Conflicto", discipline: "bike", endurance: bikeContent() })
    const d = await mcp.ok<Detail>("get_routine", { routineId: r.routineId, format: "detail" })
    const op = { op: "set_meta", notes: "uno" }
    await mcp.ok("edit_endurance_routine", { routineId: r.routineId, expectedUpdatedAt: d.updatedAt, ops: [op] })
    const conflict = await mcp.fail("edit_endurance_routine", { routineId: r.routineId, expectedUpdatedAt: d.updatedAt, ops: [{ op: "set_meta", notes: "dos" }] })
    assert.equal(conflict.code, "CONFLICT")
    assert.ok(conflict.details?.updatedAt)

    const exerciseId = (await catalogExerciseIds(1))[0]!
    const strength = await mcp.ok<Created>("create_routine", { name: "Fuerza para edit_endurance", content: { items: [{ type: "exercise", exerciseId, sets: { count: 3, setType: "reps", targetReps: 5 } }] } })
    const e = await mcp.fail("edit_endurance_routine", { routineId: strength.routineId, ops: [op] })
    assert.equal(e.code, "BAD_REQUEST")
    assert.match(e.message, /edit_routine/)
  })

  it("edit_endurance_routine no aparece sin deportes de resistencia y fuerza no cambia", async () => {
    await withoutEndurance(async (noEnd) => {
      const { tools } = await noEnd.client.listTools()
      assert.ok(!tools.some((t) => t.name === "edit_endurance_routine"))
    })
    assert.ok((await mcp.client.listTools()).tools.some((t) => t.name === "edit_endurance_routine"))
  })

  it("duplicate_routine de una rutina v2 conserva disciplina y contenido con ids nuevos", async () => {
    const copy = await mcp.ok<{ routineId: string }>("duplicate_routine", { routineId: created.swim!.routineId, name: "Natación copia" })
    const [a, b] = await Promise.all([
      mcp.ok<Detail & { discipline?: string }>("get_routine", { routineId: created.swim!.routineId, format: "detail" }),
      mcp.ok<Detail & { discipline?: string }>("get_routine", { routineId: copy.routineId, format: "detail" }),
    ])
    assert.equal(b.discipline, "swim")
    assert.equal(b.endurance!.steps.length, a.endurance!.steps.length)
    assert.equal(b.endurance!.environment, a.endurance!.environment)
    const idsA = new Set(ids(a.endurance!.steps))
    assert.ok(ids(b.endurance!.steps).every((i) => !idsA.has(i)))
  })

  // ─── P4b: planes con rutinas inline de resistencia ──────────────────────────────

  it("create_plan con rutinas inline de natación, ciclismo y carrera + schedule_plan dryRun", async () => {
    const plan = await mcp.ok<{ planId: string; updatedAt: string; createdRoutines: { key: string; routineId: string }[]; workoutCount: number }>("create_plan", {
      name: "Mesociclo triatlón", weeks: 2,
      routines: [
        { key: "nat", name: "Plan: natación", discipline: "swim", endurance: swimContent() },
        { key: "bici", name: "Plan: bici", discipline: "bike", endurance: bikeContent() },
        { key: "run", name: "Plan: carrera", discipline: "run", endurance: runContent() },
      ],
      workouts: [
        { week: 1, weekday: 1, routineKey: "nat" },
        { week: 1, weekday: 3, routineKey: "bici" },
        { week: 2, weekday: 5, routineKey: "run" },
      ],
    })
    assert.equal(plan.workoutCount, 3)
    const byKey = Object.fromEntries(plan.createdRoutines.map((c) => [c.key, c.routineId]))
    for (const [key, discipline] of [["nat", "swim"], ["bici", "bike"], ["run", "run"]] as const) {
      const d = await mcp.ok<Detail & { discipline?: string }>("get_routine", { routineId: byKey[key]!, format: "detail" })
      assert.equal(d.discipline, discipline)
      assert.ok(d.endurance!.steps.length > 0)
    }
    // Un lunes futuro: la semana 1 empieza ese día y ningún hueco queda antes de startDate
    const soon = new Date(Date.now() + 14 * 86_400_000)
    const startDate = new Date(soon.getTime() + ((8 - (soon.getUTCDay() || 7)) % 7) * 86_400_000).toISOString().slice(0, 10)
    const dry = await mcp.ok<{ dryRun: boolean; sessions: unknown[]; skipped: unknown[] }>("schedule_plan", { planId: plan.planId, athleteIds: [athleteId], startDate, dryRun: true })
    assert.equal(dry.dryRun, true)
    assert.equal(dry.sessions.length, 3)
    assert.equal(dry.skipped.length, 0)

    // update_plan: rutina inline de resistencia nueva + hueco
    const upd = await mcp.ok<{ createdRoutines: { key: string; routineId: string }[] }>("update_plan", {
      planId: plan.planId, expectedUpdatedAt: plan.updatedAt,
      routines: [{ key: "nat2", name: "Plan: natación 2", discipline: "swim", endurance: swimContent() }],
      addWorkouts: [{ week: 2, weekday: 2, routineKey: "nat2" }],
    })
    assert.equal(upd.createdRoutines.length, 1)
    const d2 = await mcp.ok<{ discipline?: string }>("get_routine", { routineId: upd.createdRoutines[0]!.routineId, format: "detail" })
    assert.equal(d2.discipline, "swim")
  })

  it("rutinas inline: XOR de content y endurance, disciplina y errores con la ruta", async () => {
    const base = { name: "Inválido", weeks: 1, workouts: [{ week: 1, weekday: 1, routineKey: "x" }] }
    const exerciseId = (await catalogExerciseIds(1))[0]!
    const strength = { items: [{ type: "exercise", exerciseId, sets: { count: 3, setType: "reps", targetReps: 5 } }] }
    for (const routine of [
      { key: "x", name: "N", discipline: "swim", content: strength },
      { key: "x", name: "N", discipline: "swim" },
      { key: "x", name: "N", endurance: swimContent() },
      { key: "x", name: "N", discipline: "strength", endurance: swimContent() },
      { key: "x", name: "N" },
      { key: "x", name: "N", discipline: "run", endurance: { environment: "pool_25", steps: [] } },
    ]) {
      const e = await mcp.fail("create_plan", { ...base, routines: [routine] })
      assert.ok(["INVALID_INPUT", "BAD_REQUEST"].includes(e.code), `${JSON.stringify(routine).slice(0, 60)}: ${e.code}`)
    }
    const deep = await mcp.fail("create_plan", { ...base, routines: [{ key: "x", name: "N", discipline: "run", endurance: { steps: [{ type: "step", phase: "main" }] } }] })
    assert.equal(deep.code, "INVALID_INPUT")
    assert.match(deep.message, /routines\.0\.endurance\.steps\.0\.measure/)
    // Fuerza inline sigue igual
    const ok = await mcp.ok<{ createdRoutines: unknown[] }>("create_plan", { ...base, routines: [{ key: "x", name: "Fuerza inline", content: strength }] })
    assert.equal(ok.createdRoutines.length, 1)
  })

  it("sin deportes de resistencia: create_plan/update_plan no publican discipline/endurance y plans.create con inline v2 es FORBIDDEN", async () => {
    await withoutEndurance(async (noEnd) => {
      const { tools } = await noEnd.client.listTools()
      const inlineProps = (name: string) => {
        const routines = (tools.find((t) => t.name === name)!.inputSchema.properties as Record<string, { items: { properties: object } }>).routines!
        return Object.keys(routines.items.properties)
      }
      assert.deepEqual(inlineProps("create_plan").sort(), ["content", "key", "name"])
      assert.deepEqual(inlineProps("update_plan").sort(), ["content", "key", "name"])

      const body = { name: "Sin resistencia", weeks: 1, routines: [{ key: "x", name: "N", discipline: "swim", endurance: swimContent() }], workouts: [{ week: 1, weekday: 1, routineKey: "x" }] }
      const e = await noEnd.fail("create_plan", body)
      assert.equal(e.code, "INVALID_INPUT")

      // tRPC directo: también se exige en el router
      const caller = await callerFor(noFlagUser)
      const [team] = await caller.teams.list()
      await assert.rejects(
        () => caller.plans.create({ teamId: team!.team.id, ...body } as never),
        (err: unknown) => (err as { code?: string }).code === "FORBIDDEN",
      )
      // y con fuerza inline el mismo usuario sí puede
      const exerciseId = (await catalogExerciseIds(1))[0]!
      const okPlan = await noEnd.ok<{ createdRoutines: unknown[] }>("create_plan", {
        name: "Fuerza sin resistencia", weeks: 1,
        routines: [{ key: "x", name: "F", content: { items: [{ type: "exercise", exerciseId, sets: { count: 3, setType: "reps", targetReps: 5 } }] } }],
        workouts: [{ week: 1, weekday: 1, routineKey: "x" }],
      })
      assert.equal(okPlan.createdRoutines.length, 1)
    })
    // Con todos los deportes los parámetros sí se publican
    const flagged = ((await mcp.client.listTools()).tools.find((t) => t.name === "create_plan")!.inputSchema.properties as Record<string, { items: { properties: object } }>).routines!
    assert.ok(["discipline", "endurance"].every((k) => k in flagged.items.properties))
  })

  // ─── P4b (revisión): permisos, programación real y planes mixtos ──────────────────

  it("edit_endurance_routine: coach de otro equipo y atleta reciben FORBIDDEN", async () => {
    const r = await mcp.ok<Created>("create_routine", { name: "Permisos", discipline: "run", endurance: runContent() })
    const op = { op: "set_meta", notes: "x" }
    for (const u of [fx.users.coachB, fx.users.athleteA]) {
      const other = await mcpClientFor(u)
      try {
        const e = await other.fail("edit_endurance_routine", { routineId: r.routineId, ops: [op] })
        assert.ok(["FORBIDDEN", "NOT_FOUND"].includes(e.code), e.code)
        assert.equal(e.code, "FORBIDDEN")
      } finally {
        await other.close()
      }
    }
  })

  const mondayAhead = () => {
    const soon = new Date(Date.now() + 14 * 86_400_000)
    return new Date(soon.getTime() + ((8 - (soon.getUTCDay() || 7)) % 7) * 86_400_000).toISOString().slice(0, 10)
  }

  it("schedule_plan sin dryRun con inline v2: las sesiones quedan con discipline y snapshot v: 2", async () => {
    const plan = await mcp.ok<{ planId: string }>("create_plan", {
      name: "Programar resistencia", weeks: 1,
      routines: [{ key: "n", name: "Prog: natación", discipline: "swim", endurance: swimContent() }, { key: "c", name: "Prog: carrera", discipline: "run", endurance: runContent() }],
      workouts: [{ week: 1, weekday: 1, routineKey: "n" }, { week: 1, weekday: 2, routineKey: "c" }],
    })
    const res = await mcp.ok<{ assignmentId: string; sessions: { sessionId: string }[] }>("schedule_plan", { planId: plan.planId, athleteIds: [athleteId], startDate: mondayAhead() })
    assert.equal(res.sessions.length, 2)
    const [{ db }, { trainingSession }, { inArray }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    const rows = await db.select().from(trainingSession).where(inArray(trainingSession.id, res.sessions.map((x) => x.sessionId)))
    assert.deepEqual(rows.map((r) => r.discipline).sort(), ["run", "swim"])
    assert.ok(rows.every((r) => (r.content as unknown as { v: number }).v === 2))
  })

  it("plan mixto: rutina de fuerza y de resistencia inline en la misma llamada", async () => {
    const exerciseId = (await catalogExerciseIds(1))[0]!
    const plan = await mcp.ok<{ createdRoutines: { key: string; routineId: string }[]; workoutCount: number }>("create_plan", {
      name: "Mixto", weeks: 1,
      routines: [
        { key: "f", name: "Mixto: fuerza", content: { items: [{ type: "exercise", exerciseId, sets: { count: 3, setType: "reps", targetReps: 5 } }] } },
        { key: "b", name: "Mixto: bici", discipline: "bike", endurance: bikeContent() },
      ],
      workouts: [{ week: 1, weekday: 1, routineKey: "f" }, { week: 1, weekday: 3, routineKey: "b" }],
    })
    assert.equal(plan.workoutCount, 2)
    const byKey = Object.fromEntries(plan.createdRoutines.map((c) => [c.key, c.routineId]))
    const f = await mcp.ok<Detail & { discipline?: string }>("get_routine", { routineId: byKey.f!, format: "detail" })
    const b = await mcp.ok<Detail & { discipline?: string }>("get_routine", { routineId: byKey.b!, format: "detail" })
    assert.equal(f.discipline, undefined)
    assert.ok(f.content && !f.endurance)
    assert.equal(b.discipline, "bike")
    assert.ok(b.endurance)
  })

  it("update_plan con replaceWorkouts e inline v2", async () => {
    const plan = await mcp.ok<{ planId: string; updatedAt: string }>("create_plan", {
      name: "Reemplazo", weeks: 2,
      routines: [{ key: "a", name: "Rep: carrera", discipline: "run", endurance: runContent() }],
      workouts: [{ week: 1, weekday: 1, routineKey: "a" }],
    })
    const upd = await mcp.ok<{ createdRoutines: { key: string; routineId: string }[]; workoutCount: number }>("update_plan", {
      planId: plan.planId, expectedUpdatedAt: plan.updatedAt,
      routines: [{ key: "n", name: "Rep: natación", discipline: "swim", endurance: swimContent() }],
      replaceWorkouts: [{ week: 2, weekday: 4, routineKey: "n" }],
    })
    assert.equal(upd.workoutCount, 1)
    const d = await mcp.ok<Detail & { discipline?: string }>("get_routine", { routineId: upd.createdRoutines[0]!.routineId, format: "detail" })
    assert.equal(d.discipline, "swim")
    const got = await mcp.ok<{ schedule: { week: number; days: { weekday: number }[] }[] }>("get_plan", { planId: plan.planId })
    assert.deepEqual(got.schedule.flatMap((w) => w.days.map((x) => [w.week, x.weekday])), [[2, 4]])
  })

  it("tools/list sigue por debajo del límite de peso con el flag endurance", async () => {
    const size = JSON.stringify((await mcp.client.listTools()).tools).length
    assert.ok(size < 84_000, `con flag pesa ${size}`)
  })
})
