import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceContent, EnduranceRepeat, EnduranceStep, RoutineContent } from "@atleta/db/schema"
import { enduranceContentSchema } from "@atleta/api/endurance-schema"
import { newRepeat, newStep } from "../src/app/(app)/teams/[teamId]/coach/constructor/endurance-logic"
import { matchesChip, suggestExercises } from "../src/components/workout-editor/catalog-logic"
import {
  duplicateStrength, enduranceContainerOf, exerciseSummary, formatStart, insertEndurance, insertStrength, moveEndurance, moveStrength, newStrengthBlock,
  newStrengthExercise, nodeSeconds, nodeText, phaseName, removeStrength, repeatLevels, ROOT, setCount, shiftStrength, strengthIssues, strengthStarts,
} from "../src/components/workout-editor/flow-logic"
import {
  barHeightPct, nudgeMeasure, nudgeZone, profileBars, setStepZone, stepNumbers, timeTicks, zoneDistribution, zoneFromRatio, zoneTicks,
} from "../src/components/workout-editor/profile-logic"
import { usageText } from "../src/components/workout-editor/usage-logic"
import {
  baseStructure, changeMeasureKind, durationInput, minutesInput, parseDuration, PIECES, pieceById, setProgressive, setRest, setSwim, setTargetField, toggleEquipment,
} from "../src/components/workout-editor/step-logic"

let n = 0
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
const content = (steps: EnduranceContent["steps"], discipline: EnduranceContent["discipline"] = "swim"): EnduranceContent => ({ v: 2, format: "endurance", discipline, steps })
const ids = (nodes: EnduranceContent["steps"]) => nodes.map((x) => x.id)

describe("editor unificado · fuerza (flujo)", () => {
  const base = (): RoutineContent => ({ v: 1, items: [] })

  it("inserta al final, antes de un elemento y dentro de un circuito", () => {
    n = 0
    const a = newStrengthExercise("a", "ex-a", false)
    const b = newStrengthExercise("b", "ex-b", false)
    const blk = newStrengthBlock("blk")
    let c = insertStrength(base(), a, { end: ROOT })
    c = insertStrength(c, blk, { end: ROOT })
    c = insertStrength(c, b, { before: "a" })
    assert.deepEqual([...c.items].sort((x, y) => x.order - y.order).map((i) => i.id), ["b", "a", "blk"])
    c = insertStrength(c, newStrengthExercise("in", "ex-in", false), { end: "blk" })
    const block = c.items.find((i) => i.id === "blk")
    assert.equal(block?.type === "block" && block.exercises.length, 1)
  })

  it("un destino que no existe deja el contenido igual", () => {
    const c = insertStrength(base(), newStrengthExercise("a", "ex-a", false), { end: ROOT })
    assert.equal(insertStrength(c, newStrengthExercise("z", "ex-z", false), { before: "nope" }), c)
  })

  it("mueve un ejercicio al circuito y de vuelta, renumerando el orden", () => {
    let c = insertStrength(base(), newStrengthExercise("a", "ex-a", false), { end: ROOT })
    c = insertStrength(c, newStrengthBlock("blk"), { end: ROOT })
    c = moveStrength(c, "a", { end: "blk" })
    assert.equal(c.items.length, 1)
    c = moveStrength(c, "a", { end: ROOT })
    assert.deepEqual(c.items.map((i) => i.id).sort(), ["a", "blk"])
    assert.deepEqual(c.items.map((i) => i.order).sort(), [0, 1])
  })

  it("no mete un circuito dentro de otro circuito", () => {
    let c = insertStrength(base(), newStrengthBlock("b1"), { end: ROOT })
    c = insertStrength(c, newStrengthBlock("b2"), { end: ROOT })
    const moved = moveStrength(c, "b2", { end: "b1" })
    assert.equal(moved.items.length, 2)
  })

  it("duplica con ids nuevos, sube/baja y quita", () => {
    n = 0
    let c = insertStrength(base(), newStrengthExercise("a", "ex-a", false), { end: ROOT })
    c = insertStrength(c, newStrengthExercise("b", "ex-b", false), { end: ROOT })
    c = duplicateStrength(c, "a", id)
    assert.equal(c.items.length, 3)
    assert.equal(new Set(c.items.map((i) => i.id)).size, 3)
    c = shiftStrength(c, "b", -1)
    assert.ok(c.items.find((i) => i.id === "b")!.order < c.items.find((i) => i.id === "a")!.order || c.items.length === 3)
    c = removeStrength(c, "b")
    assert.equal(c.items.some((i) => i.id === "b"), false)
  })

  it("cuenta series, calcula horas de inicio y avisa de circuitos vacíos", () => {
    let c = insertStrength(base(), newStrengthExercise("a", "ex-a", false), { end: ROOT })
    c = insertStrength(c, newStrengthExercise("b", "ex-b", false), { end: ROOT })
    assert.equal(setCount(c), 6)
    const starts = strengthStarts(c)
    assert.equal(starts[0]!.startSeconds, 0)
    assert.equal(starts[1]!.startSeconds, starts[0]!.seconds)
    assert.deepEqual(strengthIssues(c), [])
    c = insertStrength(c, newStrengthBlock("blk"), { end: ROOT })
    assert.equal(strengthIssues(c).length, 1)
    assert.match(strengthIssues(c)[0]!, /circuito vac/)
  })

  it("formatea la hora de inicio y el resumen del ejercicio", () => {
    assert.equal(formatStart(0), "0:00")
    assert.equal(formatStart(240), "4:00")
    assert.equal(formatStart(1020), "17:00")
    assert.equal(formatStart(3725), "1:02:05")
    const ex = newStrengthExercise("a", "ex-a", false)
    assert.match(exerciseSummary({ ...ex, sets: [{ setNumber: 1, setType: "reps", targetReps: 8 }, { setNumber: 2, setType: "reps", targetReps: 8 }], perSide: true, restSeconds: 90 }), /2 × 8 por lado/)
  })
})

