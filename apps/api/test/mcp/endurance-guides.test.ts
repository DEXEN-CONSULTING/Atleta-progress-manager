// Guías de resistencia (P4d): los ejemplos de atleta://guia/resistencia se validan con el schema real para que
// no se desactualicen, y el texto de las guías incluye los topes y ejemplos que salen de sus constantes.

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { enduranceContentSchema, MAX_ENDURANCE_EXPANDED_STEPS, MAX_ENDURANCE_NODES, MAX_SESSION_METERS } from "../../src/services/endurance-content-schema"
import { enduranceContentInputSchema, MAX_ENDURANCE_INPUT_JSON_CHARS, normalizeEnduranceContent } from "../../src/services/endurance-content-input"
import { applyEnduranceEdits } from "../../src/services/endurance-edits"
import {
  ENDURANCE_GUIDE_EXAMPLES,
  enduranceGuide,
  exampleOutput,
  periodizationGuide,
  swimEditOpsExample,
  type EnduranceGuideDiscipline,
} from "../../src/mcp/endurance-guides"

const DISCIPLINES: EnduranceGuideDiscipline[] = ["swim", "bike", "run"]

describe("ejemplos de la guía de resistencia", () => {
  for (const d of DISCIPLINES) {
    it(`${d}: valida con enduranceContentInputSchema y normalizeEnduranceContent`, () => {
      enduranceContentInputSchema.parse(ENDURANCE_GUIDE_EXAMPLES[d])
      const content = normalizeEnduranceContent(ENDURANCE_GUIDE_EXAMPLES[d], d)
      assert.equal(enduranceContentSchema.safeParse(content).success, true)
      assert.equal(content.discipline, d)
      const out = exampleOutput(d)
      assert.ok(out.lines.length >= 3, "tiene líneas en notación")
      assert.ok(out.estimate.minutes > 20 && out.estimate.minutes < 180, `duración razonable (${out.estimate.minutes} min)`)
      assert.ok(out.estimate.byZone.length >= 1)
    })
  }

  it("los ejemplos cubren natación (swim.stroke, rest y sendoff), bici (powerPctFtp) y carrera por zonas", () => {
    const swim = JSON.stringify(ENDURANCE_GUIDE_EXAMPLES.swim)
    assert.match(swim, /"stroke"/)
    assert.match(swim, /"kind":"rest"/)
    assert.match(swim, /"kind":"sendoff"/)
    assert.match(JSON.stringify(ENDURANCE_GUIDE_EXAMPLES.bike), /"powerPctFtp"/)
    const run = JSON.stringify(ENDURANCE_GUIDE_EXAMPLES.run)
    assert.match(run, /"zone"/)
    assert.doesNotMatch(run, /paceSecondsPerKm/)
  })

  it("el ejemplo de natación anida repeat a 2 niveles y está dentro de los topes", () => {
    const content = normalizeEnduranceContent(ENDURANCE_GUIDE_EXAMPLES.swim, "swim")
    const main = content.steps.find((n) => n.type === "repeat" && n.label === "Serie principal")
    assert.ok(main && main.type === "repeat" && main.steps[0]!.type === "repeat")
    assert.ok(JSON.stringify(ENDURANCE_GUIDE_EXAMPLES.swim).length < MAX_ENDURANCE_INPUT_JSON_CHARS)
  })

  it("las operaciones de edición de la guía se aplican al ejemplo de natación", () => {
    const content = normalizeEnduranceContent(ENDURANCE_GUIDE_EXAMPLES.swim, "swim")
    const outer = content.steps.find((n) => n.type === "repeat" && n.label === "Serie principal")
    assert.ok(outer && outer.type === "repeat")
    const inner = outer.steps[0]
    assert.ok(inner && inner.type === "repeat")
    const step = inner.steps[0]!
    const ops = swimEditOpsExample((n) => (n === "serie-principal" ? outer.id : step.id))
    const res = applyEnduranceEdits(content, ops)
    assert.equal(res.changes.length, ops.length)
    assert.equal(enduranceContentSchema.safeParse(res.content).success, true)
    const edited = res.content.steps.find((n) => n.id === outer.id)
    assert.ok(edited && edited.type === "repeat" && edited.times === 3)
  })
})

