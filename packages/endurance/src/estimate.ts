import type { EnduranceContent, EnduranceNode, EnduranceStep } from "@atleta/db/schema"
import { DEFAULT_SECONDS_PER_METER } from "./defaults"
import type { AthleteZones, RenderOptions } from "./types"

export type ZoneVolume = { seconds: number; meters: number }

export type EnduranceEstimate = {
  /** Disciplina del contenido (la usa `eco` para elegir el factor). */
  discipline: EnduranceContent["discipline"]
  /** Duración total (trabajo + descansos y salidas). */
  durationSeconds: number
  /** Distancia total (pasos por distancia + pasos por tiempo convertidos con un ritmo). */
  distanceMeters: number
  /** true si algún dato salió de un ritmo por defecto (la duración o la distancia es aproximada). */
  estimated: boolean
  /** Tiempo y distancia de trabajo por zona. Un rango de zonas se reparte en partes iguales. */
  byZone: Record<number, ZoneVolume>
  /** Trabajo sin zona (sin target.zone). */
  unzoned: ZoneVolume
  /** Descansos y recuperaciones (entre repeticiones, entre bloques, salidas). */
  restSeconds: number
  /** Pasos sin medida (`open`): no suman tiempo ni distancia. */
  openSteps: number
}

/** Segundos por metro del paso: el ritmo explícito gana a la zona, y esta al ritmo por defecto. */
function secondsPerMeter(content: EnduranceContent, step: EnduranceStep, zones?: AthleteZones): { spm: number; estimated: boolean } {
  const t = step.target
  const d = content.discipline
  if (d === "swim" && t?.paceSecondsPer100m) return { spm: t.paceSecondsPer100m / 100, estimated: false }
  if (d === "run" && t?.paceSecondsPerKm) return { spm: t.paceSecondsPerKm / 1000, estimated: false }
  if (t?.zone !== undefined && zones) {
    const z = zones.find((x) => x.zone === t.zone)
    const bounds = [z?.paceMin, z?.paceMax].filter((n): n is number => typeof n === "number" && n > 0)
    if (bounds.length) {
      const pace = bounds.reduce((a, b) => a + b, 0) / bounds.length
      return { spm: pace / (d === "swim" ? 100 : 1000), estimated: false }
    }
  }
  return { spm: DEFAULT_SECONDS_PER_METER[d], estimated: true }
}

/** Calcula duración, distancia y volumen por zona. Función pura, sin base de datos. */
export function estimate(content: EnduranceContent, zones?: AthleteZones, _opts?: RenderOptions): EnduranceEstimate {
  const out: EnduranceEstimate = {
    discipline: content.discipline,
    durationSeconds: 0,
    distanceMeters: 0,
    estimated: false,
    byZone: {},
    unzoned: { seconds: 0, meters: 0 },
    restSeconds: 0,
    openSteps: 0,
  }

  const addWork = (step: EnduranceStep, seconds: number, meters: number) => {
    out.durationSeconds += seconds
    out.distanceMeters += meters
    const z = step.target?.zone
    if (z === undefined) {
      out.unzoned.seconds += seconds
      out.unzoned.meters += meters
      return
    }
    const to = Math.max(step.target?.zoneTo ?? z, z)
    const n = to - z + 1
    for (let k = z; k <= to; k++) {
      const v = (out.byZone[k] ??= { seconds: 0, meters: 0 })
      v.seconds += seconds / n
      v.meters += meters / n
    }
  }
  const addRest = (seconds: number) => {
    out.durationSeconds += seconds
    out.restSeconds += seconds
  }

  const visitStep = (step: EnduranceStep, mult: number) => {
    const m = step.measure
    if (m.kind === "open") {
      // Sin medida no suma trabajo, pero el descanso fijo sí cuenta (el sendoff no aplica: el schema lo rechaza)
      out.openSteps += mult
      if (step.rest?.kind === "rest") addRest(step.rest.seconds * mult)
      return
    }
    let work: number
    let meters: number
    if (m.kind === "distance") {
      const { spm, estimated } = secondsPerMeter(content, step, zones)
      if (estimated) out.estimated = true
      meters = m.meters
      work = m.meters * spm
    } else {
      const { spm, estimated } = secondsPerMeter(content, step, zones)
      if (estimated) out.estimated = true
      work = m.seconds
      meters = m.seconds / spm
    }
    // Salida (c/): el reloj incluye nado y descanso. Si el trabajo la excede, no hay descanso.
    let rest = 0
    if (step.rest?.kind === "rest") rest = step.rest.seconds
    else if (step.rest?.kind === "sendoff") rest = Math.max(0, step.rest.seconds - work)
    for (let i = 0; i < mult; i++) addWork(step, work, meters)
    if (rest) addRest(rest * mult)
  }

  const visit = (nodes: EnduranceNode[], mult: number) => {
    for (const node of nodes) {
      if (node.type === "step") {
        visitStep(node, mult)
      } else {
        visit(node.steps, mult * node.times)
        // Descanso entre bloques: entre repeticiones, no después de la última
        if (node.restAfterSeconds) addRest(node.restAfterSeconds * (node.times - 1) * mult)
      }
    }
  }
  visit(content.steps, 1)

  out.durationSeconds = Math.round(out.durationSeconds)
  out.distanceMeters = Math.round(out.distanceMeters)
  for (const v of [out.unzoned, ...Object.values(out.byZone)]) {
    v.seconds = Math.round(v.seconds)
    v.meters = Math.round(v.meters)
  }
  out.restSeconds = Math.round(out.restSeconds)
  return out
}