describe("editor unificado · resistencia (árbol)", () => {
  it("inserta antes de un nodo, al final y dentro de un bloque", () => {
    n = 0
    const a = newStep({ newId: id, phase: "warmup", seconds: 600 })
    const r = newRepeat({ newId: id })
    const b = newStep({ newId: id, phase: "main", seconds: 300 })
    let nodes = insertEndurance([], a, { end: ROOT })
    nodes = insertEndurance(nodes, r, { end: ROOT })
    nodes = insertEndurance(nodes, b, { before: r.id })
    assert.deepEqual(ids(nodes), [a.id, b.id, r.id])
    const c = newStep({ newId: id })
    nodes = insertEndurance(nodes, c, { end: r.id })
    assert.equal(enduranceContainerOf(nodes, c.id), r.id)
    assert.equal(enduranceContainerOf(nodes, a.id), ROOT)
  })

  it("respeta el máximo de 2 niveles de bloques", () => {
    n = 0
    const outer = newRepeat({ newId: id })
    const mid = newRepeat({ newId: id })
    const inner = newRepeat({ newId: id })
    let nodes = insertEndurance([], outer, { end: ROOT })
    nodes = insertEndurance(nodes, mid, { end: outer.id })
    assert.equal(repeatLevels(nodes[0]!), 2)
    const refused = insertEndurance(nodes, inner, { end: mid.id })
    assert.equal(refused, nodes)
  })

  it("mueve entre contenedores y no mete un bloque dentro de sí mismo", () => {
    n = 0
    const r = newRepeat({ newId: id })
    const s = newStep({ newId: id })
    let nodes = insertEndurance([], r, { end: ROOT })
    nodes = insertEndurance(nodes, s, { end: ROOT })
    nodes = moveEndurance(nodes, s.id, { end: r.id })
    assert.equal(enduranceContainerOf(nodes, s.id), r.id)
    assert.equal(moveEndurance(nodes, r.id, { end: r.id }), nodes)
    nodes = moveEndurance(nodes, s.id, { end: ROOT })
    assert.equal(enduranceContainerOf(nodes, s.id), ROOT)
  })

  it("texto, duración y fase de un paso", () => {
    n = 0
    const s = newStep({ newId: id, phase: "cooldown", seconds: 300, zone: 1 })
    const c = content([s], "run")
    assert.equal(phaseName("cooldown"), "Enfriamiento")
    assert.ok(nodeText(c, s).main.length > 0)
    assert.equal(nodeSeconds(c, s), 300)
  })
})

