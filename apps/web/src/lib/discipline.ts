// Disciplina de una rutina o sesión. Las de resistencia (swim|bike|run) traen en `content` un
// placeholder `{ v: 1, items: [] }` y el contenido real en `endurance` (D27/D33): la web nunca debe
// decidir por `content.items` vacío, sino por esta función.

export type DisciplineLike = {
  discipline?: string | null
  endurance?: unknown
}

/** true si es de resistencia: disciplina distinta de `strength` o contenido `endurance` presente. */
export function isEndurance(x: DisciplineLike | string | null | undefined): boolean {
  if (x == null) return false
  if (typeof x === "string") return x !== "strength"
  if (x.endurance != null) return true
  return x.discipline != null && x.discipline !== "strength"
}
