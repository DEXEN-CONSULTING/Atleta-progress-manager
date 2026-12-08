"use client"

// Perfil de intensidad editable (docs/diseno/editor-entrenamientos.md §5). Se dibuja con HTML (flex con % de ancho),
// no con canvas, para que cada barra sea un <button> accesible. Cada repetición de un paso es una barra: ancho
// proporcional a su duración, alto según la zona. Tocar una barra abre su paso en el flujo; en la barra del paso
// abierto se arrastra el borde superior (zona) o el derecho (duración o distancia); con teclado, ↑/↓ y ←/→.

import { MenuButton } from "@/components/coach-ui/menu"
import { zoneColorVar } from "@/components/coach-ui/logic"
import { environmentOptions } from "@/app/(app)/teams/[teamId]/coach/constructor/endurance-logic"
import { contentTotals } from "@/app/(app)/teams/[teamId]/coach/constructor/endurance-logic"
import { environmentLabel, formatKm } from "@/lib/endurance-format"
import type { EnduranceContent, EnduranceNode, EnduranceStep } from "@atleta/db/schema"
import { formatDuration } from "@atleta/endurance"
import { ChevronDownIcon } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { asZoneCount } from "./catalog"
import {
  barHeightPct, barLabel, nudgeMeasure, nudgeZone, profileBars, setStepZone, stepNumbers, timeTicks, zoneDistribution, zoneFromRatio, zoneTicks, type ProfileBar,
} from "./profile-logic"

const findStep = (nodes: EnduranceNode[], id: string): EnduranceStep | undefined => {
  for (const n of nodes) {
    if (n.type === "step") { if (n.id === id) return n }
    else { const r = findStep(n.steps, id); if (r) return r }
  }
  return undefined
}

/** Ids de los pasos que cubre la selección: el paso abierto, o todos los de un bloque abierto. */
export function selectedStepIds(content: EnduranceContent, openId: string | null): Set<string> {
  const out = new Set<string>()
  if (!openId) return out
  const walk = (nodes: EnduranceNode[], inside: boolean) => {
    for (const n of nodes) {
      const here = inside || n.id === openId
      if (n.type === "step") { if (here) out.add(n.id) } else walk(n.steps, here)
    }
  }
  walk(content.steps, false)
  return out
}

