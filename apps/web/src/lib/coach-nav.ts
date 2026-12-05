// Navegación del portal del coach (lógica pura, sin React): secciones, ítems y ítem activo por URL.

export type CoachNavKey =
  | "inicio" | "atletas" | "zonas" | "temporada" | "asignados"
  | "biblioteca" | "entrenamientos" | "ejercicios" | "miembros" | "ajustes"

export type CoachNavItem = { key: CoachNavKey; label: string; path: string; multisportOnly?: boolean }
export type CoachNavSection = { title: string; items: CoachNavItem[] }


export function coachNavSections(teamId: string, multisport: boolean): CoachNavSection[] {
  const base = `/teams/${teamId}`
  const all: CoachNavSection[] = [
    { title: "Equipo", items: [
      { key: "inicio", label: "Inicio", path: `${base}/coach` },
      { key: "atletas", label: "Atletas", path: `${base}/atletas`, multisportOnly: true },
      { key: "zonas", label: "Zonas", path: `${base}/coach/zonas`, multisportOnly: true },
    ] },
    { title: "Planificación", items: [
      { key: "temporada", label: "Temporada", path: `${base}/coach/temporada` },
      { key: "asignados", label: "Asignados", path: `${base}/rutinas` },
    ] },
    { title: "Biblioteca", items: [
      { key: "biblioteca", label: "Biblioteca", path: `${base}/coach/biblioteca` },
      { key: "entrenamientos", label: "Entrenamientos", path: `${base}/plantillas` },
      { key: "ejercicios", label: "Ejercicios", path: `${base}/ejercicios` },
    ] },
    { title: "Cuenta", items: [
      { key: "miembros", label: "Miembros", path: `${base}/equipo` },
      { key: "ajustes", label: "Ajustes", path: `${base}/coach/ajustes` },
    ] },
  ]
  return all.map((s) => ({ ...s, items: s.items.filter((i) => multisport || !i.multisportOnly) }))
}

// Ítems de la barra inferior móvil (el resto va en "Más")
export const MOBILE_PRIMARY: CoachNavKey[] = ["inicio", "atletas", "temporada", "biblioteca"]

const BY_SECTION: Record<string, CoachNavKey | undefined> = {
  plantillas: "entrenamientos",
  rutinas: "asignados",
  sesiones: "asignados",
  ejercicios: "ejercicios",
  explorar: "ejercicios",
  equipo: "miembros",
  atletas: "atletas",
  progreso: "atletas",
  apariencia: "ajustes",
}

const BY_COACH_SECTION = new Map<string, CoachNavKey>(Object.entries({
  inicio: "inicio",
  atletas: "atletas",
  zonas: "zonas",
  temporada: "temporada",
  aplicar: "temporada",
  biblioteca: "biblioteca",
  constructor: "biblioteca",
  ajustes: "ajustes",
} as Record<string, CoachNavKey>))

/** Ítem de navegación activo según la URL (`/teams/:id/<sección>/...`). */
export function activeCoachNavKey(pathname: string): CoachNavKey | null {
  const m = pathname.match(/^\/teams\/[^/]+\/([^/]+)(?:\/([^/]+))?/)
  if (!m) return null
  const [, section, sub] = m
  if (section === "coach") return sub ? BY_COACH_SECTION.get(sub) ?? null : "inicio"
  return BY_SECTION[section!] ?? null
}

export function teamIdFromPath(pathname: string): string | null {
  return pathname.match(/^\/teams\/([^/]+)/)?.[1] ?? null
}
