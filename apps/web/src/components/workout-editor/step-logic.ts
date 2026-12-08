// Lógica pura de edición de un paso de resistencia (campos de la tarjeta abierta) y de las "piezas" del catálogo
// de resistencia. Sin React; probada con node:test (test/workout-editor-logic.test.ts).

import type { EnduranceContent, EnduranceNode, EnduranceRepeat, EnduranceStep, EnduranceTarget, SwimEquipment, SwimStroke, SwimVariant } from "@atleta/db/schema"
import { newRepeat, newStep } from "@/app/(app)/teams/[teamId]/coach/constructor/endurance-logic"

// ─── Texto ↔ segundos ────────────────────────────────────────────────────────

/** "1:45" → 105 s; "45" → 45 s (o minutos con `bareUnit: "min"`); acepta coma decimal. null si no se entiende o es ≤ 0. */
export function parseDuration(text: string, bareUnit: "s" | "min" = "s"): number | null {
  const t = text.trim().replace(",", ".")
  if (!t) return null
  const clock = /^(\d{1,3}):([0-5]?\d)$/.exec(t)
  if (clock) {
    const s = Number(clock[1]) * 60 + Number(clock[2])
    return s > 0 ? s : null
  }
  const n = Number(t)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round(bareUnit === "min" ? n * 60 : n)
}

