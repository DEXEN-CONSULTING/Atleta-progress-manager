import type { ElementType, ReactNode } from "react"
import { CountUp } from "./count-up"
import { formatDelta } from "./logic"

/**
 * Tarjeta KPI: etiqueta arriba a la izquierda, icono en cuadrito claro arriba a la derecha, número grande
 * (Barlow con conteo), "Semana anterior: X" y chip de variación (verde sube / rojo baja / gris igual).
 * Sin valor muestra `emptyHint` (una frase) en lugar de un "—" gigante.
 */
export function KpiCard({ label, icon: Icon, value, unit, decimals = 0, previous, delta, deltaUnit, goodWhen = "up", previousLabel = "Semana anterior", emptyHint = "Aún no hay datos esta semana.", children }: {
  label: string
  icon?: ElementType
  value: number | null
  unit?: string
  decimals?: number
  previous?: number | null
  delta?: number | null
  deltaUnit?: string
  goodWhen?: "up" | "down"
  previousLabel?: string
  emptyHint?: string
  children?: ReactNode
}) {
  const empty = value === null || !Number.isFinite(value)
  const d = !empty && delta !== null && delta !== undefined ? formatDelta(delta, { decimals, unit: deltaUnit }) : null
  const tone = !d || d.direction === "flat" ? "flat" : d.direction === goodWhen ? "good" : "bad"
  return (
    <section className="cu-kpi" aria-label={label}>
      <div className="cu-kpi-top">
        <p className="cu-kpi-label">{label}</p>
        {Icon && <span className="cu-kpi-icon" aria-hidden><Icon /></span>}
      </div>
      {empty ? (
        <p className="cu-kpi-empty">{emptyHint}</p>
      ) : (
        <>
          <p className="cu-kpi-value cu-num">
            <CountUp value={value} decimals={decimals} />
            {unit && <span className="cu-kpi-unit">{unit}</span>}
          </p>
          {(previous !== undefined || d) && (
            <p className="cu-kpi-foot">
              {previous !== undefined && previous !== null && (
                <span className="cu-kpi-prev">{`${previousLabel}: ${previous.toLocaleString("es-MX", { maximumFractionDigits: decimals })}${unit ?? ""}`}</span>
              )}
              {d && (
                <span className={`cu-chip cu-chip-${tone}`}>
                  <span aria-hidden>{d.arrow}</span>
                  <span aria-hidden>{d.text}</span>
                  <span className="cu-sr">{d.label}</span>
                </span>
              )}
            </p>
          )}
        </>
      )}
      {children}
    </section>
  )
}
