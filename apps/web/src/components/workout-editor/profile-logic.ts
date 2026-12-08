// Lógica pura del perfil de intensidad (docs/diseno/editor-entrenamientos.md §5): barras por repetición con su
// duración estimada, altura según la zona, edición directa (arrastrar la zona o la duración) y ejes.

import type { EnduranceContent, EnduranceNode, EnduranceStep } from "@atleta/db/schema"
import { estimate } from "@atleta/endurance"
import { setZone } from "@/app/(app)/teams/[teamId]/coach/constructor/endurance-logic"

/** Duración que se dibuja para un paso sin medida (la barra va rayada: es aproximada). */
export const OPEN_STEP_SECONDS = 300
/** Alto de las barras de descanso, en % del área de la gráfica. */
export const REST_BAR_PCT = 6
/** Alto de una barra sin zona. */
export const NO_ZONE_BAR_PCT = 16

export type ProfileBar = {
  /** Clave única de la barra (paso + repetición). */
  key: string
  /** Paso al que pertenece (las repeticiones de un bloque comparten el id del paso). */
  stepId: string
  kind: "work" | "rest"
  seconds: number
  zone: number | null
  /** true si la duración es una aproximación (paso sin medida). */
  approx: boolean
  /** "Paso 3" (número del paso en el orden del flujo), para la etiqueta accesible. */
  stepNumber: number
}

/** Pasos del flujo en orden, con su número (1…), sin expandir repeticiones. */
export function stepNumbers(nodes: EnduranceNode[]): Map<string, number> {
  const out = new Map<string, number>()
  const walk = (list: EnduranceNode[]) => list.forEach((n) => { if (n.type === "step") out.set(n.id, out.size + 1); else walk(n.steps) })
  walk(nodes)
  return out
}

/** Segundos de trabajo de un paso (por tiempo, o por distancia con el ritmo por defecto); sin medida, la duración estimada. */
export function stepWorkSeconds(content: EnduranceContent, step: EnduranceStep): { seconds: number; approx: boolean } {
  if (step.measure.kind === "open") return { seconds: OPEN_STEP_SECONDS, approx: true }
  if (step.measure.kind === "time") return { seconds: step.measure.seconds, approx: false }
  const { rest: _r, ...noRest } = step
  return { seconds: Math.max(1, estimate({ ...content, steps: [noRest as EnduranceStep] }).durationSeconds), approx: false }
}

/** Descanso que sigue a una repetición del paso (fijo, o lo que falta para la salida c/). */
export function stepRestSeconds(step: EnduranceStep, workSeconds: number): number {
  if (!step.rest) return 0
  return step.rest.kind === "rest" ? step.rest.seconds : Math.max(0, step.rest.seconds - workSeconds)
}

/** Barras del perfil: una por repetición de cada paso, con barras bajas grises para los descansos. */
export function profileBars(content: EnduranceContent): ProfileBar[] {
  const numbers = stepNumbers(content.steps)
  const out: ProfileBar[] = []
  const visit = (nodes: EnduranceNode[], path: string) => {
    for (const n of nodes) {
      if (n.type === "step") {
        const w = stepWorkSeconds(content, n)
        const number = numbers.get(n.id) ?? 0
        out.push({ key: `${path}${n.id}:w`, stepId: n.id, kind: "work", seconds: w.seconds, zone: n.target?.zone ?? null, approx: w.approx, stepNumber: number })
        const rest = stepRestSeconds(n, w.seconds)
        if (rest > 0) out.push({ key: `${path}${n.id}:r`, stepId: n.id, kind: "rest", seconds: rest, zone: null, approx: false, stepNumber: number })
      } else {
        for (let i = 0; i < n.times; i++) {
          visit(n.steps, `${path}${n.id}#${i}/`)
          if (n.restAfterSeconds && i < n.times - 1) {
            const first = firstStepId(n)
            out.push({ key: `${path}${n.id}#${i}:gap`, stepId: first ?? n.id, kind: "rest", seconds: n.restAfterSeconds, zone: null, approx: false, stepNumber: numbers.get(first ?? "") ?? 0 })
          }
        }
      }
    }
  }
  visit(content.steps, "")
  return out
}

function firstStepId(n: EnduranceNode): string | null {
  if (n.type === "step") return n.id
  for (const c of n.steps) {
    const id = firstStepId(c)
    if (id) return id
  }
  return null
}

/** Alto de una barra (% del área): de 14 % en la zona 1 a 100 % en la zona más alta del equipo. */
export function barHeightPct(zone: number | null, zoneCount: number): number {
  if (zone === null) return NO_ZONE_BAR_PCT
  const top = Math.max(2, zoneCount)
  const z = Math.min(top, Math.max(1, zone))
  return Math.round((14 + ((z - 1) / (top - 1)) * 86) * 10) / 10
}

