import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceContent, EnduranceNode } from "@atleta/db/schema"
import { enduranceContentSchema } from "@atleta/api/endurance-schema"
import { newRepeat, newStep } from "../src/app/(app)/teams/[teamId]/coach/constructor/endurance-logic"
import { ROOT } from "../src/components/workout-editor/flow-logic"
import { allPieces, defaultGroupOf, findNode, flowFacts, insertMany, pieceNodes, reId, suggestPieces, teamPiece, type TeamPieceRow } from "../src/components/workout-editor/piece-logic"

let n = 0
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
const content = (steps: EnduranceNode[], discipline: EnduranceContent["discipline"] = "run"): EnduranceContent => ({ v: 2, format: "endurance", discipline, steps })
const step = (phase: "warmup" | "main" | "cooldown" | "drills", seconds: number, zone: number) => newStep({ newId: id, phase, seconds, zone })
const row = (over: Partial<TeamPieceRow> & { nodes: EnduranceNode[] }): TeamPieceRow => ({ id: id(), name: "Mi pieza", group: "main", uses: 0, ...over })

describe("piezas del equipo", () => {
  it("copia con ids nuevos, recursivo, sin tocar el original", () => {
    const inner = step("main", 60, 5)
    const rep = { ...newRepeat({ newId: id }), times: 4, steps: [inner] }
    const copy = reId([rep], id)[0] as typeof rep
    assert.notEqual(copy.id, rep.id)
    assert.notEqual(copy.steps[0]!.id, inner.id)
    assert.equal(copy.times, 4)
    assert.equal(rep.steps[0]!.id, inner.id)
  })

  it("la pieza del equipo se arma con ids distintos cada vez y resulta en contenido válido", () => {
    const p = teamPiece(row({ nodes: [{ ...newRepeat({ newId: id }), times: 6, steps: [step("main", 90, 5)] }] }), "run")
    const a = pieceNodes(p, id)
    const b = pieceNodes(p, id)
    assert.notEqual(a[0]!.id, b[0]!.id)
    assert.equal(p.teamPieceId !== undefined && p.id.startsWith("team:"), true)
    assert.equal(enduranceContentSchema.safeParse(content([...a, ...b])).success, true)
  })

  it("el grupo por defecto sale de la fase del primer paso", () => {
    assert.equal(defaultGroupOf([step("warmup", 600, 1)]), "warmup")
    assert.equal(defaultGroupOf([step("cooldown", 600, 1)]), "warmup")
    assert.equal(defaultGroupOf([step("drills", 60, 2)]), "drills")
    assert.equal(defaultGroupOf([{ ...newRepeat({ newId: id }), steps: [step("main", 60, 4)] }]), "main")
  })

  it("inserta varias piezas en orden y respeta destino 'antes de'", () => {
    const a = step("main", 60, 3)
    const b = step("main", 60, 3)
    const x = step("warmup", 60, 1)
    const y = step("cooldown", 60, 1)
    const out = insertMany([a, b], [x, y], { before: b.id })
    assert.deepEqual(out.map((s) => s.id), [a.id, x.id, y.id, b.id])
    assert.deepEqual(insertMany([a], [x, y], { end: ROOT }).map((s) => s.id), [a.id, x.id, y.id])
  })

  it("findNode encuentra nodos anidados", () => {
    const inner = step("main", 60, 4)
    const rep = { ...newRepeat({ newId: id }), steps: [inner] }
    assert.equal(findNode([rep], inner.id)?.id, inner.id)
    assert.equal(findNode([rep], "nada"), undefined)
  })
})

describe("sugeridas", () => {
  const pool = (c: EnduranceContent, team: TeamPieceRow[] = []) => allPieces(c.discipline, team.map((r) => teamPiece(r, c.discipline)))

  it("flujo vacío: pide calentamiento y parte principal", () => {
    const c = content([])
    const s = suggestPieces(c, pool(c), 8)
    const reasons = s.map((x) => x.reason)
    assert.ok(reasons.includes("Falta calentamiento"))
    assert.ok(reasons.includes("Falta la parte principal"))
    assert.ok(s.length <= 4)
    assert.equal(s[0]!.reason, "Falta calentamiento")
  })

  it("con calentamiento y principal ya presentes no sugiere otro calentamiento y pide enfriamiento", () => {
    const c = content([step("warmup", 600, 1), step("main", 1800, 3)])
    const s = suggestPieces(c, pool(c), 8)
    assert.ok(!s.some((x) => x.reason === "Falta calentamiento"))
    assert.equal(s[0]!.reason, "Falta enfriamiento")
  })

  it("si lo principal ya es intenso, prefiere lo suave; si todo es suave, propone calidad", () => {
    const hard = content([step("warmup", 600, 1), step("main", 1800, 5), step("cooldown", 300, 1)])
    const soft = content([step("warmup", 600, 1), step("main", 2400, 2), step("cooldown", 300, 1)])
    const mine = row({ name: "Fondo suave", nodes: [step("main", 3600, 2)] })
    const hardS = suggestPieces(hard, pool(hard, [mine]), 8)
    assert.ok(hardS.some((s) => s.piece.name === "Fondo suave" && s.reason.startsWith("Equilibra")))
    const softS = suggestPieces(soft, pool(soft), 8)
    assert.ok(softS.some((s) => s.reason.startsWith("Suma calidad") && s.piece.zone >= 4))
    assert.ok(!softS.some((s) => s.reason.startsWith("Equilibra")))
  })

  it("las piezas del equipo más usadas suben y muestran su motivo", () => {
    const c = content([step("warmup", 600, 1), step("main", 1800, 3), step("cooldown", 300, 1)])
    const popular = row({ name: "Clásica", uses: 12, nodes: [step("main", 600, 3)] })
    const nueva = row({ name: "Nueva", uses: 0, nodes: [step("main", 600, 3)] })
    const s = suggestPieces(c, pool(c, [nueva, popular]), 8)
    const names = s.map((x) => x.piece.name)
    assert.ok(names.indexOf("Clásica") !== -1)
    assert.ok(names.indexOf("Clásica") < (names.indexOf("Nueva") === -1 ? 99 : names.indexOf("Nueva")))
    assert.match(s.find((x) => x.piece.name === "Clásica")!.reason, /Lo usa tu equipo \(12 veces\)/)
  })

  it("no sugiere un calentamiento del equipo si ya hay uno", () => {
    const c = content([step("warmup", 600, 1), step("main", 1800, 3)])
    const wu = row({ name: "Mi calentamiento", group: "warmup", uses: 30, nodes: [step("warmup", 900, 1)] })
    const s = suggestPieces(c, pool(c, [wu]), 8)
    assert.ok(!s.some((x) => x.piece.name === "Mi calentamiento"))
  })

  it("flowFacts mide minutos principales e intensidad", () => {
    const f = flowFacts(content([step("warmup", 600, 1), step("main", 1200, 5), step("main", 1200, 2)]), 8)
    assert.equal(f.phases.has("warmup"), true)
    assert.ok(Math.abs(f.intenseShare - 0.5) < 0.01)
    assert.ok(f.mainSeconds > 0)
  })
})
