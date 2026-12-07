// Servidor MCP completo en memoria (InMemoryTransport) con un caller tRPC falso: registro por scope y
// flag, formato de errores y herramientas de edición sin base de datos.

import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { describe, it } from "node:test"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import type { RoutineContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import type { FastifyBaseLogger } from "fastify"
import { FEATURES, type FeatureKey } from "../../src/lib/features"
import { createRateLimiter } from "../../src/lib/rate-limit"
import { ENDURANCE_EDIT_OP_NAMES } from "../../src/services/endurance-edits"
import { ErrorDetails, ROUTINE_CONFLICT_HINT } from "../../src/mcp/errors"
import { enduranceGuide, periodizationGuide } from "../../src/mcp/endurance-guides"
import { createMcpServer, MCP_ENDURANCE_INSTRUCTIONS, MCP_INSTRUCTIONS, MCP_SEASONS_INSTRUCTIONS, mcpInstructions } from "../../src/mcp/server"
import type { AppCaller, McpScope, McpToolContext } from "../../src/mcp/types"

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const TEAM = id(1)
const ROUTINE = id(9)
const PLAN = id(20)
const SQUAT = id(101)
const ITEM = id(11)
const ITEM2 = id(12)
const UPDATED = new Date("2026-10-01T10:00:00.000Z")

const silentLog = (() => {
  const noop = () => {}
  const log = { info: noop, warn: noop, error: noop, debug: noop, child: () => log }
  return log as unknown as FastifyBaseLogger
})()

const routineContent = (): RoutineContent => ({
  v: 1,
  items: [
    { type: "exercise", id: ITEM, exerciseId: SQUAT, order: 0, restSeconds: 90, sets: [{ setNumber: 1, setType: "reps", targetReps: 5, loadType: "rpe", loadValue: 7 }] },
    { type: "exercise", id: ITEM2, exerciseId: SQUAT, order: 1, sets: [{ setNumber: 1, setType: "reps", targetReps: 10 }] },
  ],
})

type Call = { path: string; input: unknown }

/** Caller falso: registra las llamadas y responde con una rutina fija en memoria. */
function fakeCaller(calls: Call[], overrides: Record<string, (input: never) => unknown> = {}): AppCaller {
  const routine = { id: ROUTINE, teamId: TEAM, name: "Fuerza", category: "training", createdBy: "u1", createdAt: UPDATED, updatedAt: UPDATED, archivedAt: null, content: routineContent(), exerciseNames: { [SQUAT]: "Sentadilla" }, exerciseInfo: {} }
  const impl: Record<string, (input: never) => unknown> = {
    "teams.list": () => [{ team: { id: TEAM, name: "Equipo" }, role: "coach", selfAthlete: false }],
    "routines.get": () => structuredClone(routine),
    "routines.updateContent": (input: { content: RoutineContent }) => ({ ...routine, content: input.content, updatedAt: new Date("2026-10-02T00:00:00.000Z") }),
    "routines.create": (input: { name: string; content?: RoutineContent }) => ({ ...routine, name: input.name, content: input.content ?? { v: 1, items: [] } }),
    ...overrides,
  }
  const proxy = (path: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_t, key: string) => proxy([...path, key]),
      apply: async (_t, _this, args: unknown[]) => {
        const p = path.join(".")
        calls.push({ path: p, input: args[0] })
        const fn = impl[p]
        if (!fn) throw new Error(`caller falso sin ${p}`)
        return fn(args[0] as never)
      },
    })
  return proxy([]) as AppCaller
}

function makeCtx(opts: { scopes?: McpScope[]; features?: FeatureKey[]; calls?: Call[]; overrides?: Record<string, (input: never) => unknown> } = {}): McpToolContext {
  const big = () => createRateLimiter({ max: 1000, windowMs: 60_000 })
  return {
    principal: {
      kind: "pat",
      user: { id: "u1", email: "c@x.com", name: "Coach", emailVerified: true, image: null, createdAt: new Date(0), updatedAt: new Date(0) },
      scopes: new Set(opts.scopes ?? ["atleta:read", "atleta:write"]),
      tokenId: "tok-1",
    },
    caller: fakeCaller(opts.calls ?? [], opts.overrides),
    features: new Set(opts.features ?? ["mcp"]),
    log: silentLog,
    now: () => new Date("2026-10-05T12:00:00Z"),
    limiters: { write: big(), exerciseCreate: big(), schedule: big() },
    requestId: "req-1",
  }
}

async function connect(ctx: McpToolContext) {
  const server = createMcpServer(ctx)
  const [clientT, serverT] = InMemoryTransport.createLinkedPair()
  await server.connect(serverT)
  const client = new Client({ name: "test", version: "0.0.0" })
  await client.connect(clientT)
  return client
}

type ToolResult = Awaited<ReturnType<Client["callTool"]>>
const errorOf = (r: ToolResult) => (r.structuredContent as { error: { code: string; message: string; details?: Record<string, unknown> } }).error
const data = <T = Record<string, unknown>>(r: ToolResult) => r.structuredContent as T

const READ_TOOLS = ["whoami", "list_athletes", "search_exercises", "get_exercises", "find_alternatives", "list_routines", "get_routine", "list_assignments", "search", "fetch"]
const WRITE_TOOLS = [
  "create_exercise", "create_routine", "update_routine", "edit_routine", "duplicate_routine", "archive_routine",
  "replace_exercise", "add_exercise", "remove_item", "move_item", "update_sets", "update_item_fields", "update_block", "adjust_difficulty", "adjust_rest",
  "assign_routine", "assign_sequence", "cancel_assignment",
]
// Solo con el flag training_plans
// Solo con el flag endurance
const ENDURANCE_WRITE_TOOLS = ["edit_endurance_routine", "set_athlete_zones"]
const ENDURANCE_READ_TOOLS = ["get_athlete_zones", "get_athlete_history"]
// estimate_plan: lectura, exige endurance y training_plans
const ENDURANCE_PLAN_READ_TOOLS = ["estimate_plan"]
// Solo con el flag seasons (T5.1)
const SEASON_READ_TOOLS = ["list_seasons"]
const SEASON_WRITE_TOOLS = ["create_season", "create_event", "schedule_test", "record_test_result"]
const PLAN_READ_TOOLS = ["list_plans", "get_plan"]
const PLAN_WRITE_TOOLS = ["create_plan", "update_plan", "duplicate_plan", "schedule_plan", "cancel_plan_assignment"]

const ENDURANCE_PROMPTS_ALL = ["ajustar_entrenamiento", "ajustar_siguiente_bloque", "crear_entrenamiento", "planificar_mesociclo", "planificar_mesociclo_resistencia", "revisar_adherencia", "revisar_semana"]
const SEASON_PROMPT = "periodizar_hacia_atras_desde_a"

const planView = () => ({
  planId: PLAN, teamId: TEAM, name: "Mesociclo de fuerza", description: null, goal: "Fuerza máxima", weeks: 2, status: "draft",
  createdAt: UPDATED.toISOString(), updatedAt: UPDATED.toISOString(),
  schedule: [
    { week: 1, name: "Acumulación", focus: null, notes: null, days: [{ weekday: 1, workouts: [{ workoutId: id(21), position: 0, routineId: ROUTINE, routineName: "Fuerza", notes: null }] }] },
    { week: 2, name: null, focus: null, notes: null, days: [] },
  ],
  assignments: [],
})