/** Segundos como el campo los muestra: "1:45" a partir de un minuto, "45" por debajo. */
export function durationInput(seconds: number): string {
  return seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}` : String(Math.round(seconds))
}

/** Minutos para el campo "Tiempo": entero si es redondo, si no m:ss. */
export function minutesInput(seconds: number): string {
  return seconds % 60 === 0 ? String(seconds / 60) : durationInput(seconds)
}

// ─── Objetivo ────────────────────────────────────────────────────────────────

/** Fija o quita un campo del objetivo; si el objetivo queda vacío se quita. Conserva zona y demás campos. */
export function setTargetField<K extends keyof EnduranceTarget>(step: EnduranceStep, key: K, value: EnduranceTarget[K] | null): EnduranceStep {
  const { target, ...rest } = step
  const next: EnduranceTarget = { ...(target ?? {}) }
  if (value === null || value === undefined) delete next[key]
  else next[key] = value
  return Object.keys(next).length ? { ...rest, target: next } : rest
}

/** Progresivo: un rango de zonas (la zona y la siguiente); al apagarlo se vuelve a una sola zona. */
export function setProgressive(step: EnduranceStep, on: boolean, zoneCount: number): EnduranceStep {
  const zone = step.target?.zone
  if (zone === undefined) return step
  const { target, ...rest } = step
  const { zoneTo: _z, progressive: _p, ...base } = target ?? {}
  if (!on || zone >= zoneCount) return { ...rest, target: base }
  return { ...rest, target: { ...base, zoneTo: zone + 1, progressive: true } }
}

/** Cambia el final del rango progresivo (mayor que la zona inicial). */
export function setProgressiveTo(step: EnduranceStep, zoneTo: number): EnduranceStep {
  const zone = step.target?.zone
  if (zone === undefined || zoneTo <= zone) return step
  return { ...step, target: { ...step.target, zoneTo, progressive: true } }
}

// ─── Medida y descanso ───────────────────────────────────────────────────────

/** Cambia el tipo de medida: pasar a "sin medida" quita la salida c/ (el esquema la rechaza). */
export function changeMeasureKind(step: EnduranceStep, kind: "distance" | "time" | "open", discipline: EnduranceContent["discipline"]): EnduranceStep {
  if (step.measure.kind === kind) return step
  if (kind === "open") {
    const { rest, ...r } = step
    return { ...r, measure: { kind: "open" }, ...(rest?.kind === "rest" ? { rest } : {}) }
  }
  if (kind === "time") return { ...step, measure: { kind: "time", seconds: 600 } }
  return { ...step, measure: { kind: "distance", meters: discipline === "swim" ? 100 : 1000 } }
}

export function setRest(step: EnduranceStep, kind: "rest" | "sendoff" | null, seconds?: number): EnduranceStep {
  const { rest: _r, ...rest } = step
  if (kind === null) return rest
  if (kind === "sendoff" && step.measure.kind === "open") return step
  return { ...rest, rest: { kind, seconds: seconds && seconds > 0 ? seconds : kind === "rest" ? 20 : 120 } }
}

// ─── Natación ────────────────────────────────────────────────────────────────

export const STROKES: { key: SwimStroke; label: string }[] = [
  { key: "free", label: "Libre" }, { key: "back", label: "Dorso" }, { key: "breast", label: "Pecho" },
  { key: "fly", label: "Mariposa" }, { key: "im", label: "Combinado" }, { key: "choice", label: "A elección" },
]
export const VARIANTS: { key: SwimVariant; label: string }[] = [
  { key: "full", label: "Completo" }, { key: "kick", label: "Patada" }, { key: "pull", label: "Pull" }, { key: "drill", label: "Técnica" },
]
export const EQUIPMENT: { key: SwimEquipment; label: string }[] = [
  { key: "pull_buoy", label: "Pull buoy" }, { key: "paddles", label: "Paletas" }, { key: "fins", label: "Aletas" },
  { key: "kickboard", label: "Tabla" }, { key: "snorkel", label: "Snorkel" },
]

/** Cambia estilo, variante o material; si no queda nada, quita el bloque `swim`. */
export function setSwim(step: EnduranceStep, patch: { stroke?: SwimStroke | null; variant?: SwimVariant | null; equipment?: SwimEquipment[] }): EnduranceStep {
  const next = { ...(step.swim ?? {}) }
  if ("stroke" in patch) { if (patch.stroke) next.stroke = patch.stroke; else delete next.stroke }
  if ("variant" in patch) { if (patch.variant) next.variant = patch.variant; else delete next.variant }
  if (patch.equipment) { if (patch.equipment.length) next.equipment = patch.equipment; else delete next.equipment }
  const { swim: _s, ...rest } = step
  return Object.keys(next).length ? { ...rest, swim: next } : rest
}

export function toggleEquipment(step: EnduranceStep, item: SwimEquipment): EnduranceStep {
  const has = step.swim?.equipment ?? []
  return setSwim(step, { equipment: has.includes(item) ? has.filter((e) => e !== item) : [...has, item] })
}

/** Texto libre del paso (notas o etiqueta): vacío lo quita. */
export function setStepText(step: EnduranceStep, key: "notes" | "label", text: string): EnduranceStep {
  const { [key]: _old, ...rest } = step
  return text.trim() ? { ...rest, [key]: text } : rest
}

// ─── Piezas del catálogo de resistencia ──────────────────────────────────────

export type PieceGroup = "warmup" | "main" | "drills"
export type Piece = { id: string; name: string; meta: string; group: PieceGroup; zone: number; build: (newId: () => string) => EnduranceNode }

const step = (newId: () => string, o: Omit<EnduranceStep, "type" | "id">): EnduranceStep => ({ type: "step", id: newId(), ...o })
const repeat = (newId: () => string, o: Omit<EnduranceRepeat, "type" | "id">): EnduranceRepeat => ({ type: "repeat", id: newId(), ...o })

const SWIM: Piece[] = [
  { id: "swim-warm", name: "Calentamiento 400 m", meta: "Suave, Z1", group: "warmup", zone: 1, build: (id) => step(id, { phase: "warmup", measure: { kind: "distance", meters: 400 }, target: { zone: 1 } }) },
  { id: "swim-drills", name: "Técnica 4 × 50 m", meta: "Técnica, aletas", group: "drills", zone: 2, build: (id) => repeat(id, { times: 4, steps: [step(id, { phase: "drills", measure: { kind: "distance", meters: 50 }, target: { zone: 2 }, swim: { variant: "drill", equipment: ["fins"] }, rest: { kind: "rest", seconds: 15 } })] }) },
  { id: "swim-kick", name: "Patada 4 × 50 m", meta: "Con tabla, Z3", group: "drills", zone: 3, build: (id) => repeat(id, { times: 4, steps: [step(id, { phase: "drills", measure: { kind: "distance", meters: 50 }, target: { zone: 3 }, swim: { variant: "kick", equipment: ["kickboard"] }, rest: { kind: "rest", seconds: 15 } })] }) },
  { id: "swim-pull", name: "Pull 4 × 100 m", meta: "Pull buoy, Z3", group: "main", zone: 3, build: (id) => repeat(id, { times: 4, steps: [step(id, { phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 3 }, swim: { variant: "pull", equipment: ["pull_buoy"] }, rest: { kind: "rest", seconds: 20 } })] }) },
  { id: "swim-sets", name: "Series 8 × 100 m", meta: "Z4, salida c/1:45", group: "main", zone: 4, build: (id) => repeat(id, { times: 8, steps: [step(id, { phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4 }, rest: { kind: "sendoff", seconds: 105 } })] }) },
  { id: "swim-speed", name: "Velocidad 8 × 25 m", meta: "Z6, desc. 30 s", group: "main", zone: 6, build: (id) => repeat(id, { times: 8, steps: [step(id, { phase: "main", measure: { kind: "distance", meters: 25 }, target: { zone: 6 }, rest: { kind: "rest", seconds: 30 } })] }) },
  { id: "swim-cool", name: "Enfriamiento 200 m", meta: "Suave, Z1", group: "warmup", zone: 1, build: (id) => step(id, { phase: "cooldown", measure: { kind: "distance", meters: 200 }, target: { zone: 1 } }) },
]
const BIKE: Piece[] = [
  { id: "bike-warm", name: "Calentamiento 15 min", meta: "Z1–Z2 progresivo", group: "warmup", zone: 2, build: (id) => step(id, { phase: "warmup", measure: { kind: "time", seconds: 900 }, target: { zone: 1, zoneTo: 2, progressive: true } }) },
  { id: "bike-cadence", name: "Cadencia 5 × 2 min", meta: "90–100 rpm, Z2", group: "drills", zone: 2, build: (id) => repeat(id, { times: 5, steps: [step(id, { phase: "drills", measure: { kind: "time", seconds: 120 }, target: { zone: 2, cadenceRpm: [90, 100] }, rest: { kind: "rest", seconds: 60 } })] }) },
  { id: "bike-endurance", name: "Base 60 min", meta: "Z2 continuo", group: "main", zone: 2, build: (id) => step(id, { phase: "main", measure: { kind: "time", seconds: 3600 }, target: { zone: 2 } }) },
  { id: "bike-sweet", name: "Sweet spot 3 × 10 min", meta: "Z3, desc. 5 min", group: "main", zone: 3, build: (id) => repeat(id, { times: 3, steps: [step(id, { phase: "main", measure: { kind: "time", seconds: 600 }, target: { zone: 3 }, rest: { kind: "rest", seconds: 300 } })] }) },
  { id: "bike-threshold", name: "Umbral 4 × 8 min", meta: "Z4, desc. 3 min", group: "main", zone: 4, build: (id) => repeat(id, { times: 4, steps: [step(id, { phase: "main", measure: { kind: "time", seconds: 480 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 180 } })] }) },
  { id: "bike-vo2", name: "Potencia 6 × 3 min", meta: "Z5, desc. 3 min", group: "main", zone: 5, build: (id) => repeat(id, { times: 6, steps: [step(id, { phase: "main", measure: { kind: "time", seconds: 180 }, target: { zone: 5 }, rest: { kind: "rest", seconds: 180 } })] }) },
  { id: "bike-cool", name: "Enfriamiento 10 min", meta: "Suave, Z1", group: "warmup", zone: 1, build: (id) => step(id, { phase: "cooldown", measure: { kind: "time", seconds: 600 }, target: { zone: 1 } }) },
]
const RUN: Piece[] = [
  { id: "run-warm", name: "Calentamiento 10 min", meta: "Trote suave, Z1", group: "warmup", zone: 1, build: (id) => step(id, { phase: "warmup", measure: { kind: "time", seconds: 600 }, target: { zone: 1 } }) },
  { id: "run-drills", name: "Técnica de carrera", meta: "6 × 20 s, Z2", group: "drills", zone: 2, build: (id) => repeat(id, { times: 6, steps: [step(id, { phase: "drills", measure: { kind: "time", seconds: 20 }, target: { zone: 2 }, rest: { kind: "rest", seconds: 40 } })] }) },
  { id: "run-easy", name: "Rodaje 40 min", meta: "Z2 continuo", group: "main", zone: 2, build: (id) => step(id, { phase: "main", measure: { kind: "time", seconds: 2400 }, target: { zone: 2 } }) },
  { id: "run-tempo", name: "Tempo 20 min", meta: "Z3–Z4", group: "main", zone: 3, build: (id) => step(id, { phase: "main", measure: { kind: "time", seconds: 1200 }, target: { zone: 3, zoneTo: 4 } }) },
  { id: "run-intervals", name: "Series 6 × 400 m", meta: "Z5, desc. 90 s", group: "main", zone: 5, build: (id) => repeat(id, { times: 6, steps: [step(id, { phase: "main", measure: { kind: "distance", meters: 400 }, target: { zone: 5 }, rest: { kind: "rest", seconds: 90 } })] }) },
  { id: "run-hills", name: "Cuestas 8 × 1 min", meta: "Z5, trote de regreso", group: "main", zone: 5, build: (id) => repeat(id, { times: 8, steps: [step(id, { phase: "main", measure: { kind: "time", seconds: 60 }, target: { zone: 5 } }), step(id, { phase: "recovery", measure: { kind: "time", seconds: 90 }, target: { zone: 1 } })] }) },
  { id: "run-cool", name: "Enfriamiento 5 min", meta: "Trote suave, Z1", group: "warmup", zone: 1, build: (id) => step(id, { phase: "cooldown", measure: { kind: "time", seconds: 300 }, target: { zone: 1 } }) },
]

export const PIECES: Record<EnduranceContent["discipline"], Piece[]> = { swim: SWIM, bike: BIKE, run: RUN }
export const PIECE_GROUPS: { key: PieceGroup | "all"; label: string }[] = [
  { key: "all", label: "Todas" }, { key: "warmup", label: "Calentamiento" }, { key: "main", label: "Principal" }, { key: "drills", label: "Técnica" },
]

export function pieceById(discipline: EnduranceContent["discipline"], id: string): Piece | undefined {
  return PIECES[discipline].find((p) => p.id === id)
}

/** Piezas sugeridas: las que aún no hay en el flujo por fase (calentamiento primero, luego lo principal). */
export function suggestedPieces(content: EnduranceContent): Piece[] {
  const phases = new Set<string>()
  const walk = (nodes: EnduranceNode[]) => nodes.forEach((n) => (n.type === "step" ? phases.add(n.phase) : walk(n.steps)))
  walk(content.steps)
  const out: Piece[] = []
  const pick = (g: PieceGroup, n: number) => out.push(...PIECES[content.discipline].filter((p) => p.group === g).slice(0, n))
  if (!phases.has("warmup")) pick("warmup", 1)
  if (!phases.has("main")) pick("main", 2)
  if (!phases.has("drills") && phases.has("main")) pick("drills", 1)
  return out
}

/** Estructura base (estado vacío): calentamiento 10 min Z1, una serie principal y enfriamiento 5 min Z1. Devuelve también el id de la serie principal (se abre). */
export function baseStructure(discipline: EnduranceContent["discipline"], newId: () => string): { nodes: EnduranceNode[]; openId: string } {
  const warm = newStep({ newId, phase: "warmup", seconds: 600, zone: 1 })
  const cool = newStep({ newId, phase: "cooldown", seconds: 300, zone: 1 })
  const main = newRepeat({ newId })
  if (discipline === "swim") {
    main.times = 8
    main.steps = [step(newId, { phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 20 } })]
  } else if (discipline === "run") {
    main.times = 5
    main.steps = [step(newId, { phase: "main", measure: { kind: "time", seconds: 240 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 120 } })]
  } else {
    main.times = 4
    main.steps = [step(newId, { phase: "main", measure: { kind: "time", seconds: 480 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 180 } })]
  }
  return { nodes: [warm, main, cool], openId: main.id }
}
