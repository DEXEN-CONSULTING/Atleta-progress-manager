import { useId, type CSSProperties } from "react"
import { barGeometry, formatHero, linearScale, type BarDatum } from "./logic"

/** Barras de carga: programado en gris y hecho encima (tinta); la semana actual se resalta con el acento. */
export function PlannedDoneBars({ data, title, unit = "", width = 480, height = 160 }: {
  data: BarDatum[]
  title: string
  unit?: string
  width?: number
  height?: number
}) {
  const id = useId()
  const pad = { top: 8, bottom: 22, left: 30, right: 4 }
  const w = width - pad.left - pad.right
  const h = height - pad.top - pad.bottom
  const { bars, max } = barGeometry(data, w, h)
  const y = linearScale(0, max, h, 0)
  const desc = data.map((d) => `${d.label}: programado ${formatHero(d.planned)}${unit ? ` ${unit}` : ""}, hecho ${formatHero(d.done)}${unit ? ` ${unit}` : ""}${d.current ? " (semana actual)" : ""}`).join(". ")
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-labelledby={`${id}t ${id}d`} className="cu-chart">
      <title id={`${id}t`}>{title}</title>
      <desc id={`${id}d`}>{desc}</desc>
      <g transform={`translate(${pad.left} ${pad.top})`}>
        {[0, max / 2, max].map((t) => (
          <g key={t}>
            <line x1={0} x2={w} y1={y(t)} y2={y(t)} style={{ stroke: "var(--cu-line)" }} />
            <text x={-6} y={y(t) + 4} textAnchor="end" className="cu-chart-tick">{formatHero(t, t % 1 ? 1 : 0)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const b = bars[i]!
          return (
            <g key={d.label} style={{ "--i": i } as CSSProperties}>
              <title>{`${d.label}: programado ${formatHero(d.planned)}${unit ? ` ${unit}` : ""}, hecho ${formatHero(d.done)}${unit ? ` ${unit}` : ""}`}</title>
              <rect className="cu-bar" x={b.x} y={b.plannedY} width={b.width} height={Math.max(0, b.plannedH)} rx={4} style={{ fill: "var(--cu-phase-1)" }} />
              <rect className="cu-bar cu-bar-done" x={b.x} y={b.doneY} width={b.width} height={Math.max(0, b.doneH)} rx={4} style={{ fill: d.current ? "var(--cu-accent)" : "var(--cu-ink)" }} />
              <text x={b.x + b.width / 2} y={h + 16} textAnchor="middle" className={`cu-chart-tick${d.current ? " cu-chart-tick-strong" : ""}`}>{d.label}</text>
            </g>
          )
        })}
      </g>
    </svg>
  )
}

