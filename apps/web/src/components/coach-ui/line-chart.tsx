import { useId } from "react"
import { formatHero, linePoints } from "./logic"

/** Línea simple (p. ej. referencia de zonas en la temporada). `null` rompe la línea. */
export function LineChart({ values, labels, title, unit = "", width = 320, height = 90 }: {
  values: (number | null)[]
  labels?: string[]
  title: string
  unit?: string
  width?: number
  height?: number
}) {
  const id = useId()
  const pad = 8
  const { segments, min, max } = linePoints(values, width - pad * 2, height - pad * 2)
  const desc = values.map((v, i) => `${labels?.[i] ?? i + 1}: ${v === null ? "sin dato" : `${formatHero(v, v % 1 ? 1 : 0)}${unit ? ` ${unit}` : ""}`}`).join(". ")
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-labelledby={`${id}t ${id}d`} className="cu-chart">
      <title id={`${id}t`}>{title}</title>
      <desc id={`${id}d`}>{`${desc}. Mínimo ${formatHero(min, min % 1 ? 1 : 0)}, máximo ${formatHero(max, max % 1 ? 1 : 0)}.`}</desc>
      <g transform={`translate(${pad} ${pad})`}>
        {segments.map((s, i) => (
          <g key={i}>
            {s.length > 1 && <polyline pathLength={1} className="cu-line-draw" points={s.map((p) => p.join(",")).join(" ")} fill="none" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" style={{ stroke: "var(--cu-ink)" }} />}
            {s.map(([x, yy], j) => (
              <circle key={j} className="cu-dot" cx={x} cy={yy} r={3.5} style={{ fill: "var(--cu-card)", stroke: "var(--cu-ink)" }} strokeWidth={2} />
            ))}
          </g>
        ))}
      </g>
    </svg>
  )
}