describe("texto de las guías", () => {
  const guide = enduranceGuide()

  it("incluye cada ejemplo serializado (los JSON de la guía vuelven a validar) y su salida real", () => {
    const blocks = [...guide.matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => JSON.parse(m[1]!) as Record<string, unknown>)
    const examples = blocks.filter((b) => Array.isArray(b.steps))
    assert.equal(examples.length, 3)
    for (const [i, d] of DISCIPLINES.entries()) {
      assert.deepEqual(examples[i], JSON.parse(JSON.stringify(ENDURANCE_GUIDE_EXAMPLES[d])))
      normalizeEnduranceContent(examples[i], d)
      for (const line of exampleOutput(d).lines) assert.ok(guide.includes(line), `línea del ejemplo ${d}: ${line}`)
    }
    assert.ok(blocks.some((b) => Array.isArray(b.ops)), "ejemplo de edit_endurance_routine")
  })

  it("importa los topes de las constantes y no inventa ritmos", () => {
    assert.ok(guide.includes(`${MAX_ENDURANCE_NODES} nodos`))
    assert.ok(guide.includes(`${MAX_ENDURANCE_EXPANDED_STEPS} pasos ya expandidos`))
    assert.ok(guide.includes(`natación ${MAX_SESSION_METERS.swim / 1000} km`))
    assert.match(guide, /No inventes ritmos, potencias ni FTP/)
    for (const t of ["edit_endurance_routine", "create_routine", "update_routine", "get_routine", "get_athlete_zones", "set_athlete_zones", "estimate_plan"]) {
      assert.ok(guide.includes(`\`${t}\``), t)
    }
    for (const env of ["pool_25", "open_water", "indoor", "track", "trail"]) assert.ok(guide.includes(`\`${env}\``), env)
    assert.match(guide, /estimated: true/)
    assert.match(guide, /2:00\/100 m/)
    assert.doesNotMatch(guide, /¤/)
  })

  it("la guía de periodización es orientativa, en español y remite a las herramientas reales", () => {
    const p = periodizationGuide()
    assert.match(p, /orientativ/)
    for (const t of ["estimate_plan", "get_athlete_history", "get_athlete_zones", "edit_endurance_routine", "schedule_plan", "cancel_plan_assignment"]) assert.ok(p.includes(`\`${t}\``), t)
    assert.match(p, /RPE/)
    assert.match(p, /sRPE/)
    assert.doesNotMatch(p, /¤/)
  })

  it("tamaños razonables", () => {
    assert.ok(guide.length < 20_000, `guía de resistencia: ${guide.length}`)
    assert.ok(periodizationGuide().length < 8_000)
  })

  it("el contenido normalizado de cada ejemplo conserva ids únicos", () => {
    for (const d of DISCIPLINES) {
      const content: EnduranceContent = normalizeEnduranceContent(ENDURANCE_GUIDE_EXAMPLES[d], d)
      const ids: string[] = []
      const walk = (nodes: EnduranceContent["steps"]) => nodes.forEach((n) => { ids.push(n.id); if (n.type === "repeat") walk(n.steps) })
      walk(content.steps)
      assert.equal(new Set(ids).size, ids.length)
    }
  })
})

describe("lo que la guía afirma en prosa se rechaza o se comporta así", () => {
  const step = { type: "step", phase: "main", measure: { kind: "time", seconds: 300 } }
  const norm = (steps: unknown[], d: "swim" | "bike" | "run" = "run", extra: object = {}) => normalizeEnduranceContent({ steps, ...extra }, d)

  it("rechaza un tercer nivel de repeat", () => {
    const l3 = { type: "repeat", times: 2, steps: [step] }
    const l2 = { type: "repeat", times: 2, steps: [l3] }
    assert.throws(() => norm([{ type: "repeat", times: 2, steps: [l2] }]))
  })
  it("rechaza sendoff en un paso open", () => {
    assert.throws(() => norm([{ type: "step", phase: "main", measure: { kind: "open" }, rest: { kind: "sendoff", seconds: 60 } }]))
  })
  it("rechaza progressive sin rango de zonas", () => {
    assert.throws(() => norm([{ ...step, target: { zone: 2, progressive: true } }]))
  })
  it("rechaza un ambiente de otra disciplina", () => {
    assert.throws(() => norm([step], "bike", { environment: "pool_25" }))
    assert.throws(() => norm([step], "swim", { environment: "trail" }))
  })
  it("update_step: target se mezcla campo a campo, null borra el campo o el objeto, measure se reemplaza", () => {
    const content = norm([{ ...step, label: "x", target: { zone: 3, rpe: 6 }, rest: { kind: "rest", seconds: 30 } }])
    const id = content.steps[0]!.id
    const edit = (patch: object) => applyEnduranceEdits(content, [{ op: "update_step", nodeId: id, patch }]).content.steps[0] as { target?: Record<string, unknown>; label?: string; measure: unknown }
    assert.deepEqual(edit({ target: { zone: 4 } }).target, { zone: 4, rpe: 6 })
    assert.deepEqual(edit({ target: { rpe: null } }).target, { zone: 3 })
    assert.equal(edit({ target: null }).target, undefined)
    assert.equal(edit({ label: null }).label, undefined)
    assert.deepEqual(edit({ measure: { kind: "distance", meters: 1000 } }).measure, { kind: "distance", meters: 1000 })
  })
})
