// Piezas del equipo y sugerencias del catálogo de resistencia. Sin React; probada con node:test
// (test/piece-logic.test.ts).
//
//  - Una pieza del equipo es una copia de uno o más nodos (pasos o bloques) que un coach guardó. Al agregarla al
//    entrenamiento se copia con ids nuevos: pieza y entrenamiento nunca se afectan entre sí.
//  - Las sugeridas ordenan TODO el catálogo (de fábrica + del equipo) según lo que ya hay en el flujo: la fase que
//    falta, el equilibrio de intensidad y lo que más usa el equipo.

import type { EnduranceContent, EnduranceNode, EnduranceStep } from "@atleta/db/schema"
import { nodeSeconds, nodeText, nodeZone, type DropTarget, insertEndurance } from "./flow-logic"
import { PIECES, type Piece, type PieceGroup } from "./step-logic"

/** Fila de `endurancePieces.list`. */
export type TeamPieceRow = { id: string; name: string; group: string; nodes: EnduranceNode[]; uses: number }

const GROUPS: readonly PieceGroup[] = ["warmup", "main", "drills"]
export const asPieceGroup = (g: string): PieceGroup => (GROUPS.includes(g as PieceGroup) ? (g as PieceGroup) : "main")

/** Copia de los nodos con ids nuevos (recursiva). */
export function reId(nodes: EnduranceNode[], newId: () => string): EnduranceNode[] {
  return nodes.map((n): EnduranceNode => (n.type === "repeat" ? { ...n, id: newId(), steps: reId(n.steps, newId) as typeof n.steps } : { ...n, id: newId() }))
}

/** Busca un nodo por id en cualquier nivel. */
export function findNode(nodes: EnduranceNode[], id: string): EnduranceNode | undefined {
  for (const n of nodes) {
    if (n.id === id) return n
    if (n.type === "repeat") { const r = findNode(n.steps, id); if (r) return r }
  }
  return undefined
}

type Step = EnduranceStep
const stepsOf = (nodes: EnduranceNode[]): Step[] => nodes.flatMap((n): Step[] => (n.type === "step" ? [n] : stepsOf(n.steps)))

/** Fases que tocan los nodos. */
export function phasesOf(nodes: EnduranceNode[]): Set<Step["phase"]> {
  return new Set(stepsOf(nodes).map((s) => s.phase))
}

/** Fase con la que se clasifica una pieza al guardarla: la del primer paso (cooldown cuenta como calentamiento). */
export function defaultGroupOf(nodes: EnduranceNode[]): PieceGroup {
  const phase = stepsOf(nodes)[0]?.phase
  if (phase === "warmup" || phase === "cooldown") return "warmup"
  if (phase === "drills") return "drills"
  return "main"
}

const meanZone = (nodes: EnduranceNode[]): number => {
  const zs = nodes.map(nodeZone).filter((z): z is number => z !== null)
  return zs.length ? Math.round(zs.reduce((a, z) => a + z, 0) / zs.length) : 2
}

/** Convierte una fila del equipo en una pieza del catálogo (misma forma que las de fábrica). */
export function teamPiece(row: TeamPieceRow, discipline: EnduranceContent["discipline"]): Piece {
  const probe: EnduranceContent = { v: 2, format: "endurance", discipline, steps: [] }
  const first = row.nodes[0]
  const meta = first ? [nodeText(probe, first).main, row.nodes.length > 1 ? `+${row.nodes.length - 1} más` : null].filter(Boolean).join(" ") : ""
  return {
    id: `team:${row.id}`,
    teamPieceId: row.id,
    name: row.name,
    meta,
    group: asPieceGroup(row.group),
    zone: meanZone(row.nodes),
    uses: row.uses,
    build: (newId) => reId([row.nodes[0]!], newId)[0]!,
    buildMany: (newId) => reId(row.nodes, newId),
  }
}

/** Nodos que se agregan al usar la pieza (todos, con ids nuevos). */
export const pieceNodes = (p: Piece, newId: () => string): EnduranceNode[] => (p.buildMany ? p.buildMany(newId) : [p.build(newId)])

/** Inserta varios nodos en orden en el destino. Si alguno no cabe (anidación), devuelve la lista sin cambios. */
export function insertMany(steps: EnduranceNode[], nodes: EnduranceNode[], target: DropTarget): EnduranceNode[] {
  let cur = steps
  for (const n of nodes) {
    const next = insertEndurance(cur, n, target)
    if (next === cur) return steps
    cur = next
  }
  return cur
}

