// Etiquetas y ayudas puras del catálogo de ejercicios de la Biblioteca.

export const PATTERN_KEYS = ["push", "pull", "squat", "hinge", "carry", "rotation", "isometric", "mobility", "core"] as const
export const PATTERN_LABELS: Record<string, string> = {
  push: "Empuje", pull: "Jalón", squat: "Sentadilla", hinge: "Bisagra",
  carry: "Cargada", rotation: "Rotación", isometric: "Isométrico", mobility: "Movilidad", core: "Core",
}
export const DIFFICULTY_LABELS = { beginner: "Principiante", intermediate: "Intermedio", advanced: "Avanzado" } as const
export const ZONE_OPTIONS = [
  { key: "upper", label: "Tren superior" },
  { key: "lower", label: "Tren inferior" },
  { key: "core", label: "Core" },
] as const

/** Hasta 2 músculos primarios, separados por coma. */
export function primaryMuscleNames(muscles: { muscleName: string; role: string }[], max = 2): string {
  const names = muscles.filter((m) => m.role === "primary").map((m) => m.muscleName)
  return names.slice(0, max).join(", ") + (names.length > max ? ` +${names.length - max}` : "")
}

const ZONE_TEXT: Record<string, string> = { lower: "Pierna", upper: "Tren superior", core: "Core", full_body: "Cuerpo completo" }

/** Línea "Pierna · Core" a partir del perfil por zonas (solo zonas con ≥15% de las series). Vacía si no hay datos. */
export function muscleSummary(profile: { shares: { zone: string; share: number }[] } | null | undefined): string {
  const parts = (profile?.shares ?? []).filter((s) => s.share >= 0.15).slice(0, 3).map((s) => ZONE_TEXT[s.zone]).filter(Boolean)
  return parts.join(" · ")
}
