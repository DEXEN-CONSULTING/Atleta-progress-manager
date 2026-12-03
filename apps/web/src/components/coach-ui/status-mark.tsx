export type Status = "done" | "pending" | "skipped" | "missed"

export const STATUS_LABEL: Record<Status, string> = {
  done: "Hecho",
  pending: "Pendiente",
  skipped: "Saltado",
  missed: "No hecho",
}

/** Estado por FORMA (no solo color): relleno con ✓ = hecho, anillo = pendiente, anillo punteado = saltado, ✕ = no hecho. */
export function StatusMark({ status, size = 20, label }: { status: Status; size?: number; label?: string }) {
  const text = label ?? STATUS_LABEL[status]
  const c = size / 2
  const r = c - 2
  const sw = 2
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={text} style={{ flex: "none" }}>
      <title>{text}</title>
      {status === "done" && (
        <>
          <circle cx={c} cy={c} r={r + 1} style={{ fill: "var(--cu-ink)" }} />
          <path d={`M${size * 0.3} ${size * 0.52} l${size * 0.14} ${size * 0.14} l${size * 0.27} -${size * 0.3}`} fill="none" stroke="#fff" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {status === "pending" && <circle cx={c} cy={c} r={r} fill="none" strokeWidth={sw} style={{ stroke: "var(--cu-ink)" }} />}
      {status === "skipped" && <circle cx={c} cy={c} r={r} fill="none" strokeWidth={sw} strokeDasharray="3 3" style={{ stroke: "var(--cu-ink2)" }} />}
      {status === "missed" && (
        <path d={`M${size * 0.3} ${size * 0.3} L${size * 0.7} ${size * 0.7} M${size * 0.7} ${size * 0.3} L${size * 0.3} ${size * 0.7}`} fill="none" strokeWidth={sw + 0.5} strokeLinecap="round" style={{ stroke: "var(--cu-ink)" }} />
      )}
    </svg>
  )
}