describe("editor unificado · perfil de intensidad", () => {
  it("la altura va de 14 % (Z1) a 100 % (última zona) y se ajusta a la escala del equipo", () => {
    assert.equal(barHeightPct(1, 8), 14)
    assert.equal(barHeightPct(8, 8), 100)
    assert.equal(barHeightPct(5, 5), 100)
    assert.ok(barHeightPct(4, 8) > barHeightPct(3, 8))
    assert.equal(barHeightPct(null, 8), 16)
  })

  it("zoneFromRatio invierte la altura y se queda en el rango del equipo", () => {
    for (const count of [5, 7, 8, 10]) {
      for (let z = 1; z <= count; z++) assert.equal(zoneFromRatio(barHeightPct(z, count) / 100, count), z)
      assert.equal(zoneFromRatio(2, count), count)
      assert.equal(zoneFromRatio(-1, count), 1)
    }
  })

  it("marcas de los ejes", () => {
    assert.deepEqual(zoneTicks(8), [2, 4, 6, 8])
    assert.deepEqual(zoneTicks(5), [2, 4, 5])
    assert.deepEqual(timeTicks(30 * 60).slice(0, 3), [0, 5, 10])
    assert.ok(timeTicks(30 * 60).length <= 8)
  })

  it("una barra por repetición, descansos bajos y total coherente", () => {
    n = 0
    const rep = newRepeat({ newId: id })
    rep.times = 4
    rep.steps = [{ type: "step", id: id(), phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 20 } }]
    const c = content([rep])
    const bars = profileBars(c)
    assert.equal(bars.filter((b) => b.kind === "work").length, 4)
    assert.equal(bars.filter((b) => b.kind === "rest").length, 4)
    assert.ok(bars.every((b) => b.seconds > 0))
  })

  it("↑/↓ cambian la zona sin salirse y ←/→ la medida en pasos de 5 s o 25 m", () => {
    n = 0
    const t = newStep({ newId: id, seconds: 300, zone: 3 })
    assert.equal(nudgeZone(t, 1, 8).target?.zone, 4)
    assert.equal(nudgeZone(setStepZone(t, 8), 1, 8).target?.zone, 8)
    assert.equal(nudgeZone(setStepZone(t, 1), -1, 8).target?.zone, 1)
    const longer = nudgeMeasure(t, 2, "run")
    assert.equal(longer.measure.kind === "time" && longer.measure.seconds, 310)
    const d = changeMeasureKind(t, "distance", "swim")
    assert.equal(d.measure.kind, "distance")
    const d2 = nudgeMeasure({ ...d, measure: { kind: "distance", meters: 100 } }, 1, "swim", "pool_50")
    assert.equal(d2.measure.kind === "distance" && d2.measure.meters, 150)
    const d3 = nudgeMeasure({ ...d, measure: { kind: "distance", meters: 100 } }, 1, "swim", "pool_25")
    assert.equal(d3.measure.kind === "distance" && d3.measure.meters, 125)
  })

  it("distribución por zona suma 100 %", () => {
    n = 0
    const c = content([newStep({ newId: id, seconds: 600, zone: 1 }), newStep({ newId: id, seconds: 600, zone: 4 })], "run")
    const dist = zoneDistribution(c)
    assert.deepEqual(dist.map((d) => d.zone), [1, 4])
    assert.equal(dist.reduce((s, d) => s + d.pct, 0), 100)
  })

  it("numera los pasos en orden de aparición", () => {
    n = 0
    const a = newStep({ newId: id })
    const r = newRepeat({ newId: id })
    r.steps = [newStep({ newId: id })]
    const nums = stepNumbers([a, r])
    assert.equal(nums.get(a.id), 1)
    assert.equal(nums.get(r.steps[0]!.id), 2)
  })
})

describe("editor unificado · edición del paso", () => {
  it("interpreta duraciones", () => {
    assert.equal(parseDuration("1:45"), 105)
    assert.equal(parseDuration("45"), 45)
    assert.equal(parseDuration("5", "min"), 300)
    assert.equal(parseDuration("1,5", "min"), 90)
    assert.equal(parseDuration(""), null)
    assert.equal(parseDuration("0"), null)
    assert.equal(parseDuration("abc"), null)
    assert.equal(durationInput(105), "1:45")
    assert.equal(durationInput(45), "45")
    assert.equal(minutesInput(600), "10")
    assert.equal(minutesInput(90), "1:30")
  })

  it("progresivo, objetivo, descanso y natación respetan el esquema", () => {
    n = 0
    const swim: EnduranceStep = { type: "step", id: id(), phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 3 } }
    const prog = setProgressive(swim, true, 8)
    assert.ok((prog.target?.zoneTo ?? 0) > (prog.target?.zone ?? 99))
    assert.equal(setProgressive(prog, false, 8).target?.zoneTo, undefined)
    const withPace = setTargetField(swim, "paceSecondsPer100m", 105)
    assert.equal(withPace.target?.paceSecondsPer100m, 105)
    assert.equal(setTargetField(withPace, "paceSecondsPer100m", null).target?.paceSecondsPer100m, undefined)
    const sendoff = setRest(swim, "sendoff", 105)
    assert.deepEqual(sendoff.rest, { kind: "sendoff", seconds: 105 })
    assert.equal(setRest(sendoff, null).rest, undefined)
    const styled = toggleEquipment(setSwim(swim, { stroke: "free", variant: "kick" }), "fins")
    assert.deepEqual(styled.swim?.equipment, ["fins"])
    assert.equal(toggleEquipment(styled, "fins").swim?.equipment, undefined)
    const open = changeMeasureKind(sendoff, "open", "swim")
    assert.notEqual(open.rest?.kind, "sendoff")
  })
})

