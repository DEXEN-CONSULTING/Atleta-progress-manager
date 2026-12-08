// Navegación del portal del coach (lógica pura, sin React): secciones, ítems y ítem activo por URL.

export type CoachNavKey = "inicio" | "calendario" | "atletas" | "biblioteca" | "eventos" | "miembros" | "ajustes"

export type CoachNavItem = { key: CoachNavKey; label: string; path: string; multisportOnly?: boolean; eventsOnly?: boolean }
export type CoachNavSection = { title: string; items: CoachNavItem[] }


/** `events`: el coach tiene el flag de eventos globales (muestra "Eventos"). */
export function coachNavSections(teamId: string, multisport: boolean, events = false): CoachNavSection[] {
  const base = `/teams/${teamId}`
  const all: CoachNavSection[] = [
    { title: "", items: [
      { key: "inicio", label: "Inicio", path: `${base}/coach` },
      { key: "calendario", label: "Calendario", path: `${base}/coach/calendario` },
      { key: "atletas", label: "Atletas", path: `${base}/atletas` },
      { key: "biblioteca", label: "Biblioteca", path: `${base}/coach/biblioteca` },
      { key: "eventos", label: "Eventos", path: `${base}/coach/eventos`, eventsOnly: true },
    ] },
    { title: "Cuenta", items: [
      { key: "miembros", label: "Miembros", path: `${base}/equipo` },
      { key: "ajustes", label: "Ajustes", path: `${base}/coach/ajustes` },
    ] },
  ]
  return all.map((s) => ({ ...s, items: s.items.filter((i) => (multisport || !i.multisportOnly) && (events || !i.eventsOnly)) }))
}

// Ítems de la barra inferior móvil (el resto va en "Más")
export const MOBILE_PRIMARY: CoachNavKey[] = ["inicio", "calendario", "atletas", "biblioteca"]

const BY_SECTION: Record<string, CoachNavKey | undefined> = {
  plantillas: "biblioteca",
  rutinas: "calendario",
  sesiones: "calendario",
  ejercicios: "biblioteca",
  explorar: "biblioteca",
  equipo: "miembros",
  atletas: "atletas",
  progreso: "atletas",
  apariencia: "ajustes",
}

const BY_COACH_SECTION = new Map<string, CoachNavKey>(Object.entries({
  inicio: "inicio",
  atletas: "atletas",
  zonas: "atletas",
  calendario: "calendario",
  temporada: "calendario",
  aplicar: "calendario",
  biblioteca: "biblioteca",
  constructor: "biblioteca",
  eventos: "eventos",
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

/**
 * Destino al pulsar un ítem de la barra: si ya estás en esa sección vuelves a su inicio;
 * si vienes de otra, regresas a donde la dejaste (última URL guardada de esa sección).
 */
export function coachNavTarget(item: { key: CoachNavKey; path: string }, active: CoachNavKey | null, saved: Partial<Record<CoachNavKey, string>>): string {
  if (item.key === active) return item.path
  return saved[item.key] ?? item.path
}
