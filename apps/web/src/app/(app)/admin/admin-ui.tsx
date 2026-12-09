"use client"

// Piezas compartidas del panel de administración.

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?"
}

/** "hace 5 min", "hace 3 días"… (es). */
export function timeAgo(value: Date | string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(value).getTime())
  const min = Math.floor(diff / 60_000)
  if (min < 1) return "justo ahora"
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.floor(h / 24)
  if (d < 30) return `hace ${d} ${d === 1 ? "día" : "días"}`
  return new Date(value).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" })
}

export function errMsg(e: unknown, fallback: string): string {
  return e instanceof Error && e.message && e.message.length < 160 ? e.message : fallback
}

export const ROLE_LABEL = { coach: "Coach", athlete: "Atleta" } as const

export function StatusTag({ status }: { status: "approved" | "pending" | "rejected" }) {
  if (status === "approved") return null
  return <span className={`ad-tag ad-tag-${status}`}>{status === "pending" ? "Por revisar" : "Rechazada"}</span>
}