export function EnduranceProfile({ content, zoneCount, openId, onSelect, onChangeStep, onEnvironment, readOnly, compact }: {
  content: EnduranceContent
  zoneCount: number
  openId: string | null
  /** Sin `onSelect` (vista previa) las barras no son botones: solo tooltip. */
  onSelect?: (stepId: string) => void
  onChangeStep: (stepId: string, fn: (s: EnduranceStep) => EnduranceStep) => void
  onEnvironment: (env: EnduranceContent["environment"] | null) => void
  readOnly: boolean
  compact: boolean
}) {
  const bars = useMemo(() => profileBars(content), [content])
  const totals = useMemo(() => contentTotals(content), [content])
  const dist = useMemo(() => zoneDistribution(content), [content])
  const selected = useMemo(() => selectedStepIds(content, openId), [content, openId])
  const total = bars.reduce((s, b) => s + b.seconds, 0)
  const count = asZoneCount(zoneCount)
  const plot = useRef<HTMLDivElement>(null)
  const [flag, setFlag] = useState<{ zone: number; stepId: string } | null>(null)
  const numbers = useMemo(() => stepNumbers(content.steps), [content])
  void numbers
  const envs = environmentOptions(content.discipline)
  const hasSel = selected.size > 0

  const startZoneDrag = (e: React.PointerEvent, stepId: string) => {
    if (readOnly) return
    e.preventDefault(); e.stopPropagation()
    const el = plot.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const zone = zoneFromRatio((rect.bottom - ev.clientY) / rect.height, zoneCount)
      setFlag({ zone, stepId })
      onChangeStep(stepId, (s) => (s.target?.zone === zone ? s : setStepZone(s, zone)))
    }
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setFlag(null) }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  const startMeasureDrag = (e: React.PointerEvent, bar: ProfileBar) => {
    if (readOnly) return
    e.preventDefault(); e.stopPropagation()
    const el = plot.current
    const step = findStep(content.steps, bar.stepId)
    if (!el || !step || step.measure.kind === "open") return
    const rect = el.getBoundingClientRect()
    const pxPerSecond = rect.width / Math.max(1, total)
    const x0 = e.clientX
    const mps = step.measure.kind === "distance" ? step.measure.meters / Math.max(1, bar.seconds) : 1 // metros por segundo (solo distancia)
    const base = step
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const dSeconds = (ev.clientX - x0) / pxPerSecond
      const unit = base.measure.kind === "time" ? 5 : content.discipline === "swim" ? (content.environment === "pool_50" ? 50 : 25) : 25
      const delta = base.measure.kind === "time" ? dSeconds : dSeconds * mps
      const units = Math.round(delta / unit)
      onChangeStep(bar.stepId, () => nudgeMeasure(base, units, content.discipline, content.environment))
    }
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up) }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  const onKey = (e: React.KeyboardEvent, bar: ProfileBar) => {
    if (readOnly || bar.kind !== "work") return
    const step = findStep(content.steps, bar.stepId)
    if (!step) return
    const map: Record<string, () => EnduranceStep> = {
      ArrowUp: () => nudgeZone(step, 1, zoneCount),
      ArrowDown: () => nudgeZone(step, -1, zoneCount),
      ArrowRight: () => nudgeMeasure(step, 1, content.discipline, content.environment),
      ArrowLeft: () => nudgeMeasure(step, -1, content.discipline, content.environment),
    }
    const fn = map[e.key]
    if (!fn) return
    e.preventDefault()
    onChangeStep(bar.stepId, fn)
  }

  const empty = bars.length === 0
  const height = compact ? 110 : 150
  const ticks = timeTicks(total)

  return (
    <section className="we-profile" aria-label="Perfil de intensidad">
      <div className="we-prof-top">
        <dl className="we-stats">
          <div><dt>Duración</dt><dd>{totals.durationSeconds > 0 ? `${totals.estimated ? "≈ " : ""}${Math.max(1, Math.round(totals.durationSeconds / 60))} min` : "—"}</dd></div>
          <div><dt>Distancia</dt><dd>{totals.distanceMeters > 0 ? `${totals.estimated ? "≈ " : ""}${formatKm(totals.distanceMeters)}` : "—"}</dd></div>
          <div><dt>Ambiente</dt>
            <dd>
              {readOnly ? (environmentLabel(content.environment, content.discipline) ?? "Sin indicar") : <MenuButton label="Ambiente" className="we-pill-btn" disabled={readOnly} items={[
                { label: "Sin indicar", checked: !content.environment, onSelect: () => onEnvironment(null) },
                ...envs.map((o) => ({ label: environmentLabel(o.key, content.discipline) ?? o.label, checked: content.environment === o.key, onSelect: () => onEnvironment(o.key as EnduranceContent["environment"]) })),
              ]}>
                {environmentLabel(content.environment, content.discipline) ?? "Sin indicar"}<ChevronDownIcon aria-hidden />
              </MenuButton>}
            </dd>
          </div>
        </dl>
        {!compact && !readOnly && !empty && <p className="we-help">Toca una barra para editar el paso. Arrastra su borde superior para cambiar la zona.</p>}
      </div>

      <div className="we-chart" style={{ height }}>
        <div className="we-yaxis" aria-hidden>
          {zoneTicks(zoneCount).map((z) => <span key={z} style={{ bottom: `${barHeightPct(z, zoneCount)}%` }}>Z{z}</span>)}
        </div>
        <div ref={plot} className="we-plot" data-empty={empty || undefined} data-has-selection={hasSel || undefined}>
          {zoneTicks(zoneCount).map((z) => <i key={z} className="we-grid" style={{ bottom: `${barHeightPct(z, zoneCount)}%` }} aria-hidden />)}
          {empty ? (
            <>
              {[40, 70, 55].map((h, i) => <span key={i} className="we-bar we-bar-ghost" style={{ height: `${h}%`, flexGrow: 1 }} aria-hidden />)}
              <p className="we-plot-note">El perfil se dibuja a medida que agregas pasos.</p>
            </>
          ) : bars.map((b) => {
            const step = findStep(content.steps, b.stepId)
            const isSel = selected.has(b.stepId)
            const z = b.zone
            const style = { flexGrow: Math.max(1, b.seconds), height: `${b.kind === "rest" ? 6 : barHeightPct(z, zoneCount)}%`, background: b.kind === "rest" ? undefined : z === null ? undefined : zoneColorVar(count, Math.min(z, zoneCount)) }
            const tip = `${barLabel(step, b)} · ${formatDuration(b.seconds)}`
            // Vista previa: la barra no se selecciona; solo informa (tooltip y lectores de pantalla)
            if (!onSelect) {
              return <div key={b.key} role="img" className="we-bar we-bar-ro" data-kind={b.kind} data-approx={b.approx || undefined} style={style} aria-label={tip} title={tip} />
            }
            return (
              <button key={b.key} type="button" className="we-bar" data-kind={b.kind} data-sel={isSel || undefined} data-dim={hasSel && !isSel || undefined} data-approx={b.approx || undefined}
                style={style}
                aria-label={barLabel(step, b)} aria-pressed={isSel} title={tip}
                onClick={() => onSelect(b.stepId)} onKeyDown={(e) => onKey(e, b)}>
                {isSel && b.kind === "work" && !readOnly && (
                  <>
                    <span className="we-bar-top" aria-hidden onPointerDown={(e) => startZoneDrag(e, b.stepId)} />
                    {step?.measure.kind !== "open" && <span className="we-bar-right" aria-hidden onPointerDown={(e) => startMeasureDrag(e, b)} />}
                    {flag?.stepId === b.stepId && <span className="we-flag">Z{flag.zone}</span>}
                  </>
                )}
              </button>
            )
          })}
        </div>
      </div>
      {!empty && (
        <div className="we-xaxis" aria-hidden>
          {ticks.map((m) => <span key={m} style={{ left: `${Math.min(100, (m * 60 / Math.max(1, total)) * 100)}%` }}>{m}</span>)}
          <em>min</em>
        </div>
      )}

      {dist.length > 0 && (
        <div className="we-dist">
          <div className="we-dist-bar" role="img" aria-label={`Tiempo por zona: ${dist.map((d) => `Z${d.zone} ${d.pct} %`).join(", ")}`}>
            {dist.map((d) => <i key={d.zone} style={{ flexGrow: d.seconds, background: zoneColorVar(count, Math.min(d.zone, zoneCount)) }} />)}
          </div>
          <p className="we-dist-legend">
            {dist.map((d, i) => <span key={d.zone}>{i > 0 ? " · " : ""}Z{d.zone} · {d.pct} %</span>)}
          </p>
        </div>
      )}
    </section>
  )
}
