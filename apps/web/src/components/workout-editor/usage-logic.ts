// Textos del aviso de uso (docs/diseno/editor-entrenamientos.md §2.1). Sin React; probado en test/workout-editor-logic.test.ts.

export type UsageParts = {
  /** Texto antes de la primera parte en negritas ("Asignado a "); vacío si solo hay planes (el componente antepone "En "). */
  lead: string
  /** "5 atletas" / "1 atleta"; null si no hay. */
  athletes: string | null
  /** "2 planes" / "1 plan"; null si no hay. */
  plans: string | null
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** null si el entrenamiento no está en uso (no se muestra la línea). */
export function usageText(athletes: number, plans: number): UsageParts | null {
  if (athletes <= 0 && plans <= 0) return null
  return {
    lead: athletes > 0 ? "Asignado a " : "",
    athletes: athletes > 0 ? plural(athletes, "atleta", "atletas") : null,
    plans: plans > 0 ? plural(plans, "plan", "planes") : null,
  }
}
