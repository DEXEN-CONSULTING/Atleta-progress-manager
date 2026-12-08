// Lógica pura de las tarjetas de estado de Ajustes del equipo (V43). Sin React: probada con node:test.

export type SectionKey = "carga" | "zonas" | "modo" | "publicadas" | "mcp" | "miembros"

export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "carga", label: "Carga (ECOs)" },
  { key: "zonas", label: "Zonas" },
  { key: "modo", label: "Modo del equipo" },
  { key: "publicadas", label: "Plantillas publicadas" },
  { key: "mcp", label: "Conectar IA (MCP)" },
  { key: "miembros", label: "Miembros" },
]

export function isSectionKey(v: string | null | undefined): v is SectionKey {
  return SECTIONS.some((s) => s.key === v)
}

type LoadModelLike = { zoneCount: number; effectiveFrom: string } | null | undefined

/** "2026-11-03" -> "3 nov 2026" (sin pasar por Date local: evita correrse un día por zona horaria). */
export function formatEffectiveFrom(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`
}

export type StatusSummary = { configured: boolean; text: string }

/** Estado de la sección Carga: sin modelo vigente se usa sRPE. */
export function loadStatus(model: LoadModelLike): StatusSummary {
  if (!model) return { configured: false, text: "Sin modelo (sRPE)" }
  return { configured: true, text: `Versión vigente desde ${formatEffectiveFrom(model.effectiveFrom)}` }
}

/** Estado de la sección Zonas: nº de zonas del modelo vigente. */
export function zonesStatus(model: LoadModelLike): StatusSummary {
  if (!model) return { configured: false, text: "Sin modelo (sRPE)" }
  const n = model.zoneCount
  return { configured: true, text: `Versión vigente desde ${formatEffectiveFrom(model.effectiveFrom)}, ${n} ${n === 1 ? "zona" : "zonas"}` }
}
