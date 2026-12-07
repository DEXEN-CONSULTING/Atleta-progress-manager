"use client"

// Línea de tiempo continua del atleta (siempre visible, fija arriba al hacer scroll): semanas en una tira con scroll
// horizontal y ajuste (scroll-snap). Cada semana es un doble anillo (cumplimiento + volumen). Las semanas dentro de una
// temporada llevan banda de fase, nombre del mesociclo y competencias A/B/C; fuera de temporada quedan lisas. Un recuadro
// marca la posición actual (todo el bloque en el nivel meso) y se desliza y se encoge al navegar. Carga más semanas al
// acercarse a cualquiera de los extremos (lo decide el padre con `onNeedMore`).
//
// Versión compacta (`compact`, al bajar por la página): anillos más chicos y juntos, sin número ni barra de scroll, la
// banda solo como barra fina y las competencias como banderines. La geometría (ancho de semana, anillo, banda, fila de
// banderas) son variables CSS que se interpolan aquí con rAF durante TWEEN_MS manteniendo fijo el centro de lo que se ve;
// el resto (opacidades, tipografía) son transiciones CSS. Con prefers-reduced-motion el cambio es inmediato.

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"
import { mondayOf } from "@/lib/week"
import { phaseInkIsLight, PHASE_VAR } from "../temporada/logic"
import { weekLabel } from "./logic"
import { WeekRing } from "./zoom-rings"
import { PHASE_LABEL, ringFractions, roundPct, shortDate, timelineBands, topFlag, weekIndex, weekSeasonInfo, type TimelineWeek, type ZoomSeason } from "./zoom-logic"

type Geo = { w: number; ring: number; band: number; flag: number }
const FULL: Geo = { w: 64, ring: 44, band: 26, flag: 16 }
const COMPACT: Geo = { w: 42, ring: 26, band: 12, flag: 0 }
const TWEEN_MS = 220
const EDGE = 260
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
const ease = (t: number) => 1 - Math.pow(1 - t, 3)
const lerp = (a: Geo, b: Geo, t: number): Geo => ({ w: a.w + (b.w - a.w) * t, ring: a.ring + (b.ring - a.ring) * t, band: a.band + (b.band - a.band) * t, flag: a.flag + (b.flag - a.flag) * t })

