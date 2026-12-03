// Lógica pura de Ajustes · Plantillas publicadas (T2.4). Sin React: probada con node:test.

import type { Level, TemplateItem } from "../../biblioteca/logic"

export const LEVEL_ORDER: Level[] = ["meso", "week", "session"]
export const LEVEL_LABEL: Record<Level, string> = { meso: "Mesociclos", week: "Semanas", session: "Sesiones" }
export const LEVEL_ONE: Record<Level, string> = { meso: "Mesociclo", week: "Semana", session: "Sesión" }

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Solo las publicadas, ordenadas meso → semana → sesión y por nombre. */
export function publishedItems(items: TemplateItem[]): TemplateItem[] {
  return items
    .filter((i) => i.published)
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) || a.name.localeCompare(b.name, "es"))
}

export function groupByLevel(items: TemplateItem[]): { level: Level; label: string; items: TemplateItem[] }[] {
  return LEVEL_ORDER.map((level) => ({ level, label: LEVEL_LABEL[level], items: items.filter((i) => i.level === level) })).filter((g) => g.items.length > 0)
}

/** Tarjeta de estado del maestro-detalle (V43): "N publicadas". */
export function publishedStatus(count: number): { configured: boolean; text: string } {
  if (count === 0) return { configured: false, text: "Ninguna publicada" }
  return { configured: true, text: plural(count, "publicada", "publicadas") }
}

export type Usage = { totalAthletes: number; athletes: { athleteId: string; name: string; sessions: number }[] }

/** Resumen de "quién la usa": deja claro que cuenta copias activas, no la plantilla en sí. */
export function usageSummary(u: Usage | null | undefined): string {
  if (!u) return ""
  if (u.totalAthletes === 0) return "Nadie la usa ahora: ningún atleta tiene una copia activa derivada de esta plantilla."
  return `${plural(u.totalAthletes, "atleta tiene", "atletas tienen")} una copia activa derivada de esta plantilla.`
}

export function usageLine(a: Usage["athletes"][number]): string {
  return plural(a.sessions, "sesión pendiente", "sesiones pendientes")
}

/** Aviso del diálogo de despublicar: lo ya asignado no cambia (V33). */
export function unpublishWarning(name: string, usage: Usage | null | undefined): string {
  const base = `"${name}" dejará de estar visible para el equipo y volverá a ser personal de quien la creó.`
  const tail = " Lo ya asignado a atletas no cambia: son copias."
  if (usage && usage.totalAthletes > 0) return `${base}${tail} Hoy ${plural(usage.totalAthletes, "atleta la usa", "atletas la usan")}.`
  return `${base}${tail}`
}
