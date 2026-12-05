import type { CSSProperties } from "react"
import { formatHero, gaugeFilled } from "./logic"

/** Medidor semicircular de segmentos (cumplimiento %). Los segmentos se encienden uno a uno al montar. */
export function SegmentGauge({ value, label, segments = 30, size = 220 }: {
  value: number | null
  label: string
  segments?: number
  size?: number
}) {
  const filled = gaugeFilled(value, segments)
  const cx = 100, cy = 100, rOut = 92, rIn = 68
  const gap = 0.025 // rad entre segmentos
  const step = Math.PI / segments
  const text = value === null ? `${label}: sin datos` : `${label}: ${formatHero(value)}%`
  return (
    <div className="cu-gauge" style={{ width: size, maxWidth: "100%" }}>
      <svg viewBox="0 0 200 112" width="100%" role="img" aria-label={text} className="cu-chart">
        {Array.from({ length: segments }, (_, i) => {
          const a0 = Math.PI + i * step + gap / 2
          const a1 = Math.PI + (i + 1) * step - gap / 2
          const p = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`
          const d = `M${p(rOut, a0)} A${rOut},${rOut} 0 0 1 ${p(rOut, a1)} L${p(rIn, a1)} A${rIn},${rIn} 0 0 0 ${p(rIn, a0)} Z`
          const on = i < filled
          return <path key={i} d={d} className={on ? "cu-gauge-on" : "cu-gauge-off"} style={on ? ({ "--i": i } as CSSProperties) : undefined} />
        })}
      </svg>
      <p className="cu-gauge-value cu-num" aria-hidden>{value === null ? "—" : <>{formatHero(value)}<span>%</span></>}</p>
    </div>
  )
}
