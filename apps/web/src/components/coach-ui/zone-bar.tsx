import { zoneColorVar, zoneFractions, zoneInkIsLight, type ZoneCount, type ZoneLimit } from "./logic"

/**
 * Barra de zonas Z1–Z10 (5, 7, 8 o 10 zonas). Sin `limits` reparte en partes iguales; con `limits`
 * ("a escala") el ancho de cada zona es proporcional a su rango. Solo lectura.
 */
export function ZoneBar({ count, limits, label, unit = "", height = 32 }: {
  count: ZoneCount
  limits?: ZoneLimit[]
  /** Nombre accesible, p. ej. "Zonas de ciclismo". */
  label: string
  unit?: string
  height?: number
}) {
  const fr = zoneFractions(count, limits)
  const description = fr
    .map((f, i) => {
      const l = limits?.[i]
      const range = l && (l.min !== undefined || l.max !== undefined) ? ` (${l.min ?? "…"}–${l.max ?? "…"}${unit ? ` ${unit}` : ""})` : ""
      return `Z${i + 1}${range}`
    })
    .join(", ")
  return (
    <div role="img" aria-label={`${label}${limits ? ", a escala" : ""}: ${description}`} className="cu-zonebar" style={{ height }}>
      {fr.map((f, i) => (
        <div
          key={i}
          className="cu-zonebar-seg"
          style={{ flex: `${f} 1 0`, background: zoneColorVar(count, i + 1), color: zoneInkIsLight(count, i + 1) ? "#fff" : "var(--cu-ink)" }}
          title={`Z${i + 1}${limits?.[i] ? ` · ${limits[i]!.min ?? "…"}–${limits[i]!.max ?? "…"}${unit ? ` ${unit}` : ""}` : ""}`}
        >
          Z{i + 1}
        </div>
      ))}
    </div>
  )
}
