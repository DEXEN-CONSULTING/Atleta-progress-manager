// Última URL de la Biblioteca (pestaña + filtros + búsqueda) por equipo. Los detalles que se abren desde ella
// (plan, entrenamiento, ejercicio) la usan como destino de su "ruta", para volver exactamente a donde estaba la persona.

import type { BibTab } from "./logic"

const key = (teamId: string) => `atleta.biblioteca.${teamId}`

export function rememberLibraryUrl(teamId: string, url: string) {
  try { sessionStorage.setItem(key(teamId), url) } catch { /* modo privado: se usa el destino por defecto */ }
}

/** URL guardada de esa pestaña, o la pestaña sin filtros. */
export function libraryUrl(teamId: string, tab: BibTab): string {
  const base = `/teams/${teamId}/coach/biblioteca?tab=${tab}`
  if (typeof window === "undefined") return base
  try {
    const saved = sessionStorage.getItem(key(teamId))
    if (saved && (saved === base || saved.startsWith(`${base}&`))) return saved
  } catch { /* ignorar */ }
  return base
}
