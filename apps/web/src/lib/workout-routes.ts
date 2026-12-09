// Rutas del entrenamiento (docs/diseno/editor-entrenamientos.md §2.0): la raíz es la vista previa de solo lectura y
// el editor vive en `/editar` (modo plantilla) o `/editar?sesion=<id>` (modo asignado). Lógica pura, sin React.

const base = (teamId: string, routineId: string) => `/teams/${teamId}/plantillas/${routineId}`

/** Vista previa de solo lectura de un entrenamiento. */
export const routinePreviewHref = (teamId: string, routineId: string) => base(teamId, routineId)

/** Editor de un entrenamiento; con `sessionId`, el de la copia asignada a un atleta. */
export function routineEditHref(teamId: string, routineId: string, sessionId?: string | null): string {
  const path = `${base(teamId, routineId)}/editar`
  return sessionId ? `${path}?sesion=${encodeURIComponent(sessionId)}` : path
}

/** Ruta vieja con `?sesion=<id>`: a dónde redirigir (replace) para no romper enlaces; null si no hay nada que redirigir. */
export function legacySessionRedirect(teamId: string, routineId: string, sessionParam: string | null | undefined): string | null {
  return sessionParam ? routineEditHref(teamId, routineId, sessionParam) : null
}

/** ¿La URL es la del editor de un entrenamiento (`/teams/:id/plantillas/:id/editar`)? En ella el portal no muestra el riel. */
export function isWorkoutEditorPath(pathname: string): boolean {
  return /^\/teams\/[^/]+\/plantillas\/[^/]+\/editar\/?$/.test(pathname)
}

/** Teclas que no deben disparar atajos de una letra: el foco está en un campo de texto. */
export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!el) return false
  const tag = (el.tagName ?? "").toUpperCase()
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!el.isContentEditable
}
