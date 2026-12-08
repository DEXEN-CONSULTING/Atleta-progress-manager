// Lógica pura del catálogo del editor (columna de 312 px, popover del modo compacto y hoja móvil): filtros por
// chip y sugeridos. Sin React; probada con node:test (test/workout-editor-logic.test.ts).

import { deriveBodyZone, type BodyZone } from "@/lib/body-zones"

export type CatalogChip = "all" | "lower" | "push" | "pull" | "core" | "blocks"
export const STRENGTH_CHIPS: { key: CatalogChip; label: string }[] = [
  { key: "all", label: "Todos" }, { key: "lower", label: "Pierna" }, { key: "push", label: "Empuje" },
  { key: "pull", label: "Tirón" }, { key: "core", label: "Core" }, { key: "blocks", label: "Bloques" },
]

export type CatalogExercise = {
  id: string
  name: string
  movementPatterns: string[]
  muscles: { muscleName: string; muscleGroupName: string; bodyZone: "upper" | "lower" | "core"; role: string }[]
}

export const exerciseZone = (e: Pick<CatalogExercise, "muscles">): BodyZone | null => deriveBodyZone(e.muscles)

/** ¿El ejercicio entra en el chip? "Bloques" no lista ejercicios (muestra el circuito). */
export function matchesChip(e: CatalogExercise, chip: CatalogChip): boolean {
  switch (chip) {
    case "all": return true
    case "lower": return exerciseZone(e) === "lower" || e.movementPatterns.includes("squat") || e.movementPatterns.includes("hinge")
    case "push": return e.movementPatterns.includes("push")
    case "pull": return e.movementPatterns.includes("pull")
    case "core": return exerciseZone(e) === "core" || e.movementPatterns.includes("core")
    case "blocks": return false
  }
}

/**
 * Sugeridos según lo que ya hay en el flujo: ejercicios que no están usados y que trabajan la zona del cuerpo
 * dominante del flujo (o, si el flujo está vacío, ninguno). Como máximo `limit`, en el orden del catálogo.
 */
export function suggestExercises<T extends CatalogExercise>(pool: T[], usedIds: Set<string>, usedExercises: CatalogExercise[], limit = 4): T[] {
  if (usedExercises.length === 0) return []
  const count = new Map<BodyZone, number>()
  for (const e of usedExercises) {
    const z = exerciseZone(e)
    if (z) count.set(z, (count.get(z) ?? 0) + 1)
  }
  const dominant = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (!dominant) return []
  return pool.filter((e) => !usedIds.has(e.id) && exerciseZone(e) === dominant).slice(0, limit)
}

/** Etiqueta corta del chip de grupo muscular de una tarjeta ("Pierna", "Core"…). */
export const ZONE_CHIP_LABEL: Record<BodyZone, string> = { lower: "Pierna", upper: "Tren superior", core: "Core", full_body: "Cuerpo completo" }
