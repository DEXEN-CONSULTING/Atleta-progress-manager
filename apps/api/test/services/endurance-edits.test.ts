import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceContent, EnduranceRepeat, EnduranceStep } from "@atleta/db/schema"
import { ZodError } from "zod"
import { applyEnduranceEdits, EnduranceEditError } from "../../src/services/endurance-edits"
import { enduranceContentSchema } from "../../src/services/endurance-content-schema"

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
let counter = 100
const newId = () => id(++counter)

const WARM = id(1)
const REP = id(2)
const WORK = id(3)
const REST = id(4)
const COOL = id(5)

function base(): EnduranceContent {
  return {
    v: 2,
    format: "endurance",
    discipline: "swim",
    environment: "pool_25",
    notes: "base",
    steps: [
      { type: "step", id: WARM, phase: "warmup", measure: { kind: "distance", meters: 400 }, target: { zone: 1, rpe: 3 }, swim: { stroke: "free" }, label: "calentar" },
      {
        type: "repeat",
        id: REP,
        times: 4,
        restAfterSeconds: 30,
        steps: [
          { type: "step", id: WORK, phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4 } },
          { type: "step", id: REST, phase: "recovery", measure: { kind: "time", seconds: 20 } },
        ],
      },
      { type: "step", id: COOL, phase: "cooldown", measure: { kind: "distance", meters: 200 } },
    ],
  }
}

const apply = (ops: unknown[], c = base()) => applyEnduranceEdits(c, ops, { newId })
const step = (c: EnduranceContent, sid: string) => {
  const walk = (nodes: EnduranceContent["steps"]): EnduranceStep | undefined => {
    for (const n of nodes) {
      if (n.id === sid) return n as EnduranceStep
      if (n.type === "repeat") {
        const h = walk(n.steps)
        if (h) return h
      }
    }
  }
  return walk(c.steps)
}
const failsAt = (ops: unknown[], opIndex: number, re: RegExp, c = base()) =>
  assert.throws(() => apply(ops, c), (e: unknown) => e instanceof EnduranceEditError && e.opIndex === opIndex && re.test(e.message))

