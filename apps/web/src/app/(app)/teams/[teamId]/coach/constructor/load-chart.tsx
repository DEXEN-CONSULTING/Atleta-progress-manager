"use client"

// Gráfica de carga diaria del plan (reglas-ui §9.4): bandas por semana, barras por día (la semana
// elegida en acento), media de 7 días y, en mesociclos, pestañas "Semana N" alineadas 1:1 con las
// bandas. En plantillas de semana: 7 días con etiquetas L–D y sin pestañas.

import { MenuButton, type MenuEntry } from "@/components/coach-ui"
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react"
import { WEEKDAYS, chartGeometry, formatLoad, weekdayLong, type DayPoint, type LoadUnit, type WeekStats } from "./logic"

const H = 150

export function LoadCurve({ points, week, weeks, unit, onPick }: { points: DayPoint[]; week: number; weeks: number; unit: LoadUnit; onPick: (w: number) => void }) {
  const W = Math.max(weeks * 7 * 10, 280)
  const g = chartGeometry(points, W, H, 6, 0.62)
  const hasLoad = points.some((p) => p.value > 0)
  // Las barras crecen solo la primera vez que se pintan con datos (§8)
  const [animate, setAnimate] = useState(true)
  useEffect(() => {
    if (!hasLoad || !animate) return
    const t = setTimeout(() => setAnimate(false), 1000)
    return () => clearTimeout(t)
  }, [hasLoad, animate])
  const single = weeks === 1
  return (
    <div className="cons-curve">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden={single ? true : undefined} role={single ? undefined : "group"} aria-label="Carga diaria por semana"
        className={animate && hasLoad ? "is-first" : undefined}>
        {!single && Array.from({ length: weeks }, (_, i) => (
          <rect key={`b${i}`} x={i * g.weekWidth} y={0} width={g.weekWidth} height={H} className={`cons-band${i + 1 === week ? " is-sel" : ""}`}
            onClick={() => onPick(i + 1)}>
            <title>{`Semana ${i + 1}`}</title>
          </rect>
        ))}
        {!single && Array.from({ length: weeks - 1 }, (_, i) => (
          <line key={`s${i}`} x1={(i + 1) * g.weekWidth} x2={(i + 1) * g.weekWidth} y1={0} y2={H} className="cons-wsep" vectorEffect="non-scaling-stroke" />
        ))}
        <line x1={0} x2={W} y1={H - 6} y2={H - 6} className="cons-base" vectorEffect="non-scaling-stroke" />
        {g.bars.map((b) => {
          const p = points[b.index]!
          return b.h > 0 ? (
            <rect key={b.index} x={b.x} y={b.y} width={b.w} height={b.h} rx={1.5} pointerEvents="none"
              className={`cons-cbar${p.week === week ? " is-sel" : ""}`} style={{ "--i": Math.min(b.index, 40) } as CSSProperties}>
              <title>{`Semana ${p.week} · ${weekdayLong(p.weekday)}: ${formatLoad(p.value, unit)}`}</title>
            </rect>
          ) : null
        })}
        {hasLoad && <path d={g.avgPath} className="cons-avg" fill="none" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
      </svg>
      {!hasLoad && <p className="cons-curve-empty">La curva aparece cuando agregas sesiones de resistencia con duración.</p>}
    </div>
  )
}

/** Etiquetas L–D bajo la gráfica de una plantilla de semana. */
export function DayLabels() {
  return <div className="cons-daylbls" aria-hidden>{WEEKDAYS.map((d) => <span key={d.n}>{d.short}</span>)}</div>
}

export function WeekTabs({ stats, week, unit, focus, onPick, menuFor }: {
  stats: WeekStats[]
  week: number
  unit: LoadUnit
  focus: (w: number) => string | null
  onPick: (w: number) => void
  /** Opciones del ⋯ de cada pestaña (WeekMenu); null = sin menú (móvil). */
  menuFor: ((w: number) => MenuEntry[]) | null
}) {
  const list = useRef<HTMLDivElement>(null)
  const onKey = (e: KeyboardEvent) => {
    const n = stats.length
    let next = 0
    if (e.key === "ArrowRight") next = (week % n) + 1
    else if (e.key === "ArrowLeft") next = ((week - 2 + n) % n) + 1
    else if (e.key === "Home") next = 1
    else if (e.key === "End") next = n
    else return
    e.preventDefault()
    onPick(next)
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-week="${next}"]`)?.focus())
  }
  return (
    <div ref={list} className="cons-wtabs" role="tablist" aria-label="Semanas del mesociclo" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }} onKeyDown={onKey}>
      {stats.map((s) => {
        const sel = s.week === week
        const f = focus(s.week)
        return (
          <div key={s.week} className={`cons-wtab${sel ? " is-sel" : ""}`}>
            <button type="button" role="tab" data-week={s.week} aria-selected={sel} tabIndex={sel ? 0 : -1} aria-controls="cons-week-card" onClick={() => onPick(s.week)}>
              <span className="cons-wtab-n">Semana {s.week}</span>
              <span className="cons-wtab-v">{s.value > 0 ? <>{Math.round(s.value).toLocaleString("es-MX")} <small>{unit === "eco" ? "ECO" : "min"}</small></> : "—"}</span>
              <span className="cons-wtab-f">{f || "Sin enfoque"}</span>
            </button>
            {menuFor && <MenuButton label={`Opciones de la semana ${s.week}`} className="cu-icon-btn cons-more" items={menuFor(s.week)} />}
          </div>
        )
      })}
    </div>
  )
}
