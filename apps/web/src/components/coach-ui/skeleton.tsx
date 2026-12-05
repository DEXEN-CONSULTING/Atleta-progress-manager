import type { CSSProperties } from "react"

/** Bloque de carga con brillo sutil. Dale la forma del contenido real (`width`, `height`, `radius`). */
export function Skeleton({ width = "100%", height = 16, radius = 8, className }: {
  width?: number | string
  height?: number | string
  radius?: number | string
  className?: string
}) {
  const style: CSSProperties = { width, height, borderRadius: radius }
  return <span className={`cu-skel${className ? ` ${className}` : ""}`} style={style} aria-hidden />
}

/** Esqueleto de una KPI card (mismas proporciones que la real). */
export function KpiSkeleton() {
  return (
    <div className="cu-kpi" aria-busy="true" aria-label="Cargando">
      <div className="cu-kpi-top">
        <Skeleton width={96} height={12} />
        <Skeleton width={32} height={32} radius={8} />
      </div>
      <Skeleton width={110} height={44} radius={8} className="cu-kpi-skel-num" />
      <Skeleton width={150} height={12} />
    </div>
  )
}