/** Zona que corresponde a una altura (0 = abajo, 1 = arriba) al arrastrar el borde superior. */
export function zoneFromRatio(ratio: number, zoneCount: number): number {
  const top = Math.max(2, zoneCount)
  const pct = Math.min(1, Math.max(0, ratio)) * 100
  return Math.min(top, Math.max(1, Math.round(1 + ((pct - 14) / 86) * (top - 1))))
}

/** Marcas del eje de zonas (Z2, Z4, Z6…): una de cada dos, y siempre la última. */
export function zoneTicks(zoneCount: number): number[] {
  const out: number[] = []
  for (let z = 2; z <= zoneCount; z += 2) out.push(z)
  if (!out.includes(zoneCount)) out.push(zoneCount)
  return out
}

/** Marcas del eje de tiempo en minutos (0, 10, 20…), con un paso que deja 3 a 6 marcas. */
export function timeTicks(totalSeconds: number): number[] {
  const minutes = totalSeconds / 60
  const steps = [1, 2, 5, 10, 15, 20, 30, 60, 120]
  const step = steps.find((s) => minutes / s <= 6) ?? 120
  const out: number[] = []
  for (let m = 0; m <= minutes + 0.001; m += step) out.push(m)
  return out
}

/** Cambia la zona de un paso en `delta` zonas (↑/↓ o arrastre), dentro de 1…zoneCount. Sin zona, arranca de la mitad. */
export function nudgeZone(step: EnduranceStep, delta: number, zoneCount: number): EnduranceStep {
  const current = step.target?.zone ?? Math.ceil(zoneCount / 2)
  const next = Math.min(zoneCount, Math.max(1, current + delta))
  return setStepZone(step, next)
}

/** Fija la zona conservando el resto del objetivo; un rango (zoneTo) se recorre junto para mantener su amplitud. */
export function setStepZone(step: EnduranceStep, zone: number): EnduranceStep {
  const t = step.target
  const span = t?.zoneTo !== undefined && t.zone !== undefined ? t.zoneTo - t.zone : 0
  return setZone(step, zone, span > 0 ? zone + span : null)
}

/** Unidad de ajuste de la duración o la distancia al arrastrar el borde derecho: 5 s, o 25 m (50 m en alberca de 50). */
export function measureUnit(step: EnduranceStep, discipline: EnduranceContent["discipline"], environment?: EnduranceContent["environment"]): number {
  if (step.measure.kind === "time") return 5
  if (discipline === "swim") return environment === "pool_50" ? 50 : 25
  return 25
}

/** Suma `units` unidades a la duración o la distancia del paso (mínimo una unidad). Sin medida no cambia. */
export function nudgeMeasure(step: EnduranceStep, units: number, discipline: EnduranceContent["discipline"], environment?: EnduranceContent["environment"]): EnduranceStep {
  const u = measureUnit(step, discipline, environment)
  const m = step.measure
  if (m.kind === "time") return { ...step, measure: { kind: "time", seconds: Math.max(u, snap(m.seconds + units * u, u)) } }
  if (m.kind === "distance") return { ...step, measure: { kind: "distance", meters: Math.max(u, snap(m.meters + units * u, u)) } }
  return step
}

const snap = (v: number, unit: number) => Math.round(v / unit) * unit

/** Reparto del tiempo de trabajo por zona, en % (suma 100), de la zona menor a la mayor; vacío si no hay trabajo en zonas. */
export function zoneDistribution(content: EnduranceContent): { zone: number; seconds: number; pct: number }[] {
  const e = estimate(content)
  const rows = Object.entries(e.byZone).map(([z, v]) => ({ zone: Number(z), seconds: v.seconds })).filter((r) => r.seconds > 0).sort((a, b) => a.zone - b.zone)
  const total = rows.reduce((s, r) => s + r.seconds, 0)
  if (total <= 0) return []
  return rows.map((r) => ({ ...r, pct: Math.round((r.seconds / total) * 100) }))
}

/** Etiqueta accesible de una barra: "Paso 3 · 100 m · Z4". */
export function barLabel(step: EnduranceStep | undefined, bar: ProfileBar): string {
  if (bar.kind === "rest") return `Paso ${bar.stepNumber} · descanso`
  const m = step?.measure
  const size = m?.kind === "distance" ? `${m.meters} m` : m?.kind === "time" ? `${Math.round(m.seconds / 60 * 10) / 10} min` : "sin medida"
  return `Paso ${bar.stepNumber} · ${size}${bar.zone !== null ? ` · Z${bar.zone}` : ""}`
}