describe("createMcpServer", () => {
  it("publica instructions en español", async () => {
    const client = await connect(makeCtx())
    assert.equal(client.getInstructions(), MCP_INSTRUCTIONS)
    assert.match(MCP_INSTRUCTIONS, /Confirma con el usuario antes de guardar, asignar/)
  })

  it("sin el flag endurance las instrucciones son byte-idénticas a las de antes de P4d", async () => {
    // sha256 del texto que publicaba el servidor en ece2462 (1977 caracteres)
    const digest = (t: string) => createHash("sha256").update(t).digest("hex")
    const before = "da2de9f40976e75490d0d9a4428addb02954dd6ffbe895608d4de5afb76b7005"
    assert.equal(digest(MCP_INSTRUCTIONS), before)
    for (const features of [["mcp"], ["mcp", "training_plans"], ["mcp", "evaluation", "scheduled_sessions", "training_plans"]] as FeatureKey[][]) {
      const client = await connect(makeCtx({ features }))
      assert.equal(digest(client.getInstructions()!), before, features.join(","))
      assert.equal(mcpInstructions(new Set(features)), MCP_INSTRUCTIONS)
    }
  })

  it("con endurance las instrucciones añaden el párrafo de resistencia (herramientas, guías, confirmar, sin inventar ritmos)", async () => {
    const client = await connect(makeCtx({ features: ["mcp", "endurance"] }))
    const text = client.getInstructions()!
    assert.equal(text, `${MCP_INSTRUCTIONS}\n\n${MCP_ENDURANCE_INSTRUCTIONS}`)
    assert.ok(text.startsWith(MCP_INSTRUCTIONS))
    for (const needle of ["edit_endurance_routine", "atleta://guia/resistencia", "atleta://guia/periodizacion-resistencia", "get_athlete_zones", "estimate_plan", "No inventes ritmos", "Confirma antes de guardar"]) {
      assert.ok(text.includes(needle), needle)
    }
    assert.ok(MCP_ENDURANCE_INSTRUCTIONS.length < 1_200)
  })

  it("con todos los scopes registra todas las herramientas, con nombres únicos", async () => {
    const { tools } = await (await connect(makeCtx())).listTools()
    const names = tools.map((t) => t.name)
    assert.equal(new Set(names).size, names.length)
    assert.deepEqual([...names].sort(), [...READ_TOOLS, ...WRITE_TOOLS].sort())
    for (const t of tools) {
      assert.equal(t.annotations?.readOnlyHint, READ_TOOLS.includes(t.name), `${t.name}: readOnlyHint`)
      assert.equal(t.annotations?.openWorldHint, false)
      assert.ok(t.description && t.description.length > 20, `${t.name}: descripción`)
    }
    assert.equal(tools.find((t) => t.name === "archive_routine")!.annotations?.destructiveHint, true)
    assert.equal(tools.find((t) => t.name === "cancel_assignment")!.annotations?.destructiveHint, true)
  })

  it("un principal de solo lectura no ve herramientas W y llamarlas da INSUFFICIENT_SCOPE", async () => {
    const calls: Call[] = []
    const client = await connect(makeCtx({ scopes: ["atleta:read"], calls }))
    const names = (await client.listTools()).tools.map((t) => t.name).sort()
    assert.deepEqual(names, [...READ_TOOLS].sort())
    for (const name of ["create_routine", "update_sets", "assign_routine"]) {
      const r = await client.callTool({ name, arguments: {} })
      assert.equal(r.isError, true)
      assert.equal(errorOf(r).code, "INSUFFICIENT_SCOPE")
    }
    assert.equal(calls.length, 0)
    // Una herramienta que no existe sigue siendo "not found" del SDK
    const unknown = await client.callTool({ name: "no_existe", arguments: {} })
    assert.equal(unknown.isError, true)
    assert.match((unknown.content as { text: string }[])[0]!.text, /not found/)
    // Sin escritura tampoco se ofrecen los prompts que escriben
    const prompts = (await client.listPrompts()).prompts.map((p) => p.name)
    assert.deepEqual(prompts, ["revisar_adherencia"])
  })

  it("sin el flag evaluation la categoría solo admite training", async () => {
    const calls: Call[] = []
    const client = await connect(makeCtx({ calls }))
    const create = (await client.listTools()).tools.find((t) => t.name === "create_routine")!
    const category = (create.inputSchema.properties as Record<string, { enum?: string[] }>).category!
    assert.deepEqual(category.enum, ["training"])
    const r = await client.callTool({ name: "create_routine", arguments: { name: "Eval", category: "evaluation" } })
    assert.equal(errorOf(r).code, "INVALID_INPUT")
    assert.equal(calls.some((c) => c.path === "routines.create"), false)

    const withEval = await connect(makeCtx({ features: ["mcp", "evaluation"] }))
    const create2 = (await withEval.listTools()).tools.find((t) => t.name === "create_routine")!
    assert.deepEqual((create2.inputSchema.properties as Record<string, { enum?: string[] }>).category!.enum, ["training", "evaluation"])
  })

  describe("resistencia (flag endurance)", () => {
    const ATHLETE = "athlete-1"
    const swimEndurance = () => ({
      environment: "pool_25",
      steps: [
        { type: "step", phase: "warmup", measure: { kind: "distance", meters: 400 }, target: { zone: 1 } },
        { type: "repeat", times: 4, steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 20 } }] },
      ],
    })
    const stored = (input: { name?: string; discipline?: "swim" | "bike" | "run"; content?: unknown }) => ({
      id: ROUTINE, teamId: TEAM, name: input.name ?? "Natación", category: "training", kind: "main", createdBy: "u1", createdAt: UPDATED, updatedAt: UPDATED, archivedAt: null,
      discipline: input.discipline ?? "swim", content: { v: 1, items: [] }, endurance: input.content, exerciseNames: {}, exerciseInfo: {},
    })

    it("discipline y endurance solo se publican con el flag; sin él son campos desconocidos (INVALID_INPUT)", async () => {
      const without = await connect(makeCtx())
      const props = (tools: { name: string; inputSchema: { properties?: unknown } }[], name: string) =>
        Object.keys(tools.find((t) => t.name === name)!.inputSchema.properties as Record<string, unknown>)
      const tools0 = (await without.listTools()).tools
      for (const n of ["create_routine", "update_routine", "list_routines", "get_routine"]) {
        assert.ok(!props(tools0, n).some((k) => ["discipline", "endurance", "athleteId"].includes(k)), `${n} sin flag`)
      }
      // Las descripciones tampoco mencionan resistencia sin el flag
      for (const n of ["create_routine", "update_routine", "list_routines", "get_routine"]) {
        const d = tools0.find((t) => t.name === n)!.description!
        assert.doesNotMatch(d, /athleteId|discipline|endurance|resistencia/i, `${n} sin flag`)
      }
      const calls: Call[] = []
      const noFlag = await connect(makeCtx({ calls }))
      const r = await noFlag.callTool({ name: "create_routine", arguments: { name: "X", discipline: "swim", endurance: swimEndurance() } })
      assert.equal(errorOf(r).code, "INVALID_INPUT")
      assert.equal(calls.length, 0)

      const tools1 = (await (await connect(makeCtx({ features: ["mcp", "endurance"] }))).listTools()).tools
      for (const n of ["update_routine", "list_routines", "get_routine"]) assert.match(tools1.find((t) => t.name === n)!.description!, /endurance|discipline|resistencia/i, `${n} con flag`)
      assert.deepEqual(props(tools1, "create_routine").filter((k) => ["discipline", "endurance"].includes(k)).sort(), ["discipline", "endurance"])
      assert.deepEqual(props(tools1, "update_routine").filter((k) => ["discipline", "endurance"].includes(k)), ["endurance"])
      assert.ok(props(tools1, "list_routines").includes("discipline"))
      assert.ok(props(tools1, "get_routine").includes("athleteId"))
      const disc = (tools1.find((t) => t.name === "create_routine")!.inputSchema.properties as Record<string, { enum?: string[] }>).discipline!
      assert.deepEqual(disc.enum, ["strength", "swim", "bike", "run"])
    })

    it("edit_endurance_routine solo existe con el flag y las ops con op desconocida son INVALID_INPUT sin llamar a la API", async () => {
      assert.ok(!(await (await connect(makeCtx())).listTools()).tools.some((t) => t.name === "edit_endurance_routine"))
      const calls: Call[] = []
      const client = await connect(makeCtx({ features: ["mcp", "endurance"], calls }))
      const tool = (await client.listTools()).tools.find((t) => t.name === "edit_endurance_routine")!
      assert.equal(tool.annotations?.readOnlyHint, false)
      assert.deepEqual(Object.keys(tool.inputSchema.properties as object).sort(), ["expectedUpdatedAt", "ops", "routineId"])
      const r = await client.callTool({ name: "edit_endurance_routine", arguments: { routineId: ROUTINE, ops: [{ op: "explode" }] } })
      assert.equal(errorOf(r).code, "INVALID_INPUT")
      const empty = await client.callTool({ name: "edit_endurance_routine", arguments: { routineId: ROUTINE, ops: [] } })
      assert.equal(errorOf(empty).code, "INVALID_INPUT")
      assert.equal(calls.length, 0)
    })

    it("create_routine: discipline y endurance se exigen entre sí, son excluyentes con content y se normalizan", async () => {
      const calls: Call[] = []
      const client = await connect(makeCtx({
        features: ["mcp", "endurance"], calls,
        overrides: { "routines.create": ((input: { name: string; discipline?: "swim"; content?: unknown }) => stored(input)) as never },
      }))
      const create = (args: Record<string, unknown>) => client.callTool({ name: "create_routine", arguments: { name: "Natación", ...args } })
      for (const bad of [
        { discipline: "swim" },
        { discipline: "swim", endurance: swimEndurance(), content: { items: [] } },
        { endurance: swimEndurance() },
        { discipline: "strength", endurance: swimEndurance() },
        { discipline: "swim", endurance: { steps: [{ type: "step", phase: "main" }] } },
        { discipline: "run", endurance: { environment: "pool_25", steps: [] } },
        { discipline: "run", endurance: { steps: [{ type: "step", phase: "main" }] } },
      ]) {
        const r = await create(bad)
        assert.equal(errorOf(r).code, "INVALID_INPUT", JSON.stringify(bad))
      }
      assert.equal(calls.some((c) => c.path === "routines.create"), false)
      // El error trae la ruta completa y el campo real
      const missing = errorOf(await create({ discipline: "run", endurance: { steps: [{ type: "step", phase: "main" }] } }))
      assert.match(missing.message, /endurance\.steps\.0\.measure: es obligatorio/)
      assert.doesNotMatch(missing.message, /debe ser/)

      const ok = await create({ discipline: "swim", endurance: swimEndurance() })
      assert.equal(ok.isError, undefined)
      const sent = calls.find((c) => c.path === "routines.create")!.input as { discipline: string; content: { v: number; discipline: string; steps: { id: string }[] } }
      assert.equal(sent.discipline, "swim")
      assert.equal(sent.content.v, 2)
      assert.equal(sent.content.discipline, "swim")
      assert.match(sent.content.steps[0]!.id, /^[0-9a-f-]{36}$/)
      assert.equal(data<{ discipline: string; itemCount: number }>(ok).discipline, "swim")
      assert.equal(data<{ itemCount: number }>(ok).itemCount, 2)

      // Fuerza no cambia: sin discipline ni endurance llama como siempre (sin `discipline` en la entrada)
      calls.length = 0
      await create({ content: { items: [] } })
      assert.equal("discipline" in (calls.find((c) => c.path === "routines.create")!.input as object), false)
    })

    it("update_routine: endurance usa la disciplina guardada; content en una de resistencia y endurance en una de fuerza fallan", async () => {
      const calls: Call[] = []
      let discipline: "strength" | "swim" = "swim"
      const client = await connect(makeCtx({
        features: ["mcp", "endurance"], calls,
        overrides: {
          "routines.get": (() => (discipline === "swim" ? stored({ discipline: "swim", content: { v: 2, format: "endurance", discipline: "swim", steps: [] } }) : { ...stored({}), discipline: "strength", endurance: null })) as never,
          "routines.updateContent": ((input: { content: unknown }) => (discipline === "swim" ? stored({ discipline: "swim", content: input.content }) : { ...stored({}), discipline: "strength", endurance: null })) as never,
        },
      }))
      const update = (args: Record<string, unknown>) => client.callTool({ name: "update_routine", arguments: { routineId: ROUTINE, expectedUpdatedAt: UPDATED.toISOString(), ...args } })
      assert.equal(errorOf(await update({ endurance: swimEndurance(), content: { items: [] } })).code, "INVALID_INPUT")
      assert.equal(errorOf(await update({ content: { items: [] } })).code, "INVALID_INPUT")
      assert.equal(calls.some((c) => c.path === "routines.updateContent"), false)
      const ok = await update({ endurance: swimEndurance() })
      assert.equal(ok.isError, undefined, JSON.stringify(ok.content))
      const sent = calls.find((c) => c.path === "routines.updateContent")!.input as { content: { discipline: string; v: number } }
      assert.deepEqual([sent.content.v, sent.content.discipline], [2, "swim"])
      assert.equal(data<{ discipline: string }>(ok).discipline, "swim")

      discipline = "strength"
      assert.equal(errorOf(await update({ endurance: swimEndurance() })).code, "INVALID_INPUT")
      const strength = await update({ content: { items: [] } })
      assert.equal(strength.isError, undefined)
    })

    it("get_routine: outline con lines y estimate; athleteId usa sus zonas de hoy; detail devuelve endurance sin content", async () => {
      const calls: Call[] = []
      const content = { v: 2, format: "endurance", discipline: "run", steps: [{ type: "step", id: id(40), phase: "main", measure: { kind: "distance", meters: 1000 }, target: { zone: 3 } }] }
      const client = await connect(makeCtx({
        features: ["mcp", "endurance"], calls,
        overrides: {
          "routines.get": (() => stored({ discipline: "run", content })) as never,
          "zones.get": (() => ({ zones: [{ zone: 3, paceMin: 280, paceMax: 300 }], reference: null })) as never,
        },
      }))
      const plain = data<{ lines: string[]; estimate: { estimated: boolean; durationSeconds: number }; content?: unknown }>(await client.callTool({ name: "get_routine", arguments: { routineId: ROUTINE } }))
      assert.equal(plain.estimate.estimated, true)
      assert.ok(plain.lines.length > 0)
      assert.equal(plain.content, undefined)
      assert.equal(calls.some((c) => c.path === "zones.get"), false)

      const withAthlete = data<{ estimate: { estimated: boolean; durationSeconds: number } }>(await client.callTool({ name: "get_routine", arguments: { routineId: ROUTINE, athleteId: ATHLETE } }))
      const zonesCall = calls.find((c) => c.path === "zones.get")!.input
      assert.deepEqual(zonesCall, { teamId: TEAM, athleteId: ATHLETE, discipline: "run", date: "2026-10-05" })
      assert.equal(withAthlete.estimate.estimated, false)
      assert.equal(withAthlete.estimate.durationSeconds, 290)

      const detail = data<{ endurance: { steps: { id: string }[] }; content?: unknown; lines?: unknown }>(await client.callTool({ name: "get_routine", arguments: { routineId: ROUTINE, format: "detail" } }))
      assert.equal(detail.endurance.steps[0]!.id, id(40))
      assert.equal(detail.content, undefined)
    })

    it("atributos de plantilla (D58): list_routines filtra y muestra, create_routine/update_routine los pasan; sin el flag no existen", async () => {
      const calls: Call[] = []
      const row = stored({ discipline: "run", content: { v: 2, format: "endurance", discipline: "run", steps: [] } }) as Record<string, unknown>
      const client = await connect(makeCtx({
        features: ["mcp", "endurance"], calls,
        overrides: {
          "routines.list": (() => [{ ...row, sport: "triathlon", distance: "SPR", levelSwim: "N1", levelBike: null, levelRun: null, contentTags: ["Z2"] }]) as never,
          "routines.rename": (() => ({ ...row, endurance: null })) as never,
        },
      }))
      const listed = data<{ routines: { attributes?: { sport: string; levels: { swim: string | null }; content: string[] } }[] }>(
        await client.callTool({ name: "list_routines", arguments: { attributeFilters: { sports: ["triathlon"], levelsSwim: ["N1"] } } }),
      )
      assert.deepEqual(calls.find((c) => c.path === "routines.list")!.input, { teamId: TEAM, category: undefined, kind: undefined, includeArchived: undefined, discipline: undefined, sports: ["triathlon"], levelsSwim: ["N1"] })
      assert.deepEqual([listed.routines[0]!.attributes!.sport, listed.routines[0]!.attributes!.levels.swim, listed.routines[0]!.attributes!.content], ["triathlon", "N1", ["Z2"]])
      await client.callTool({ name: "update_routine", arguments: { routineId: ROUTINE, expectedUpdatedAt: UPDATED.toISOString(), attributes: { distance: null } } })
      assert.deepEqual((calls.find((c) => c.path === "routines.rename")!.input as { attributes: unknown }).attributes, { distance: null })

      // Sin el flag: ni el campo en los schemas ni el filtro (campo desconocido = INVALID_INPUT) ni attributes en la salida
      const plain = await connect(makeCtx({ features: ["mcp"], overrides: { "routines.list": (() => [{ ...row, discipline: "strength", content: { v: 1, items: [] }, sport: "triathlon", contentTags: [] }]) as never } }))
      const tools = (await plain.listTools()).tools
      for (const name of ["create_routine", "update_routine", "list_routines", "create_plan", "update_plan", "list_plans"]) {
        const props = Object.keys((tools.find((t) => t.name === name)?.inputSchema as { properties?: object } | undefined)?.properties ?? { x: 1 })
        assert.ok(!props.includes("attributes") && !props.includes("attributeFilters"), name)
      }
      assert.equal(errorOf(await plain.callTool({ name: "list_routines", arguments: { attributeFilters: { sports: ["run"] } } })).code, "INVALID_INPUT")
      assert.equal(data<{ routines: { attributes?: unknown }[] }>(await plain.callTool({ name: "list_routines", arguments: {} })).routines[0]!.attributes, undefined)
    })

    it("list_routines pasa el filtro discipline", async () => {
      const calls: Call[] = []
      const client = await connect(makeCtx({ features: ["mcp", "endurance"], calls, overrides: { "routines.list": (() => []) as never } }))
      await client.callTool({ name: "list_routines", arguments: { discipline: "run" } })
      assert.equal((calls.find((c) => c.path === "routines.list")!.input as { discipline: string }).discipline, "run")
    })
  })

  it("los errores vuelven con isError, código y mensaje en español", async () => {
    const client = await connect(makeCtx({
      overrides: {
        "routines.get": () => { throw new TRPCError({ code: "NOT_FOUND" }) },
        "routines.rename": () => { throw new TRPCError({ code: "CONFLICT", message: "La rutina cambió desde que la leíste.", cause: new ErrorDetails({ updatedAt: UPDATED.toISOString() }, { hint: ROUTINE_CONFLICT_HINT }) }) },
      },
    }))
    const nf = await client.callTool({ name: "get_routine", arguments: { routineId: ROUTINE } })
    assert.equal(nf.isError, true)
    assert.equal(errorOf(nf).code, "NOT_FOUND")
    assert.match((nf.content as { text: string }[])[0]!.text, /^NOT_FOUND: /)

    const conflict = await client.callTool({ name: "update_routine", arguments: { routineId: ROUTINE, expectedUpdatedAt: "2026-09-01T00:00:00Z", name: "Otro" } })
    assert.equal(errorOf(conflict).code, "CONFLICT")
    assert.match(errorOf(conflict).message, /get_routine/)
    assert.deepEqual(errorOf(conflict).details, { updatedAt: UPDATED.toISOString() })

    const empty = await client.callTool({ name: "update_routine", arguments: { routineId: ROUTINE, expectedUpdatedAt: UPDATED.toISOString() } })
    assert.equal(errorOf(empty).code, "INVALID_INPUT")

    const bad = await client.callTool({ name: "get_routine", arguments: { routineId: "no-uuid" } })
    assert.equal(errorOf(bad).code, "INVALID_INPUT")
  })

  it("create_routine normaliza el contenido amigable (atajo count) antes de llamar a routines.create", async () => {
    const calls: Call[] = []
    const client = await connect(makeCtx({ calls }))
    const r = await client.callTool({
      name: "create_routine",
      arguments: { name: "Nueva", content: { items: [{ type: "exercise", exerciseId: SQUAT, sets: { count: 3, setType: "reps", targetReps: 8 } }] } },
    })
    assert.equal(r.isError, undefined)
    const create = calls.find((c) => c.path === "routines.create")!.input as { teamId: string; category: string; content: RoutineContent }
    assert.equal(create.teamId, TEAM) // equipo implícito: el único donde es coach
    assert.equal(create.category, "training")
    const item = create.content.items[0]!
    assert.equal(item.type === "exercise" && item.sets.length, 3)
    assert.equal(data(r).itemCount, 1)

    const tooMany = await client.callTool({
      name: "create_routine",
      arguments: { name: "Grande", content: { items: Array.from({ length: 21 }, () => ({ type: "exercise", exerciseId: SQUAT, sets: { count: 1, setType: "reps" } })) } },
    })
    assert.equal(errorOf(tooMany).code, "INVALID_INPUT")
  })

  it("las herramientas de habilidad editan y guardan con la versión leída", async () => {
    const calls: Call[] = []
    const client = await connect(makeCtx({ calls }))
    const r = await client.callTool({ name: "update_sets", arguments: { routineId: ROUTINE, itemId: ITEM, sets: [{ setType: "reps", targetReps: 3, loadType: "percent_rm", loadValue: 85 }] } })
    assert.equal(r.isError, undefined, JSON.stringify(r.content))
    const save = calls.find((c) => c.path === "routines.updateContent")!.input as { id: string; content: RoutineContent; expectedUpdatedAt: string }
    assert.equal(save.expectedUpdatedAt, UPDATED.toISOString())
    const item = save.content.items.find((i) => i.id === ITEM)!
    assert.deepEqual(item.type === "exercise" && item.sets, [{ setNumber: 1, setType: "reps", targetReps: 3, loadType: "percent_rm", loadValue: 85 }])
    const out = data<{ updatedAt: string; saved: boolean; changes: { type: string; itemId: string }[] }>(r)
    assert.equal(out.saved, true)
    assert.equal(out.updatedAt, "2026-10-02T00:00:00.000Z")
    assert.deepEqual(out.changes.map((c) => [c.type, c.itemId]), [["update_sets", ITEM]])
  })

  it("expectedUpdatedAt viejo en una habilidad: CONFLICT antes de editar", async () => {
    const calls: Call[] = []
    const client = await connect(makeCtx({ calls }))
    const r = await client.callTool({ name: "remove_item", arguments: { routineId: ROUTINE, itemId: ITEM2, expectedUpdatedAt: "2026-09-01T00:00:00.000Z" } })
    assert.equal(errorOf(r).code, "CONFLICT")
    assert.deepEqual(errorOf(r).details, { updatedAt: UPDATED.toISOString() })
    assert.equal(calls.some((c) => c.path === "routines.updateContent"), false)
  })

  it("adjust_rest: el refine da INVALID_INPUT y con segundos guarda", async () => {
    const calls: Call[] = []
    const client = await connect(makeCtx({ calls }))
    const bad = await client.callTool({ name: "adjust_rest", arguments: { routineId: ROUTINE } })
    assert.equal(errorOf(bad).code, "INVALID_INPUT")
    assert.equal(calls.length, 0)
    const ok = await client.callTool({ name: "adjust_rest", arguments: { routineId: ROUTINE, seconds: 60, targetItemIds: [ITEM] } })
    assert.equal(ok.isError, undefined, JSON.stringify(ok.content))
    assert.match(data<{ message: string }>(ok).message, /60 s/)
    const save = calls.find((c) => c.path === "routines.updateContent")!.input as { content: RoutineContent }
    const item = save.content.items.find((i) => i.id === ITEM)!
    assert.equal(item.type === "exercise" && item.restSeconds, 60)
  })

  it("edit_routine es atómica: si una operación falla no se guarda nada", async () => {
    const calls: Call[] = []
    const client = await connect(makeCtx({ calls }))
    const r = await client.callTool({
      name: "edit_routine",
      arguments: { routineId: ROUTINE, ops: [{ op: "update_item_fields", itemId: ITEM, restSeconds: 30 }, { op: "remove_item", itemId: id(999) }] },
    })
    assert.equal(errorOf(r).code, "BAD_REQUEST")
    assert.match(errorOf(r).message, /^Operación 2 \(remove_item\)/)
    assert.deepEqual(errorOf(r).details, { opIndex: 1 })
    assert.equal(calls.some((c) => c.path === "routines.updateContent"), false)

    const ok = await client.callTool({
      name: "edit_routine",
      arguments: { routineId: ROUTINE, ops: [{ op: "update_item_fields", itemId: ITEM, restSeconds: 30 }, { op: "move_item", itemId: ITEM2, toPosition: 0 }] },
    })
    assert.equal(ok.isError, undefined, JSON.stringify(ok.content))
    assert.equal(data<{ changes: unknown[] }>(ok).changes.length, 2)
  })

  it("resources y prompts", async () => {
    const client = await connect(makeCtx())
    const resources = (await client.listResources()).resources.map((r) => r.uri).sort()
    assert.deepEqual(resources, ["atleta://guia/contenido-rutina", "atleta://guia/programacion"])
    const templates = (await client.listResourceTemplates()).resourceTemplates.map((t) => t.uriTemplate)
    assert.deepEqual(templates, ["atleta://rutinas/{routineId}"])
    const guide = await client.readResource({ uri: "atleta://guia/contenido-rutina" })
    const text = (guide.contents[0] as { text: string }).text
    assert.match(text, /JSON Schema/)
    assert.match(text, /"exerciseId"/)
    const rutina = await client.readResource({ uri: `atleta://rutinas/${ROUTINE}` })
    assert.equal(JSON.parse((rutina.contents[0] as { text: string }).text).id, ROUTINE)

    const prompts = (await client.listPrompts()).prompts.map((p) => p.name).sort()
    assert.deepEqual(prompts, ["ajustar_entrenamiento", "crear_entrenamiento", "revisar_adherencia"])
    const p = await client.getPrompt({ name: "ajustar_entrenamiento", arguments: { routine_id: ROUTINE, cambio: "más difícil" } })
    assert.match((p.messages[0]!.content as { text: string }).text, /expectedUpdatedAt/)
  })

  it("whoami devuelve equipo por defecto, hoy en UTC y límites", async () => {
    const client = await connect(makeCtx({ features: ["mcp", "evaluation"] }))
    const r = data<{ defaultTeamId: string; today: string; features: string[]; scopes: string[]; limits: { maxItems: number } }>(
      await client.callTool({ name: "whoami", arguments: {} }),
    )
    assert.equal(r.defaultTeamId, TEAM)
    assert.equal(r.today, "2026-10-05")
    assert.deepEqual(r.features, ["mcp", "evaluation"])
    assert.deepEqual(r.scopes, ["atleta:read", "atleta:write"])
    assert.equal(r.limits.maxItems, 20)
    assert.equal((r.limits as Record<string, unknown>).endurance, undefined)
  })

  it("whoami publica limits.endurance (D19) solo con el flag endurance", async () => {
    const client = await connect(makeCtx({ features: ["mcp", "endurance"] }))
    const r = data<{ limits: { endurance: { maxNodes: number; maxExpandedSteps: number; maxSessionHours: number; maxSessionMeters: Record<string, number>; repeatTimes: number[]; maxZones: number } } }>(
      await client.callTool({ name: "whoami", arguments: {} }),
    )
    assert.equal(r.limits.endurance.maxNodes, 100)
    assert.equal(r.limits.endurance.maxExpandedSteps, 500)
    assert.equal(r.limits.endurance.maxSessionHours, 12)
    assert.deepEqual(r.limits.endurance.maxSessionMeters, { swim: 15000, bike: 300000, run: 60000 })
    assert.deepEqual(r.limits.endurance.repeatTimes, [2, 50])
    assert.equal(r.limits.endurance.maxZones, 10)
  })
})