/** Todo el catálogo de la disciplina: primero lo del equipo (lo suyo manda), luego el de fábrica. */
export const allPieces = (discipline: EnduranceContent["discipline"], team: Piece[]): Piece[] => [...team, ...PIECES[discipline]]

// ─── Sugeridas ───────────────────────────────────────────────────────────────

export const MAX_SUGGESTED = 4
/** Fracción de la zona máxima desde la que un paso cuenta como intenso. */
const INTENSE_FROM = 0.6

export type Suggestion = { piece: Piece; reason: string; score: number }

type Facts = { phases: Set<Step["phase"]>; mainSeconds: number; intenseShare: number }

/** Qué hay ya en el flujo: fases presentes, minutos de lo principal y qué parte de eso es intensa. */
export function flowFacts(content: EnduranceContent, zoneCount: number): Facts {
  const phases = phasesOf(content.steps)
  let main = 0
  let intense = 0
  for (const n of content.steps) {
    const mainSteps = stepsOf([n]).filter((s) => s.phase === "main")
    if (mainSteps.length === 0) continue
    const secs = nodeSeconds(content, n)
    main += secs
    const z = nodeZone(n)
    if (z !== null && z >= Math.max(3, Math.ceil(zoneCount * INTENSE_FROM))) intense += secs
  }
  return { phases, mainSeconds: main, intenseShare: main > 0 ? intense / main : 0 }
}

/** Fase "dominante" de una pieza para decidir si cubre algo que falta. */
export function piecePhase(p: Piece): Step["phase"] {
  const nodes = pieceNodes(p, () => "x")
  return stepsOf(nodes)[0]?.phase ?? "main"
}

/**
 * Sugeridas: cada pieza del catálogo recibe puntos por cubrir lo que falta (calentamiento, parte principal,
 * enfriamiento), por equilibrar la intensidad y por lo que el equipo usa; las que repiten una fase ya cubierta
 * pierden puntos. Devuelve hasta {@link MAX_SUGGESTED}, de mayor a menor, cada una con su motivo.
 */
export function suggestPieces(content: EnduranceContent, pool: Piece[], zoneCount: number): Suggestion[] {
  const f = flowFacts(content, zoneCount)
  const hasMain = f.phases.has("main")
  const scored = pool.map((piece, order): Suggestion & { order: number } => {
    const phase = piecePhase(piece)
    let score = 0
    let reason = ""
    const why = (s: number, r: string) => { score += s; if (!reason || s >= 30) reason = r }
    if (phase === "warmup") f.phases.has("warmup") ? (score -= 40) : why(50, "Falta calentamiento")
    else if (phase === "cooldown") f.phases.has("cooldown") ? (score -= 40) : hasMain ? why(35, "Falta enfriamiento") : (score -= 20)
    else if (phase === "drills") f.phases.has("drills") ? (score -= 10) : hasMain ? why(15, "Añade técnica") : (score -= 10)
    else if (phase === "main") {
      if (!hasMain) why(40, "Falta la parte principal")
      else if (f.mainSeconds < 20 * 60) why(12, "Alarga la parte principal")
      if (hasMain && f.intenseShare > 0.5 && piece.zone <= 2) why(14, "Equilibra: ya hay mucha intensidad")
      else if (hasMain && f.intenseShare > 0.5 && piece.zone >= 4) score -= 15
      else if (hasMain && f.intenseShare < 0.2 && f.mainSeconds >= 20 * 60 && piece.zone >= 4) why(14, "Suma calidad: casi todo es suave")
    }
    if (piece.teamPieceId) {
      score += 8
      const uses = piece.uses ?? 0
      if (uses > 0) { score += Math.min(uses, 20) * 1.5; if (score > 0 && !reason) reason = `Lo usa tu equipo (${uses} ${uses === 1 ? "vez" : "veces"})` }
      if (!reason && score > 0) reason = "De tu equipo"
    }
    return { piece, reason, score, order }
  })
  return scored
    .filter((s) => s.score > 0 && s.reason)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, MAX_SUGGESTED)
    .map(({ piece, reason, score }) => ({ piece, reason, score }))
}
