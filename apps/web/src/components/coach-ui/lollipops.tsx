import { useId, type CSSProperties } from "react"
import { DISCIPLINE_LABEL, DISCIPLINE_VAR, formatHero, lollipopGeometry, type LollipopDatum } from "./logic"

/** Carga diaria L–D: relleno = hecho, hueco = pendiente, color = disciplina (además se rotula en el título). */
export function Lollipops({ data, title, unit = "", width = 360, height = 120 }: {
  data: LollipopDatum[]
  title: string
  unit?: string
  width?: number
  height?: number
}) {
  const id = useId()
  const r = 7
  const labelH = 18
  const { items } = lollipopGeometry(data, width, height - labelH, r)
  const text = (d: LollipopDatum) => `${d.label}: ${formatHero(d.value)}${unit ? ` ${unit}` : ""}, ${DISCIPLINE_LABEL[d.discipline]}, ${d.done ? "hecho" : "pendiente"}`
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-labelledby={`${id}t ${id}d`} className="cu-chart">
      <title id={`${id}t`}>{title}</title>
      <desc id={`${id}d`}>{data.map(text).join(". ")}</desc>
      {data.map((d, i) => {
        const it = items[i]!
        const color = DISCIPLINE_VAR[d.discipline]
        return (
          <g key={`${d.label}-${i}`} style={{ "--i": i } as CSSProperties}>
            <title>{text(d)}</title>
            <line className="cu-stem" x1={it.cx} x2={it.cx} y1={it.cy} y2={it.base} strokeWidth={2} style={{ stroke: color }} />
            <circle className="cu-dot" cx={it.cx} cy={it.cy} r={r} strokeWidth={2.5} style={{ stroke: color, fill: d.done ? color : "var(--cu-card)" }} />
            <text x={it.cx} y={height - 3} textAnchor="middle" className="cu-chart-tick">{d.label}</text>
          </g>
        )
      })}
    </svg>
  )
}
