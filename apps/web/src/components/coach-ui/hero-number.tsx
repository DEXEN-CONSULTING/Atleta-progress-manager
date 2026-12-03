import { formatDelta, formatHero } from "./logic"

/**
 * Número héroe (Barlow Condensed) con etiqueta y delta contra el periodo anterior.
 * El delta lleva signo, flecha y texto: nunca depende solo del color. Sin `delta` no se dibuja nada.
 * `goodWhen` indica qué dirección es buena (el color solo refuerza; p. ej. "down" para fatiga).
 */
export function HeroNumber({ label, value, unit, decimals = 0, delta, deltaUnit, deltaDecimals, deltaContext = "vs. semana anterior", goodWhen = "up" }: {
  label: string
  value: number | null
  unit?: string
  decimals?: number
  delta?: number | null
  deltaUnit?: string
  deltaDecimals?: number
  deltaContext?: string
  goodWhen?: "up" | "down"
}) {
  const d = delta === null || delta === undefined ? null : formatDelta(delta, { decimals: deltaDecimals ?? decimals, unit: deltaUnit })
  const tone = !d || d.direction === "flat" ? "flat" : d.direction === goodWhen ? "good" : "bad"
  return (
    <div className="cu-hero">
      <p className="cu-hero-label">{label}</p>
      <p className="cu-hero-value cu-num">
        {formatHero(value, decimals)}
        {unit && value !== null && <span className="cu-hero-unit">{unit}</span>}
      </p>
      {d && (
        <p className={`cu-delta cu-delta-${tone}`}>
          <span aria-hidden>{d.arrow}</span>
          <span aria-hidden>{d.text}</span>
          <span className="cu-sr">{`${d.label} ${deltaContext}`}</span>
          <span className="cu-delta-ctx" aria-hidden>{deltaContext}</span>
        </p>
      )}
    </div>
  )
}