export function ZoomStrip({ weeks, data, seasons, today, selected, span, loadingEdge, compact = false, onPick, onNeedMore }: {
  weeks: string[]
  data: ReadonlyMap<string, TimelineWeek>
  seasons: readonly ZoomSeason[]
  today: string
  /** Semana (lunes) marcada y cuántas semanas abarca el recuadro (nivel meso: todo el bloque). */
  selected: string
  span: number
  loadingEdge: boolean
  /** Versión compacta (cabecera fija al bajar por la página). */
  compact?: boolean
  onPick: (week: string) => void
  onNeedMore: (dir: -1 | 1) => void
}) {
  const root = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const bands = useMemo(() => timelineBands(weeks, seasons), [weeks, seasons])
  const anySeason = bands.some((b) => b.key !== null)
  const first = weeks[0]!
  const selIdx = weeks.indexOf(selected)
  const todayWeek = mondayOf(today)

  // ---------- Geometría (normal ↔ compacta) ----------
  const geo = useRef<Geo>(compact ? COMPACT : FULL)
  const tween = useRef(0)
  const apply = useCallback((g: Geo) => {
    geo.current = g
    const s = root.current?.style
    if (!s) return
    s.setProperty("--zm-w", `${g.w}px`)
    s.setProperty("--zm-ring", `${g.ring}px`)
    s.setProperty("--zm-bh", `${g.band}px`)
    s.setProperty("--zm-fh", `${g.flag}px`)
  }, [])
  useLayoutEffect(() => { apply(geo.current) }, [apply])
  useLayoutEffect(() => {
    const to = compact ? COMPACT : FULL
    const from = geo.current
    const el = scroller.current
    cancelAnimationFrame(tween.current)
    if (!el || reduced() || (from.w === to.w && from.ring === to.ring)) { apply(to); return }
    // Ancla: el recuadro si está a la vista; si no, el centro de lo visible (en semanas)
    const view = el.clientWidth
    const selMid = selIdx >= 0 ? (selIdx + span / 2) * from.w : -1
    const anchorPx = selMid >= el.scrollLeft && selMid <= el.scrollLeft + view ? selMid - el.scrollLeft : view / 2
    const anchorWeeks = (el.scrollLeft + anchorPx) / from.w
    const t0 = performance.now()
    root.current?.setAttribute("data-tween", "true")
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / TWEEN_MS)
      const g = lerp(from, to, ease(t))
      apply(g)
      el.scrollLeft = anchorWeeks * g.w - anchorPx
      if (t < 1) tween.current = requestAnimationFrame(frame)
      else root.current?.removeAttribute("data-tween")
    }
    tween.current = requestAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact])
  useEffect(() => () => cancelAnimationFrame(tween.current), [])

  // Al agregar semanas al inicio, el scroll conserva lo que se está viendo
  const prevFirst = useRef<string | null>(null)
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && prevFirst.current && first < prevFirst.current && weeks.includes(prevFirst.current)) el.scrollLeft += (weekIndex(prevFirst.current) - weekIndex(first)) * geo.current.w
    prevFirst.current = first
  }, [first, weeks])

  // La posición actual se mantiene a la vista (centrada la primera vez o si está cerca de un borde)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || selIdx < 0) return
    const w = geo.current.w
    const left = selIdx * w
    const right = left + span * w
    if (!mounted.current || left < el.scrollLeft + w / 2 || right > el.scrollLeft + el.clientWidth - w / 2) {
      el.scrollTo({ left: Math.max(0, left + (span * w) / 2 - el.clientWidth / 2), behavior: mounted.current && !reduced() ? "smooth" : "auto" })
    }
    mounted.current = true
  }, [selIdx, span, first])

  const raf = useRef(0)
  const onScroll = useCallback(() => {
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => {
      const el = scroller.current
      if (!el) return
      if (el.scrollLeft < EDGE) onNeedMore(-1)
      else if (el.scrollWidth - el.scrollLeft - el.clientWidth < EDGE) onNeedMore(1)
    })
  }, [onNeedMore])
  useLayoutEffect(() => () => cancelAnimationFrame(raf.current), [])
  // Si el contenido no alcanza a llenar la tira, pide más
  useLayoutEffect(() => { onScroll() }, [weeks.length, onScroll])

  // Arrastrar con el ratón para desplazar (el táctil y el trackpad ya desplazan solos); un arrastre no cuenta como clic
  const drag = useRef<{ x: number; left: number; moved: boolean; id: number } | null>(null)
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !scroller.current) return
    drag.current = { x: e.clientX, left: scroller.current.scrollLeft, moved: false, id: e.pointerId }
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    const el = scroller.current
    if (!d || !el || d.id !== e.pointerId) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) < 5) return
    if (!d.moved) { d.moved = true; el.setPointerCapture(e.pointerId); el.dataset.drag = "true" }
    el.scrollLeft = d.left - dx
  }
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    const el = scroller.current
    if (!d || d.id !== e.pointerId) return
    if (el?.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    if (el) delete el.dataset.drag
    // El clic llega después de pointerup: se descarta si hubo arrastre
    if (d.moved) setTimeout(() => { drag.current = null }, 0)
    else drag.current = null
  }
  const onClickCapture = (e: React.MouseEvent) => { if (drag.current?.moved) { e.preventDefault(); e.stopPropagation() } }

  const page = (dir: -1 | 1) => scroller.current?.scrollBy({ left: dir * Math.max(geo.current.w * 3, scroller.current.clientWidth * 0.8), behavior: reduced() ? "auto" : "smooth" })
  const info = selIdx >= 0 ? weekSeasonInfo(selected, seasons) : null
  const arrows = (
    <>
      <button type="button" className="zm-icon-btn zm-strip-prev" aria-label="Semanas anteriores" onClick={() => page(-1)}><ChevronLeftIcon aria-hidden /></button>
      <button type="button" className="zm-icon-btn zm-strip-next" aria-label="Semanas siguientes" onClick={() => page(1)}><ChevronRightIcon aria-hidden /></button>
    </>
  )

  return (
    <section ref={root} className="zm-strip" data-compact={compact} aria-label="Línea de tiempo del atleta">
      <div className="zm-strip-fold">
        <div className="zm-strip-head" inert={compact || undefined}>
          <span className="zm-eyebrow">Línea de tiempo</span>
          <span className="zm-strip-meta">
            {info?.seasonName ? <>{info.seasonName}{info.phase ? ` · ${PHASE_LABEL[info.phase]}` : ""}</> : !anySeason ? "Sin temporada" : "Fuera de temporada"}
          </span>
          <span className="zm-spacer" />
          {!compact && arrows}
        </div>
      </div>
      <div className="zm-strip-body">
        {compact && <div className="zm-strip-side">{arrows}</div>}
        <div className="zm-strip-scroll" ref={scroller} onScroll={onScroll} tabIndex={-1}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag} onClickCapture={onClickCapture}>
          <div className="zm-track" style={{ gridTemplateColumns: `repeat(${weeks.length}, var(--zm-w))` }}>
            {bands.map((b) => (
              <div key={`${b.key}-${b.startIndex}`} className="zm-band" data-loose={b.key === null} style={{ gridColumn: `${b.startIndex + 1} / span ${b.span}`, gridRow: 1 }}>
                {b.key !== null && (
                  <>
                    <i className="zm-band-bar" style={{ background: b.phase ? PHASE_VAR[b.phase] : "var(--cu-phase-1)" }} aria-hidden />
                    <span className="zm-band-label" data-light={b.phase ? phaseInkIsLight(b.phase) : false} title={b.label ?? undefined}>{b.label}</span>
                  </>
                )}
              </div>
            ))}
            {selIdx >= 0 && <span className="zm-hl" aria-hidden style={{ "--i": selIdx, "--span": span } as CSSProperties} />}
            {weeks.map((w, i) => {
              const d = data.get(w)
              const flag = topFlag(weekSeasonInfo(w, seasons).flags)
              const pct = roundPct(d?.compliancePct)
              const f = d ? ringFractions({ pct, plannedMinutes: d.plannedMinutes, doneMinutes: d.doneMinutes, planned: d.planned, completed: d.completed }) : { outer: 0, inner: 0 }
              const label = `Semana del ${weekLabel(w)}${w === todayWeek ? ", actual" : ""}. ${d ? (d.planned === 0 ? "Sin entrenamientos" : `${d.completed} de ${d.planned} hechos${pct !== null ? `, cumplimiento ${pct} %` : ""}`) : "Cargando"}${flag ? `. Competencia ${flag.priority}: ${flag.name}` : ""}`
              return (
                <button key={w} type="button" className="zm-wk" style={{ gridColumn: i + 1, gridRow: 2 }} data-today={w === todayWeek} data-loading={!d} data-empty={d ? d.planned === 0 : false}
                  aria-current={w === selected ? "true" : undefined} aria-label={label} title={label} onClick={() => onPick(w)}>
                  <span className="zm-wk-flag">{flag && <span className={`zm-flag zm-flag-${flag.priority}`} aria-hidden>{flag.priority}</span>}</span>
                  {flag && <span className={`zm-pin zm-pin-${flag.priority}`} aria-hidden><span>{flag.priority}</span></span>}
                  <span className="zm-wk-ring">
                    <WeekRing outer={f.outer} inner={f.inner} size={44} />
                    {pct !== null && <span className="zm-wk-n">{pct}</span>}
                  </span>
                  <span className="zm-wk-l">{shortDate(w)}</span>
                </button>
              )
            })}
          </div>
          {loadingEdge && <span className="zm-strip-loading" aria-hidden>Cargando…</span>}
        </div>
      </div>
    </section>
  )
}
