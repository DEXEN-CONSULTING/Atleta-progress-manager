"use client"

// Línea de tiempo continua del atleta (siempre visible): semanas en una tira con scroll horizontal y ajuste (scroll-snap).
// Cada semana es un doble anillo (cumplimiento + volumen). Las semanas dentro de una temporada llevan banda de fase,
// nombre del mesociclo y competencias A/B/C; fuera de temporada quedan lisas. Un recuadro marca la posición actual y se
// desliza al navegar. Carga más semanas al acercarse a cualquiera de los extremos (lo decide el padre con `onNeedMore`).

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { useCallback, useLayoutEffect, useMemo, useRef } from "react"
import { mondayOf } from "@/lib/week"
import { phaseInkIsLight, PHASE_VAR } from "../temporada/logic"
import { weekLabel } from "./logic"
import { WeekRing } from "./zoom-rings"
import { PHASE_LABEL, ringFractions, shortDate, timelineBands, topFlag, weekIndex, weekSeasonInfo, type TimelineWeek, type ZoomSeason } from "./zoom-logic"

/** Ancho de cada semana en la tira (px): coincide con `--zm-w` en zoom.css. */
export const STRIP_W = 64
const EDGE = 260

export function ZoomStrip({ weeks, data, seasons, today, selected, span, loadingEdge, onPick, onNeedMore }: {
  weeks: string[]
  data: ReadonlyMap<string, TimelineWeek>
  seasons: readonly ZoomSeason[]
  today: string
  /** Semana (lunes) marcada y cuántas semanas abarca el recuadro (nivel meso: todo el bloque). */
  selected: string
  span: number
  loadingEdge: boolean
  onPick: (week: string) => void
  onNeedMore: (dir: -1 | 1) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const bands = useMemo(() => timelineBands(weeks, seasons), [weeks, seasons])
  const anySeason = bands.some((b) => b.key !== null)
  const first = weeks[0]!
  const selIdx = weeks.indexOf(selected)
  const todayWeek = mondayOf(today)

  // Al agregar semanas al inicio, el scroll conserva lo que se está viendo
  const prevFirst = useRef<string | null>(null)
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && prevFirst.current && first < prevFirst.current && weeks.includes(prevFirst.current)) el.scrollLeft += (weekIndex(prevFirst.current) - weekIndex(first)) * STRIP_W
    prevFirst.current = first
  }, [first, weeks])

  // La posición actual se mantiene a la vista (centrada la primera vez o si está cerca de un borde)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || selIdx < 0) return
    const left = selIdx * STRIP_W
    const right = left + span * STRIP_W
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (!mounted.current || left < el.scrollLeft + STRIP_W / 2 || right > el.scrollLeft + el.clientWidth - STRIP_W / 2) {
      el.scrollTo({ left: Math.max(0, left + (span * STRIP_W) / 2 - el.clientWidth / 2), behavior: mounted.current && !reduce ? "smooth" : "auto" })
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

  const page = (dir: -1 | 1) => scroller.current?.scrollBy({ left: dir * Math.max(STRIP_W * 3, scroller.current.clientWidth * 0.8), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  const info = selIdx >= 0 ? weekSeasonInfo(selected, seasons) : null

  return (
    <section className="zm-strip" aria-label="Línea de tiempo del atleta">
      <div className="zm-strip-head">
        <span className="zm-eyebrow">Línea de tiempo</span>
        <span className="zm-strip-meta">
          {info?.seasonName ? <>{info.seasonName}{info.phase ? ` · ${PHASE_LABEL[info.phase]}` : ""}</> : !anySeason ? "Sin temporada" : "Fuera de temporada"}
        </span>
        <span className="zm-spacer" />
        <button type="button" className="zm-icon-btn" aria-label="Semanas anteriores" onClick={() => page(-1)}><ChevronLeftIcon aria-hidden /></button>
        <button type="button" className="zm-icon-btn" aria-label="Semanas siguientes" onClick={() => page(1)}><ChevronRightIcon aria-hidden /></button>
      </div>
      <div className="zm-strip-scroll" ref={scroller} onScroll={onScroll} tabIndex={-1}>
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
          {selIdx >= 0 && <span className="zm-hl" aria-hidden style={{ transform: `translateX(${selIdx * STRIP_W}px)`, width: span * STRIP_W }} />}
          {weeks.map((w, i) => {
            const d = data.get(w)
            const flag = topFlag(weekSeasonInfo(w, seasons).flags)
            const f = d ? ringFractions({ pct: d.compliancePct, plannedMinutes: d.plannedMinutes, doneMinutes: d.doneMinutes, planned: d.planned, completed: d.completed }) : { outer: 0, inner: 0 }
            const label = `Semana del ${weekLabel(w)}${w === todayWeek ? ", actual" : ""}. ${d ? (d.planned === 0 ? "Sin entrenamientos" : `${d.completed} de ${d.planned} hechos${d.compliancePct !== null ? `, cumplimiento ${d.compliancePct} %` : ""}`) : "Cargando"}${flag ? `. Competencia ${flag.priority}: ${flag.name}` : ""}`
            return (
              <button key={w} type="button" className="zm-wk" style={{ gridColumn: i + 1, gridRow: 2 }} data-today={w === todayWeek} data-loading={!d} data-empty={d ? d.planned === 0 : false}
                aria-current={w === selected ? "true" : undefined} aria-label={label} title={label} onClick={() => onPick(w)}>
                <span className="zm-wk-flag">{flag && <span className={`zm-flag zm-flag-${flag.priority}`} aria-hidden>{flag.priority}</span>}</span>
                <span className="zm-wk-ring">
                  <WeekRing outer={f.outer} inner={f.inner} size={44} />
                  {d?.compliancePct != null && <span className="zm-wk-n">{d.compliancePct}</span>}
                </span>
                <span className="zm-wk-l">{shortDate(w)}</span>
              </button>
            )
          })}
        </div>
        {loadingEdge && <span className="zm-strip-loading" aria-hidden>Cargando…</span>}
      </div>
    </section>
  )
}

