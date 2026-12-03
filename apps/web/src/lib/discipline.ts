// Disciplina de una rutina o sesión. Las de resistencia (swim|bike|run) traen en `content` un
// placeholder `{ v: 1, items: [] }` y el contenido real en `endurance` (D27/D33): la web nunca debe
// decidir por `content.items` vacío, sino por esta función.

export type DisciplineLike = {
  discipline?: string | null
  endurance?: unknown
}

export const DISCIPLINE_LABEL: Record<string, string> = {
  strength: "Fuerza",
  swim: "Natación",
  bike: "Ciclismo",
  run: "Carrera",
}

/** true si es de resistencia: disciplina distinta de `strength` o contenido `endurance` presente. */
export function isEndurance(x: DisciplineLike | string | null | undefined): boolean {
  if (x == null) return false
  if (typeof x === "string") return x !== "strength"
  if (x.endurance != null) return true
  return x.discipline != null && x.discipline !== "strength"
}

export function disciplineLabel(discipline: string | null | undefined): string {
  return DISCIPLINE_LABEL[discipline ?? "strength"] ?? "Resistencia"
}

/** Duración y distancia en una línea ("≈ 45 min · 8,5 km"); vacío si la estimación no trae datos. */
export function formatEstimateInline(
  e: { durationSeconds?: number | null; distanceMeters?: number | null; estimated?: boolean | null } | null | undefined,
): string {
  if (!e) return ""
  const parts: string[] = []
  const secs = e.durationSeconds ?? 0
  if (secs > 0) {
    const min = Math.round(secs / 60)
    parts.push(min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min` : `${Math.max(min, 1)} min`)
  }
  const m = e.distanceMeters ?? 0
  if (m > 0) parts.push(m >= 1000 ? `${(m / 1000).toFixed(1).replace(".", ",")} km` : `${Math.round(m)} m`)
  if (parts.length === 0) return ""
  return `${e.estimated ? "≈ " : ""}${parts.join(" · ")}`
}