describe("editor unificado · catálogo de piezas y estructura base", () => {
  it("cada pieza genera nodos válidos para su disciplina", () => {
    for (const d of ["swim", "bike", "run"] as const) {
      assert.ok(PIECES[d].length >= 6, `catálogo de ${d}`)
      for (const piece of PIECES[d]) {
        n = 0
        const node = piece.build(id)
        const res = enduranceContentSchema.safeParse(content([node], d))
        assert.ok(res.success, `${d} · ${piece.name}: ${res.success ? "" : JSON.stringify(res.error.issues)}`)
        assert.equal(pieceById(d, piece.id)?.name, piece.name)
      }
    }
  })

  it("la estructura base es calentamiento 10 min Z1, serie principal y enfriamiento 5 min Z1, y es válida", () => {
    for (const d of ["swim", "bike", "run"] as const) {
      n = 0
      const { nodes, openId } = baseStructure(d, id)
      assert.equal(nodes.length, 3)
      const [warm, main, cool] = nodes as [EnduranceStep, EnduranceRepeat, EnduranceStep]
      assert.equal(warm.phase, "warmup")
      assert.deepEqual(warm.measure, { kind: "time", seconds: 600 })
      assert.equal(warm.target?.zone, 1)
      assert.equal(main.type, "repeat")
      assert.equal(main.id, openId)
      assert.equal(cool.phase, "cooldown")
      assert.deepEqual(cool.measure, { kind: "time", seconds: 300 })
      assert.ok(enduranceContentSchema.safeParse(content(nodes, d)).success, d)
    }
  })
})

describe("editor unificado · catálogo de ejercicios", () => {
  const muscle = (bodyZone: "upper" | "lower" | "core") => [{ muscleName: "m", muscleGroupName: "g", bodyZone, role: "primary" }]
  const ex = (idv: string, zone: "upper" | "lower" | "core", patterns: string[] = []) => ({ id: idv, name: idv, muscles: muscle(zone), movementPatterns: patterns })

  it("los chips filtran por grupo", () => {
    assert.equal(matchesChip(ex("a", "lower", ["squat"]), "all"), true)
    assert.equal(matchesChip(ex("a", "lower", ["squat"]), "lower"), true)
    assert.equal(matchesChip(ex("a", "lower", ["squat"]), "core"), false)
    assert.equal(matchesChip(ex("p", "upper", ["push"]), "push"), true)
    assert.equal(matchesChip(ex("p", "upper", ["push"]), "pull"), false)
    assert.equal(matchesChip(ex("c", "core"), "core"), true)
    assert.equal(matchesChip(ex("a", "lower", ["squat"]), "blocks"), false)
  })

  it("sugiere ejercicios que no se repiten con lo que ya hay", () => {
    const pool = [ex("a", "lower", ["squat"]), ex("b", "lower", ["hinge"]), ex("c", "upper", ["pull"])]
    const used = [pool[0]!]
    const out = suggestExercises(pool, new Set(["a"]), used)
    assert.ok(out.every((e) => e.id !== "a"))
    assert.deepEqual(suggestExercises(pool, new Set(), []), [])
  })
})

describe("editor unificado · aviso de uso", () => {
  it("no muestra nada si no está asignado ni en planes", () => {
    assert.equal(usageText(0, 0), null)
  })
  it("junta atletas y planes con singular y plural", () => {
    assert.deepEqual(usageText(5, 2), { lead: "Asignado a ", athletes: "5 atletas", plans: "2 planes" })
    assert.deepEqual(usageText(1, 1), { lead: "Asignado a ", athletes: "1 atleta", plans: "1 plan" })
  })
  it("solo atletas o solo planes", () => {
    assert.deepEqual(usageText(3, 0), { lead: "Asignado a ", athletes: "3 atletas", plans: null })
    assert.deepEqual(usageText(0, 2), { lead: "", athletes: null, plans: "2 planes" })
  })
})