describe("applyEnduranceEdits", () => {
  it("no muta el contenido de entrada y devuelve contenido válido", () => {
    const input = base()
    const before = structuredClone(input)
    const out = apply([{ op: "remove_node", nodeId: COOL }], input)
    assert.deepEqual(input, before)
    assert.equal(out.content.steps.length, 2)
    enduranceContentSchema.parse(out.content)
  })

  it("add_step: raíz al final, con index, dentro de un repeat; genera ids", () => {
    const out = apply([
      { op: "add_step", step: { phase: "main", measure: { kind: "distance", meters: 50 } } },
      { op: "add_step", index: 0, step: { type: "step", phase: "drills", measure: { kind: "open" } } },
      { op: "add_step", parentId: REP, index: 1, step: { phase: "main", measure: { kind: "distance", meters: 25 } } },
    ])
    assert.equal(out.content.steps.length, 5)
    assert.equal(out.content.steps[0]!.type, "step")
    assert.equal((out.content.steps[0] as EnduranceStep).phase, "drills")
    const rep = out.content.steps[2] as EnduranceRepeat
    assert.equal(rep.steps.length, 3)
    assert.equal((rep.steps[1] as EnduranceStep).measure.kind, "distance")
    assert.equal(new Set(out.changes.map((c) => c.nodeId)).size, 3)
    assert.equal(out.changes[2]!.opIndex, 2)
  })

  it("add_step respeta un id propio y rechaza uno que ya existe", () => {
    const mine = id(900)
    const out = apply([{ op: "add_step", step: { id: mine, phase: "main", measure: { kind: "open" } } }])
    assert.equal(out.content.steps.at(-1)!.id, mine)
    failsAt([{ op: "add_step", step: { id: WARM, phase: "main", measure: { kind: "open" } } }], 0, /ya existe/)
  })

  it("add_repeat con pasos; anidado hasta 2 niveles y no más", () => {
    const rep = { times: 3, steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 50 } }] }
    const out = apply([{ op: "add_repeat", index: 1, repeat: rep }])
    assert.equal(out.content.steps[1]!.type, "repeat")
    assert.equal((out.content.steps[1] as EnduranceRepeat).steps.length, 1)
    // repeat dentro del repeat (nivel 2): permitido
    const nested = apply([{ op: "add_repeat", parentId: REP, repeat: rep }])
    assert.equal((nested.content.steps[1] as EnduranceRepeat).steps.length, 3)
    // tercer nivel: error
    const innerId = id(700)
    failsAt(
      [
        { op: "add_repeat", parentId: REP, repeat: { id: innerId, ...rep } },
        { op: "add_repeat", parentId: innerId, repeat: rep },
      ],
      1,
      /niveles/,
    )
    // un repeat con un repeat dentro, agregado dentro de otro repeat: 3 niveles
    failsAt([{ op: "add_repeat", parentId: REP, repeat: { times: 2, steps: [{ type: "repeat", times: 2, steps: rep.steps }] } }], 0, /niveles/)
  })

  it("update_step: merge parcial, null borra y valida el paso", () => {
    const out = apply([
      { op: "update_step", nodeId: WARM, patch: { target: { zone: 2, rpe: null, paceSecondsPer100m: 110 }, label: null, measure: { kind: "distance", meters: 500 } } },
      { op: "update_step", nodeId: WARM, patch: { swim: null, notes: "técnica" } },
    ])
    const s = step(out.content, WARM)!
    assert.deepEqual(s.target, { zone: 2, paceSecondsPer100m: 110 })
    assert.equal(s.label, undefined)
    assert.equal(s.swim, undefined)
    assert.equal(s.notes, "técnica")
    assert.deepEqual(s.measure, { kind: "distance", meters: 500 })
    // un target que queda vacío se quita
    const empty = apply([{ op: "update_step", nodeId: WARM, patch: { target: { zone: null, rpe: null } } }])
    assert.equal("target" in step(empty.content, WARM)!, false)
    // rest y sendoff
    const rest = apply([{ op: "update_step", nodeId: WORK, patch: { rest: { kind: "sendoff", seconds: 120 } } }])
    assert.deepEqual(step(rest.content, WORK)!.rest, { kind: "sendoff", seconds: 120 })
  })

  it("update_step: errores con índice y ruta", () => {
    failsAt([{ op: "remove_node", nodeId: COOL }, { op: "update_step", nodeId: WARM, patch: { target: { zone: 99 } } }], 1, /zone/)
    failsAt([{ op: "update_step", nodeId: WARM, patch: { target: { paceSecondsPerKm: 300 } } }], 0, /paceSecondsPerKm solo aplica a carrera|paceSecondsPerKm/)
    failsAt([{ op: "update_step", nodeId: id(999), patch: { label: "x" } }], 0, /no existe/)
    failsAt([{ op: "update_step", nodeId: REP, patch: { label: "x" } }], 0, /update_repeat/)
    failsAt([{ op: "update_step", nodeId: WARM, patch: { rest: { kind: "sendoff", seconds: 60 }, measure: { kind: "open" } } }], 0, /sendoff/)
    assert.throws(() => apply([{ op: "update_step", nodeId: WARM, patch: {} }]), ZodError)
  })

  it("update_repeat: times, restAfterSeconds y label con null", () => {
    const out = apply([{ op: "update_repeat", nodeId: REP, patch: { times: 6, restAfterSeconds: null, label: "serie" } }])
    const rep = out.content.steps[1] as EnduranceRepeat
    assert.equal(rep.times, 6)
    assert.equal(rep.restAfterSeconds, undefined)
    assert.equal(rep.label, "serie")
    failsAt([{ op: "update_repeat", nodeId: WARM, patch: { times: 3 } }], 0, /update_step/)
    assert.throws(() => apply([{ op: "update_repeat", nodeId: REP, patch: { times: 1 } }]), ZodError)
  })

  it("remove_node: paso, bloque entero y nodo inexistente", () => {
    const out = apply([{ op: "remove_node", nodeId: REST }, { op: "remove_node", nodeId: REP }])
    assert.deepEqual(out.content.steps.map((n) => n.id), [WARM, COOL])
    assert.match(out.changes[1]!.summary, /con 1 elemento/)
    failsAt([{ op: "remove_node", nodeId: id(999) }], 0, /no existe/)
  })

  it("move_node: dentro de la raíz, hacia un repeat y fuera de él", () => {
    const a = apply([{ op: "move_node", nodeId: COOL, index: 0 }])
    assert.deepEqual(a.content.steps.map((n) => n.id), [COOL, WARM, REP])
    const into = apply([{ op: "move_node", nodeId: COOL, parentId: REP, index: 1 }])
    assert.deepEqual((into.content.steps[1] as EnduranceRepeat).steps.map((n) => n.id), [WORK, COOL, REST])
    const out = apply([{ op: "move_node", nodeId: WORK, index: 3 }])
    assert.deepEqual(out.content.steps.map((n) => n.id), [WARM, REP, COOL, WORK])
    assert.equal((out.content.steps[1] as EnduranceRepeat).steps.length, 1)
    // dentro del mismo repeat (index = posición final)
    const same = apply([{ op: "move_node", nodeId: WORK, parentId: REP, index: 1 }])
    assert.deepEqual((same.content.steps[1] as EnduranceRepeat).steps.map((n) => n.id), [REST, WORK])
  })

  it("remove_node y move_node del último paso de un repeat: mensaje claro", () => {
    const c = base()
    const withOne = apply([{ op: "remove_node", nodeId: REST }], c).content
    failsAt([{ op: "remove_node", nodeId: WORK }], 0, new RegExp(`bloque ${REP} quedaría sin pasos; quita el bloque entero con remove_node`), withOne)
    failsAt([{ op: "move_node", nodeId: WORK, index: 0 }], 0, /quedaría sin pasos/, withOne)
    // dentro del mismo bloque sí se puede reubicar
    assert.equal(apply([{ op: "move_node", nodeId: WORK, parentId: REP, index: 0 }], withOne).content.steps.length, 3)
    // y los mensajes de la segunda etapa salen en español
    failsAt([{ op: "update_step", nodeId: WARM, patch: { target: { zone: 99 } } }], 0, /menor o igual que 10/)
  })

  it("move_node: errores (en sí mismo, descendiente, profundidad, rango, destino paso)", () => {
    failsAt([{ op: "move_node", nodeId: REP, parentId: REP, index: 0 }], 0, /sí mismo/)
    failsAt([{ op: "move_node", nodeId: REP, parentId: WORK, index: 0 }], 0, /sí mismo|no es un bloque|es un paso/)
    failsAt([{ op: "move_node", nodeId: WARM, parentId: COOL, index: 0 }], 0, /es un paso/)
    failsAt([{ op: "move_node", nodeId: WARM, index: 9 }], 0, /fuera de rango/)
    // mover un repeat con repeat dentro bajo otro repeat → 3 niveles
    const c = base()
    const outer = c.steps[1] as EnduranceRepeat
    const inner: EnduranceRepeat = { type: "repeat", id: id(50), times: 2, steps: [{ type: "step", id: id(51), phase: "main", measure: { kind: "open" } }] }
    outer.steps.push(inner)
    const other: EnduranceRepeat = { type: "repeat", id: id(60), times: 2, steps: [{ type: "step", id: id(61), phase: "main", measure: { kind: "open" } }] }
    c.steps.push(other)
    failsAt([{ op: "move_node", nodeId: REP, parentId: id(60), index: 0 }], 0, /niveles/, c)
    // el inner sí puede salir a la raíz
    const ok = apply([{ op: "move_node", nodeId: id(50), index: 0 }], c)
    assert.equal(ok.content.steps[0]!.id, id(50))
  })

  it("set_meta: notes y environment, null borra, ambiente inválido para la disciplina", () => {
    const out = apply([{ op: "set_meta", notes: "nuevo", environment: "open_water" }])
    assert.equal(out.content.notes, "nuevo")
    assert.equal(out.content.environment, "open_water")
    const cleared = apply([{ op: "set_meta", notes: null, environment: null }])
    assert.equal(cleared.content.notes, undefined)
    assert.equal(cleared.content.environment, undefined)
    failsAt([{ op: "set_meta", environment: "track" }], 0, /ambiente track no aplica a swim/)
    failsAt([{ op: "set_meta" }], 0, /necesita/)
  })

  it("validación de entrada: ops vacías, demasiadas, op desconocida, campos extra", () => {
    assert.throws(() => apply([]), ZodError)
    assert.throws(() => apply(Array.from({ length: 26 }, () => ({ op: "remove_node", nodeId: WARM }))), ZodError)
    assert.throws(() => apply([{ op: "rename" }]), ZodError)
    assert.throws(() => apply([{ op: "remove_node", nodeId: WARM, extra: 1 }]), ZodError)
  })

  it("la sesión resultante debe ser válida: el tope de metros por disciplina falla en la operación que lo causa", () => {
    failsAt([{ op: "add_step", step: { phase: "main", measure: { kind: "distance", meters: 1000 } } }, { op: "update_step", nodeId: WARM, patch: { measure: { kind: "distance", meters: 16000 } } }], 1, /m por sesión/)
  })

  it("resumen legible de cada cambio", () => {
    const out = apply([{ op: "add_step", step: { phase: "main", measure: { kind: "time", seconds: 60 }, label: "x" } }, { op: "set_meta", notes: "n" }])
    assert.match(out.changes[0]!.summary, /Agregó paso main 60 s/)
    assert.equal(out.changes[1]!.nodeId, undefined)
  })
})
