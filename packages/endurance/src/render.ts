// Texto de una sesión en la notación de docs/multideporte/notacion.md §3.
import type { EnduranceContent, EnduranceNode, EnduranceStep, EnduranceTarget } from "@atleta/db/schema"
import type { AthleteZone, AthleteZones, RenderOptions } from "./types"

const STROKES = { free: "", back: "dorso", breast: "pecho", fly: "mariposa", im: "combinado", choice: "a elección" } as const
const VARIANTS = { full: "", kick: "patada", pull: "pull", drill: "técnica" } as const
const EQUIPMENT = { pull_buoy: "pull buoy", paddles: "paletas", fins: "aletas", kickboard: "tabla", snorkel: "snorkel" } as const

const SEP = " · "

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${Number((meters / 1000).toFixed(2))} km`
}

/** `15 min`, `4 min 30 s`, `20 s`. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.round(totalSeconds)
  const min = Math.floor(s / 60)
  const sec = s % 60
  if (min === 0) return `${sec} s`
  return sec === 0 ? `${min} min` : `${min} min ${sec} s`
}

/** `m:ss`, para ritmos y salidas (`4:30`, `1:45`). */
export function formatClock(totalSeconds: number): string {
  const s = Math.round(totalSeconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

const range = (a?: number, b?: number): string | null => {
  if (a === undefined && b === undefined) return null
  if (a === undefined || b === undefined || a === b) return String(a ?? b)
  return `${a}–${b}`
}

/** Rango de una zona del atleta según la disciplina: natación ritmo, ciclismo potencia, carrera FC; con respaldo en FC. */
function zoneRange(discipline: EnduranceContent["discipline"], z: AthleteZone): string | null {
  const hr = () => {
    const r = range(z.hrMin, z.hrMax)
    return r ? `${r} lpm` : null
  }
  const pace = () => {
    if (z.paceMin === undefined && z.paceMax === undefined) return null
    const fast = z.paceMin ?? z.paceMax!
    const slow = z.paceMax ?? z.paceMin!
    const a = formatClock(fast)
    const unit = discipline === "swim" ? "/100 m" : "/km"
    return fast === slow ? `${a}${unit}` : `${a}–${formatClock(slow)}${unit}`
  }
  const power = () => {
    const r = range(z.powerMin, z.powerMax)
    return r ? `${r} W` : null
  }
  if (discipline === "swim") return pace() ?? hr()
  if (discipline === "bike") return power() ?? hr()
  return hr() ?? pace()
}

function renderZone(discipline: EnduranceContent["discipline"], t: EnduranceTarget, zones: AthleteZones | undefined, translate: boolean): string {
  const z = t.zone!
  const to = t.zoneTo
  const label = to !== undefined ? `Z${z}–Z${to}` : `Z${z}`
  const text = t.progressive ? `progresivo ${label}` : label
  if (!translate || !zones) return text
  const lo = zones.find((x) => x.zone === z)
  const hi = to !== undefined ? zones.find((x) => x.zone === to) : lo
  if (!lo || !hi) return text
  const r = to === undefined ? zoneRange(discipline, lo) : zoneRangeAcross(discipline, lo, hi)
  return r ? `${text} (${r})` : text
}

// Rango que cubre de la zona inicial a la final (usa los extremos más amplios que existan)
function zoneRangeAcross(discipline: EnduranceContent["discipline"], lo: AthleteZone, hi: AthleteZone): string | null {
  const merged: AthleteZone = {
    zone: lo.zone,
    hrMin: lo.hrMin, hrMax: hi.hrMax,
    paceMin: hi.paceMin, paceMax: lo.paceMax,
    powerMin: lo.powerMin, powerMax: hi.powerMax,
  }
  return zoneRange(discipline, merged)
}

function renderTarget(discipline: EnduranceContent["discipline"], t: EnduranceTarget | undefined, zones?: AthleteZones, opts?: RenderOptions): string[] {
  if (!t) return []
  const parts: string[] = []
  // El valor explícito (ritmo o potencia) gana a la zona: la zona se muestra sin traducir al rango
  const explicit =
    (discipline === "swim" && t.paceSecondsPer100m !== undefined) ||
    (discipline === "run" && t.paceSecondsPerKm !== undefined) ||
    (discipline === "bike" && t.powerPctFtp !== undefined)
  if (t.zone !== undefined) parts.push(renderZone(discipline, t, zones, !explicit))
  if (t.paceSecondsPerKm !== undefined) parts.push(`${formatClock(t.paceSecondsPerKm)}/km`)
  if (t.paceSecondsPer100m !== undefined) parts.push(`${formatClock(t.paceSecondsPer100m)}/100 m`)
  if (t.powerPctFtp !== undefined) {
    // D22: con el FTP del atleta se muestra también la potencia en W
    const ftp = opts?.ftp
    parts.push(ftp !== undefined && ftp > 0 ? `${t.powerPctFtp} % FTP (≈ ${Math.round((t.powerPctFtp * ftp) / 100)} W)` : `${t.powerPctFtp} % FTP`)
  }
  if (t.cadenceRpm) parts.push(t.cadenceRpm[0] === t.cadenceRpm[1] ? `${t.cadenceRpm[0]} rpm` : `${t.cadenceRpm[0]}–${t.cadenceRpm[1]} rpm`)
  if (t.rpe !== undefined) parts.push(`RPE ${t.rpe}`)
  return parts
}

export function renderStep(content: EnduranceContent, step: EnduranceStep, zones?: AthleteZones, opts?: RenderOptions): string {
  const m = step.measure
  const head: string[] = []
  head.push(m.kind === "distance" ? formatDistance(m.meters) : m.kind === "time" ? formatDuration(m.seconds) : "libre")
  if (step.swim) {
    const stroke = step.swim.stroke ? STROKES[step.swim.stroke] : ""
    const variant = step.swim.variant ? VARIANTS[step.swim.variant] : ""
    if (stroke) head.push(stroke)
    if (variant) head.push(variant)
  }
  head.push(...renderTarget(content.discipline, step.target, zones, opts))
  const parts = [head.join(" ")]
  if (step.swim?.equipment?.length) parts.push(step.swim.equipment.map((e) => EQUIPMENT[e]).join(", "))
  if (step.rest) parts.push(step.rest.kind === "rest" ? `desc. ${formatDuration(step.rest.seconds)}` : `c/${formatClock(step.rest.seconds)}`)
  const text = parts.join(SEP)
  return step.label ? `${step.label}: ${text}` : text
}

function renderNode(content: EnduranceContent, node: EnduranceNode, zones?: AthleteZones, opts?: RenderOptions): string {
  if (node.type === "step") return renderStep(content, node, zones, opts)
  const only = node.steps.length === 1 ? node.steps[0] : undefined
  const body = only?.type === "step" ? renderStep(content, only, zones, opts) : `(${node.steps.map((n) => renderNode(content, n, zones, opts)).join(" + ")})`
  const parts = [`${node.times} × ${body}`]
  if (node.restAfterSeconds) parts.push(`desc. entre series ${formatDuration(node.restAfterSeconds)}`)
  const text = parts.join(SEP)
  return node.label ? `${node.label}: ${text}` : text
}

/** Una línea de texto por cada paso o bloque de primer nivel. Función pura. */
export function render(content: EnduranceContent, zones?: AthleteZones, opts?: RenderOptions): string[] {
  return content.steps.map((n) => renderNode(content, n, zones, opts))
}