describe("createMcpServer con todos los flags", () => {
  const allFlags = (scopes?: McpScope[], calls?: Call[]) =>
    makeCtx({ features: [...FEATURES], scopes, calls, overrides: { "plans.get": () => planView() } })

  it("con todos los scopes publica exactamente las herramientas esperadas, sin nombres repetidos", async () => {
    const client = await connect(allFlags())
    const { tools } = await client.listTools()
    const names = tools.map((t) => t.name)
    assert.equal(new Set(names).size, names.length)
    assert.deepEqual([...names].sort(), [...READ_TOOLS, ...WRITE_TOOLS, ...ENDURANCE_WRITE_TOOLS, ...ENDURANCE_READ_TOOLS, ...ENDURANCE_PLAN_READ_TOOLS, ...PLAN_READ_TOOLS, ...PLAN_WRITE_TOOLS, ...SEASON_READ_TOOLS, ...SEASON_WRITE_TOOLS].sort())
    for (const t of tools) assert.equal(t.annotations?.readOnlyHint, [...READ_TOOLS, ...ENDURANCE_READ_TOOLS, ...ENDURANCE_PLAN_READ_TOOLS, ...PLAN_READ_TOOLS, ...SEASON_READ_TOOLS].includes(t.name), `${t.name}: readOnlyHint`)
    for (const name of ["update_plan", "cancel_plan_assignment"]) assert.equal(tools.find((t) => t.name === name)!.annotations?.destructiveHint, true, name)

    const prompts = (await client.listPrompts()).prompts.map((p) => p.name).sort()
    assert.deepEqual(prompts, [...ENDURANCE_PROMPTS_ALL, SEASON_PROMPT].sort())
    const templates = (await client.listResourceTemplates()).resourceTemplates.map((t) => t.uriTemplate).sort()
    assert.deepEqual(templates, ["atleta://planes/{planId}", "atleta://rutinas/{routineId}"])
    const resources = (await client.listResources()).resources.map((r) => r.uri).sort()
    assert.deepEqual(resources, ["atleta://guia/contenido-rutina", "atleta://guia/periodizacion-resistencia", "atleta://guia/periodizacion-temporada", "atleta://guia/programacion", "atleta://guia/resistencia"])
  })

  it("con solo atleta:read no aparece ninguna herramienta W y las de plan responden INSUFFICIENT_SCOPE", async () => {
    const calls: Call[] = []
    const client = await connect(allFlags(["atleta:read"], calls))
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map((t) => t.name).sort(), [...READ_TOOLS, ...ENDURANCE_READ_TOOLS, ...ENDURANCE_PLAN_READ_TOOLS, ...PLAN_READ_TOOLS, ...SEASON_READ_TOOLS].sort())
    for (const t of tools) assert.equal(t.annotations?.readOnlyHint, true, `${t.name}: readOnlyHint`)
    for (const name of [...WRITE_TOOLS, ...PLAN_WRITE_TOOLS, ...ENDURANCE_WRITE_TOOLS, ...SEASON_WRITE_TOOLS]) {
      const r = await client.callTool({ name, arguments: {} })
      assert.equal(errorOf(r).code, "INSUFFICIENT_SCOPE", name)
    }
    assert.equal(calls.length, 0)
    assert.deepEqual((await client.listPrompts()).prompts.map((p) => p.name).sort(), ["revisar_adherencia", "revisar_semana"])
  })

  it("fetch acepta plan:<uuid> y el resource atleta://planes/{planId} devuelve el JSON de get_plan", async () => {
    const client = await connect(allFlags())
    const r = await client.callTool({ name: "fetch", arguments: { id: `plan:${PLAN}` } })
    assert.equal(r.isError, undefined, JSON.stringify(r.content))
    const doc = data<{ id: string; title: string; text: string; url: string; metadata: Record<string, unknown> }>(r)
    assert.equal(doc.id, `plan:${PLAN}`)
    assert.equal(doc.title, "Mesociclo de fuerza")
    assert.match(doc.text, /Objetivo: Fuerza máxima/)
    assert.match(doc.text, /## Semana 1: Acumulación\n- lunes: Fuerza/)
    assert.match(doc.text, /## Semana 2\n\(sin entrenamientos\)/)
    assert.deepEqual(doc.metadata, { type: "plan", teamId: TEAM, status: "draft", weeks: 2, updatedAt: UPDATED.toISOString() })

    const getPlan = data(await client.callTool({ name: "get_plan", arguments: { planId: PLAN } }))
    const resource = await client.readResource({ uri: `atleta://planes/${PLAN}` })
    assert.deepEqual(JSON.parse((resource.contents[0] as { text: string }).text), getPlan)

    // Sin el flag no hay tipo "plan" ni plantilla de resource
    const noPlans = await connect(makeCtx())
    assert.equal(errorOf(await noPlans.callTool({ name: "fetch", arguments: { id: `plan:${PLAN}` } })).code, "NOT_FOUND")
    await assert.rejects(noPlans.readResource({ uri: `atleta://planes/${PLAN}` }))
  })
})

describe("tools/list del servidor completo", () => {
  it("publica JSON Schema sin $ref en ninguna herramienta (algunos clientes no resuelven referencias)", async () => {
    const client = await connect(makeCtx({ features: [...FEATURES] as FeatureKey[] }))
    const { tools } = await client.listTools()
    assert.ok(tools.length >= READ_TOOLS.length + WRITE_TOOLS.length + PLAN_READ_TOOLS.length)
    const withRefs = tools.filter((t) => JSON.stringify(t.inputSchema).includes('"$ref"')).map((t) => t.name)
    assert.deepEqual(withRefs, [])
    for (const t of tools) {
      assert.equal(t.inputSchema.type, "object", t.name)
      assert.equal((t.inputSchema as { additionalProperties?: unknown }).additionalProperties, false, `${t.name}: objeto estricto`)
    }
    // Las series (unión reutilizada) se publican completas en ejercicios sueltos y en circuitos
    const create = tools.find((t) => t.name === "create_routine")!
    assert.match(JSON.stringify(create.inputSchema), /"count"/)
  })
})

describe("guías y prompts de resistencia (P4d)", () => {
  const ENDURANCE_URIS = ["atleta://guia/periodizacion-resistencia", "atleta://guia/resistencia"]
  const textOf = (r: Awaited<ReturnType<Client["readResource"]>>) => (r.contents[0] as { text: string }).text
  const promptText = (r: Awaited<ReturnType<Client["getPrompt"]>>) => (r.messages[0]!.content as { text: string }).text

  it("sin el flag no se listan las guías y leerlas da FORBIDDEN claro", async () => {
    for (const features of [["mcp"], ["mcp", "training_plans", "evaluation"]] as FeatureKey[][]) {
      const client = await connect(makeCtx({ features }))
      const uris = (await client.listResources()).resources.map((r) => r.uri).sort()
      assert.deepEqual(uris, ["atleta://guia/contenido-rutina", "atleta://guia/programacion"])
      for (const uri of ENDURANCE_URIS) {
        await assert.rejects(client.readResource({ uri }), (err: Error) => /FORBIDDEN/.test(err.message) && /endurance/.test(err.message))
      }
      // Las demás guías siguen leyéndose
      assert.match(textOf(await client.readResource({ uri: "atleta://guia/programacion" })), /Convenciones/)
    }
  })

  it("con el flag se listan y se leen las dos guías", async () => {
    const client = await connect(makeCtx({ features: ["mcp", "endurance"] }))
    const resources = (await client.listResources()).resources
    assert.deepEqual(resources.map((r) => r.uri).sort(), ["atleta://guia/contenido-rutina", "atleta://guia/periodizacion-resistencia", "atleta://guia/programacion", "atleta://guia/resistencia"])
    assert.ok(resources.every((r) => r.mimeType === "text/markdown"))
    const g = textOf(await client.readResource({ uri: "atleta://guia/resistencia" }))
    assert.equal(g, enduranceGuide())
    assert.match(g, /sendoff/)
    assert.match(g, /powerPctFtp/)
    assert.match(g, /edit_endurance_routine/)
    const p = textOf(await client.readResource({ uri: "atleta://guia/periodizacion-resistencia" }))
    assert.equal(p, periodizationGuide())
    assert.match(p, /orientativ/)
  })

  it("sin atleta:read no hay guías (ni resources)", async () => {
    const client = await connect(makeCtx({ features: ["mcp", "endurance"], scopes: ["atleta:write"] }))
    assert.equal(client.getServerCapabilities()?.resources, undefined)
  })

  it("prompts de resistencia según flags y scopes", async () => {
    const names = async (features: FeatureKey[], scopes?: McpScope[]) =>
      (await (await connect(makeCtx({ features, scopes }))).listPrompts()).prompts.map((p) => p.name).sort()
    // Sin endurance: ninguno de resistencia (aunque haya planes)
    assert.deepEqual(await names(["mcp", "training_plans"]), ["ajustar_entrenamiento", "crear_entrenamiento", "planificar_mesociclo", "revisar_adherencia"])
    // Solo endurance (sin planes): solo el que no escribe planes
    assert.deepEqual(await names(["mcp", "endurance"]), ["ajustar_entrenamiento", "crear_entrenamiento", "revisar_adherencia", "revisar_semana"])
    // Endurance + planes
    assert.deepEqual(await names(["mcp", "endurance", "training_plans"]), ENDURANCE_PROMPTS_ALL)
    // Solo lectura: solo las revisiones
    assert.deepEqual(await names(["mcp", "endurance", "training_plans"], ["atleta:read"]), ["revisar_adherencia", "revisar_semana"])
    // Solo escritura: ningún flujo de resistencia (necesitan herramientas de lectura); queda el de planes de siempre
    assert.deepEqual(await names(["mcp", "endurance", "training_plans"], ["atleta:write"]), ["planificar_mesociclo"])
  })

  it("los prompts devuelven mensajes con los argumentos y referencian herramientas y guías reales", async () => {
    const client = await connect(makeCtx({ features: [...FEATURES] }))
    const toolNames = new Set((await client.listTools()).tools.map((t) => t.name))
    const resourceUris = new Set((await client.listResources()).resources.map((r) => r.uri))

    const plan = promptText(await client.getPrompt({
      name: "planificar_mesociclo_resistencia",
      arguments: { atleta: "Ana Pérez", disciplinas: "natación y carrera", semanas: "6", objetivo: "10K en abril", dias_por_semana: "5", nivel: "intermedio", fecha_inicio: "2026-12-07" },
    }))
    for (const needle of ["Ana Pérez", "natación y carrera", "- Semanas: 6", "10K en abril", "Días por semana: 5", "intermedio", "2026-12-07", "No inventes ritmos"]) assert.ok(plan.includes(needle), needle)
    const week = promptText(await client.getPrompt({ name: "revisar_semana", arguments: { atleta: "Ana Pérez", semana: "2026-11-30" } }))
    for (const needle of ["Ana Pérez", "2026-11-30", "get_athlete_history", "No modifiques nada"]) assert.ok(week.includes(needle), needle)
    const weekDefault = promptText(await client.getPrompt({ name: "revisar_semana", arguments: { atleta: "Ana Pérez" } }))
    assert.match(weekDefault, /semana anterior/)
    const next = promptText(await client.getPrompt({ name: "ajustar_siguiente_bloque", arguments: { atleta: "Ana Pérez", plan: "Mesociclo 10K", indicaciones: "cuidar la rodilla" } }))
    for (const needle of ["Ana Pérez", "Mesociclo 10K", "cuidar la rodilla", "estimate_plan", "edit_endurance_routine", "update_plan", "confirmación"]) assert.ok(next.includes(needle), needle)

    // Todo nombre de herramienta o guía que mencionan existe de verdad
    for (const text of [plan, week, next]) {
      const mentioned = [...text.matchAll(/\b((?:get|set|edit|create|update|estimate|schedule|cancel|list|assign|search|replace)_[a-z_]+|whoami)\b/g)].map((m) => m[1]!)
      assert.ok(mentioned.length > 0)
      for (const name of mentioned) assert.ok(toolNames.has(name), `herramienta inexistente en un prompt: ${name}`)
      for (const uri of text.match(/atleta:\/\/guia\/[a-z-]+/g) ?? []) assert.ok(resourceUris.has(uri), `guía inexistente: ${uri}`)
    }

    // El prompt existente no cambia
    const old = promptText(await client.getPrompt({ name: "planificar_mesociclo", arguments: { objetivo: "fuerza", semanas: "4", dias_por_semana: "3" } }))
    assert.match(old, /create_plan con las rutinas nuevas en routines\[\] \(key, name, content\)/)
  })

  it("las guías solo mencionan herramientas que existen con todos los flags", async () => {
    const client = await connect(makeCtx({ features: [...FEATURES] }))
    const toolNames = new Set((await client.listTools()).tools.map((t) => t.name))
    for (const text of [enduranceGuide(), periodizationGuide(), MCP_ENDURANCE_INSTRUCTIONS]) {
      // Los nombres de las operaciones de edit_endurance_routine (add_step, update_step…) no son herramientas
      const mentioned = [...text.matchAll(/\b((?:get|set|edit|create|update|estimate|schedule|cancel|list|assign)_[a-z_]+)\b/g)].map((m) => m[1]!).filter((n) => !(ENDURANCE_EDIT_OP_NAMES as readonly string[]).includes(n))
      assert.ok(mentioned.length > 0)
      for (const name of mentioned) assert.ok(toolNames.has(name), `herramienta inexistente en una guía: ${name}`)
    }
  })
})

describe("peso de tools/list con las guías (P4d)", () => {
  it("no cambia ni con ni sin endurance: los resources y prompts no entran en tools/list", async () => {
    const weight = async (features: FeatureKey[]) => JSON.stringify((await (await connect(makeCtx({ features }))).listTools()).tools).length
    const all = await weight([...FEATURES])
    const without = await weight(FEATURES.filter((f) => f !== "endurance"))
    console.log(`tools/list: todos los flags ${all}, sin endurance ${without}`)
    assert.ok(all < 84_000, `todos los flags: ${all}`)
    assert.ok(without < all)
  })
})

describe("temporadas (T5.1)", () => {
  const SEASON = id(30)
  const SEASON2 = id(31)
  const EVENT = id(40)
  const TEST = id(50)
  const ATHLETE_ID = "athlete-1"
  const seasonRow = (over: Record<string, unknown> = {}) => ({ id: SEASON, athleteId: ATHLETE_ID, name: "Temporada 2027", startDate: "2027-01-04", endDate: "2027-09-26", status: "draft", updatedAt: UPDATED, ...over })
  const detail = (events: { eventId: string; priority: string }[] = []) => ({
    ...seasonRow(),
    phases: [{ id: id(60), kind: "base", startDate: "2027-01-04", endDate: "2027-03-28" }],
    events: events.map((e) => ({ ...e, name: "Ironman", eventDate: "2027-09-19", modality: "triathlon", distanceLabel: null, location: null, notes: null })),
    tests: [],
  })
  const eventRow = { id: EVENT, name: "70.3", eventDate: "2027-06-06", modality: "triathlon", distanceLabel: "70.3", location: null, notes: null }
  const testRow = { id: TEST, athleteId: ATHLETE_ID, seasonId: SEASON, discipline: "bike", kind: "ftp", testDate: "2027-02-01", status: "planned", result: null, zoneSetId: null, notes: null }
  const seasonsCtx = (calls: Call[], overrides: Record<string, (input: never) => unknown> = {}, scopes?: McpScope[]) =>
    makeCtx({ features: [...FEATURES], scopes, calls, overrides: { "seasons.get": () => detail(), ...overrides } })
  const SEASON_TOOLS = [...SEASON_READ_TOOLS, ...SEASON_WRITE_TOOLS]

  it("sin el flag seasons no hay herramientas, ni guía, ni prompt; con él y sin escritura solo lectura", async () => {
    const client = await connect(makeCtx({ features: FEATURES.filter((f) => f !== "seasons") }))
    const names = (await client.listTools()).tools.map((t) => t.name)
    for (const n of SEASON_TOOLS) assert.equal(names.includes(n), false, n)
    assert.equal((await client.listResources()).resources.some((r) => r.uri.includes("temporada")), false)
    await assert.rejects(client.readResource({ uri: "atleta://guia/periodizacion-temporada" }), (e: Error) => /FORBIDDEN/.test(e.message) && /seasons/.test(e.message))
    assert.equal((await client.listPrompts()).prompts.some((p) => p.name === SEASON_PROMPT), false)
    assert.equal(mcpInstructions(new Set(["mcp"])), MCP_INSTRUCTIONS)

    const ro = await connect(seasonsCtx([], {}, ["atleta:read"]))
    assert.deepEqual((await ro.listTools()).tools.map((t) => t.name).filter((n) => SEASON_TOOLS.includes(n)), SEASON_READ_TOOLS)
    assert.equal((await ro.listPrompts()).prompts.some((p) => p.name === SEASON_PROMPT), false)
    assert.equal(errorOf(await ro.callTool({ name: "create_season", arguments: {} })).code, "INSUFFICIENT_SCOPE")
  })

  it("list_seasons: lista y detalle con filtros; seasonId no se mezcla con filtros", async () => {
    const calls: Call[] = []
    const client = await connect(seasonsCtx(calls, { "seasons.list": () => [seasonRow()] }))
    const list = data<{ teamId: string; seasons: { seasonId: string; status: string }[] }>(await client.callTool({ name: "list_seasons", arguments: { athleteId: ATHLETE_ID, status: "draft" } }))
    assert.equal(list.teamId, TEAM)
    assert.deepEqual(list.seasons.map((s) => [s.seasonId, s.status]), [[SEASON, "draft"]])
    assert.deepEqual(calls.find((c) => c.path === "seasons.list")!.input, { teamId: TEAM, athleteId: ATHLETE_ID, status: "draft" })
    const one = data<{ season: { phases: { kind: string }[]; events: { priority: string }[]; tests: unknown[] } }>(
      await client.callTool({ name: "list_seasons", arguments: { seasonId: SEASON } }),
    )
    assert.deepEqual([one.season.phases[0]!.kind, one.season.events.length, one.season.tests.length], ["base", 0, 0])
    assert.equal(errorOf(await client.callTool({ name: "list_seasons", arguments: { seasonId: SEASON, status: "active" } })).code, "INVALID_INPUT")
  })

  it("create_season: pasa fases al router (por defecto []) y valida fechas y tipos", async () => {
    const calls: Call[] = []
    const client = await connect(seasonsCtx(calls, { "seasons.create": () => detail() }))
    const args = { athleteId: ATHLETE_ID, name: "Temporada 2027", startDate: "2027-01-04", endDate: "2027-09-26" }
    const r = await client.callTool({ name: "create_season", arguments: { ...args, phases: [{ kind: "base", startDate: "2027-01-04", endDate: "2027-03-28" }] } })
    assert.equal(r.isError, undefined, JSON.stringify(r.content))
    assert.equal(data<{ season: { seasonId: string } }>(r).season.seasonId, SEASON)
    assert.deepEqual((calls.find((c) => c.path === "seasons.create")!.input as { phases: unknown[] }).phases.length, 1)
    await client.callTool({ name: "create_season", arguments: args })
    assert.deepEqual((calls.filter((c) => c.path === "seasons.create")[1]!.input as { phases: unknown[] }).phases, [])
    assert.equal(errorOf(await client.callTool({ name: "create_season", arguments: { ...args, phases: [{ kind: "invierno", startDate: "2027-01-04", endDate: "2027-03-28" }] } })).code, "INVALID_INPUT")
    assert.equal(errorOf(await client.callTool({ name: "create_season", arguments: { ...args, startDate: "04/01/2027" } })).code, "INVALID_INPUT")
  })

  it("create_event: crea y asigna A/B/C; una segunda A es CONFLICT antes de crear nada", async () => {
    const calls: Call[] = []
    const client = await connect(seasonsCtx(calls, {
      "events.create": () => eventRow,
      "events.assign": () => [],
      "seasons.get": ((i: { seasonId: string }) => (i.seasonId === SEASON2 ? detail([{ eventId: id(41), priority: "A" }]) : detail())) as never,
    }))
    const base = { name: "70.3", eventDate: "2027-06-06", modality: "triathlon", distanceLabel: "70.3" }
    const ok = await client.callTool({ name: "create_event", arguments: { ...base, assign: [{ seasonId: SEASON, priority: "A" }] } })
    assert.equal(ok.isError, undefined, JSON.stringify(ok.content))
    assert.deepEqual(data<{ created: boolean; assigned: unknown[] }>(ok).assigned, [{ seasonId: SEASON, priority: "A" }])
    assert.deepEqual(calls.find((c) => c.path === "events.assign")!.input, { teamId: TEAM, eventId: EVENT, seasonId: SEASON, priority: "A" })

    const before = calls.filter((c) => c.path === "events.create").length
    const clash = errorOf(await client.callTool({ name: "create_event", arguments: { ...base, assign: [{ seasonId: SEASON2, priority: "A" }] } }))
    assert.equal(clash.code, "CONFLICT")
    assert.equal(calls.filter((c) => c.path === "events.create").length, before, "no crea la competencia si la asignación choca")
    // Como B sí cabe
    assert.equal((await client.callTool({ name: "create_event", arguments: { ...base, assign: [{ seasonId: SEASON2, priority: "B" }] } })).isError, undefined)
  })

  it("create_event: eventId solo asigna; combinaciones inválidas y fallo parcial con eventId para reintentar", async () => {
    const calls: Call[] = []
    let failAssign = false
    const client = await connect(seasonsCtx(calls, {
      "events.list": () => [{ ...eventRow, athleteCount: 0, athletes: [] }],
      "events.create": () => eventRow,
      "events.assign": (() => { if (failAssign) throw new TRPCError({ code: "CONFLICT", message: "La temporada ya tiene una competencia A" }); return [] }) as never,
    }))
    const assignOnly = await client.callTool({ name: "create_event", arguments: { eventId: EVENT, assign: [{ seasonId: SEASON, priority: "C" }] } })
    assert.equal(assignOnly.isError, undefined, JSON.stringify(assignOnly.content))
    assert.equal(data<{ created: boolean }>(assignOnly).created, false)
    assert.equal(calls.some((c) => c.path === "events.create"), false)

    for (const args of [{}, { name: "x" }, { eventId: EVENT }, { eventId: EVENT, name: "x", assign: [{ seasonId: SEASON, priority: "B" }] }, { name: "x", eventDate: "2027-06-06", modality: "run", assign: [{ seasonId: SEASON, priority: "B" }, { seasonId: SEASON, priority: "C" }] }]) {
      assert.equal(errorOf(await client.callTool({ name: "create_event", arguments: args })).code, "INVALID_INPUT", JSON.stringify(args))
    }
    assert.equal(errorOf(await client.callTool({ name: "create_event", arguments: { eventId: id(99), assign: [{ seasonId: SEASON, priority: "B" }] } })).code, "NOT_FOUND")

    failAssign = true
    const partial = errorOf(await client.callTool({ name: "create_event", arguments: { name: "x", eventDate: "2027-06-06", modality: "run", assign: [{ seasonId: SEASON, priority: "B" }] } }))
    assert.equal(partial.code, "CONFLICT")
    assert.match(partial.message, new RegExp(EVENT))
    assert.equal(partial.details?.eventId, EVENT)
  })

  it("schedule_test y record_test_result envuelven tests.schedule / tests.recordResult", async () => {
    const calls: Call[] = []
    const client = await connect(seasonsCtx(calls, {
      "tests.schedule": () => testRow,
      "tests.recordResult": () => ({ ...testRow, status: "done", result: { ftp: 250 } }),
    }))
    const s = data<{ test: { testId: string; status: string; zonesConfirmed: boolean } }>(
      await client.callTool({ name: "schedule_test", arguments: { athleteId: ATHLETE_ID, discipline: "bike", kind: "ftp", testDate: "2027-02-01", seasonId: SEASON } }),
    )
    assert.deepEqual([s.test.testId, s.test.status, s.test.zonesConfirmed], [TEST, "planned", false])
    assert.deepEqual(calls.find((c) => c.path === "tests.schedule")!.input, { teamId: TEAM, athleteId: ATHLETE_ID, discipline: "bike", kind: "ftp", testDate: "2027-02-01", seasonId: SEASON })
    const r = data<{ test: { status: string; result: { ftp: number } } }>(await client.callTool({ name: "record_test_result", arguments: { testId: TEST, result: { ftp: 250 } } }))
    assert.deepEqual([r.test.status, r.test.result.ftp], ["done", 250])
    for (const args of [{ athleteId: ATHLETE_ID, discipline: "strength", kind: "ftp", testDate: "2027-02-01" }, { athleteId: ATHLETE_ID, discipline: "bike", kind: "vo2", testDate: "2027-02-01" }]) {
      assert.equal(errorOf(await client.callTool({ name: "schedule_test", arguments: args })).code, "INVALID_INPUT")
    }
  })

  it("errores del router salen como CÓDIGO: mensaje y un atleta (no coach) no escribe", async () => {
    const calls: Call[] = []
    const client = await connect(seasonsCtx(calls, {
      "teams.list": () => [{ team: { id: TEAM, name: "Equipo" }, role: "athlete", selfAthlete: false }],
      "seasons.list": () => [],
    }))
    assert.equal(errorOf(await client.callTool({ name: "create_event", arguments: { name: "x", eventDate: "2027-06-06", modality: "run" } })).code, "FORBIDDEN")
    assert.equal(errorOf(await client.callTool({ name: "schedule_test", arguments: { athleteId: ATHLETE_ID, discipline: "run", kind: "css", testDate: "2027-02-01" } })).code, "FORBIDDEN")
    assert.equal((await client.callTool({ name: "list_seasons", arguments: {} })).isError, undefined)
    assert.equal(calls.some((c) => c.path.startsWith("events.") || c.path.startsWith("tests.")), false)

    const missing = await connect(seasonsCtx([], { "seasons.get": (() => { throw new TRPCError({ code: "NOT_FOUND", message: "Temporada no encontrada" }) }) as never }))
    const r = await missing.callTool({ name: "list_seasons", arguments: { seasonId: SEASON } })
    assert.match((r.content as { text: string }[])[0]!.text, /^NOT_FOUND: /)
  })

  it("guía de temporada y prompt: existen con el flag, citan herramientas y guías reales y los argumentos", async () => {
    const client = await connect(makeCtx({ features: [...FEATURES] }))
    const toolNames = new Set((await client.listTools()).tools.map((t) => t.name))
    const resourceUris = new Set((await client.listResources()).resources.map((r) => r.uri))
    assert.ok(resourceUris.has("atleta://guia/periodizacion-temporada"))
    const guide = (await client.readResource({ uri: "atleta://guia/periodizacion-temporada" })).contents[0] as { text: string; mimeType: string }
    assert.equal(guide.mimeType, "text/markdown")
    for (const needle of ["hacia atrás", "una sola", "competition", "transition", "record_test_result", "create_event"]) assert.ok(guide.text.toLowerCase().includes(needle.toLowerCase()), needle)

    const prompt = (await client.getPrompt({ name: SEASON_PROMPT, arguments: { atleta: "Ana Pérez", competencia_a: "Ironman 70.3 el 2027-09-19", fecha_inicio: "2027-01-04", otras_competencias: "10K B el 2027-05-01" } })).messages[0]!.content as { text: string }
    for (const needle of ["Ana Pérez", "Ironman 70.3", "2027-01-04", "10K B", "create_season", "create_event", "schedule_test", "confirmación"]) assert.ok(prompt.text.includes(needle), needle)
    for (const text of [guide.text, prompt.text, MCP_SEASONS_INSTRUCTIONS]) {
      const mentioned = [...text.matchAll(/\b((?:get|set|edit|create|update|estimate|schedule|cancel|list|assign|record)_[a-z_]+|whoami)\b/g)].map((m) => m[1]!)
      assert.ok(mentioned.length > 0)
      for (const name of mentioned) assert.ok(toolNames.has(name), `herramienta inexistente: ${name}`)
      for (const uri of text.match(/atleta:\/\/guia\/[a-z-]+/g) ?? []) assert.ok(resourceUris.has(uri), `guía inexistente: ${uri}`)
    }
    assert.equal(mcpInstructions(new Set(["mcp", "seasons"])), `${MCP_INSTRUCTIONS}\n\n${MCP_SEASONS_INSTRUCTIONS}`)
  })
})
