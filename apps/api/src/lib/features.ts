// Registro central de feature flags por usuario.
// Cada clave se activa con una allowlist en variables de entorno (sin migraciones):
//   FEATURE_<CLAVE>_USERS=correo@x.com,<user-id>,*   (el `*` la activa para todos)
//   FEATURE_ALL_USERS=correo@x.com                   (activa todas las claves)
// Sin variable, la función queda apagada. Ver docs/feature-flags.md.

import { TRPCError } from "@trpc/server"

export const FEATURES = [
  "evaluation",
  "progress",
  "ai_generator",
  "ai_routine_tweaks",
  "team_appearance",
  "share_links",
  "scheduled_sessions",
  "groups",
  // Conector MCP (Claude, ChatGPT…): endpoint /mcp, router mcp.* y la página "Conectar IA"
  "mcp",
  // Planes de entrenamiento multi-semana (router plans.* y sus herramientas MCP)
  "training_plans",
  // Multideporte: rutinas y sesiones de natación, ciclismo y carrera (contenido v2)
  "endurance",
  // Dashboard del coach (rediseño): ruta /teams/[teamId]/coach y su identidad visual
  "coach_dashboard",
  // Temporada del coach (F4): router seasons/events/tests y plantillas de temporada
  "seasons",
  // Eventos globales: vista Eventos del coach, inscripción de atletas y su marca en el calendario
  "events",
] as const
export type FeatureKey = (typeof FEATURES)[number]

// Una función que depende de otra solo se activa si la otra también lo está
const REQUIRES: Partial<Record<FeatureKey, FeatureKey[]>> = {
  progress: ["evaluation"],
  // Programar un plan crea sesiones con fecha futura
  training_plans: ["scheduled_sessions"],
  // La temporada periodiza resistencia y asigna planes
  seasons: ["endurance", "training_plans"],
  // La vista vive en el portal del coach
  events: ["coach_dashboard"],
}

type FeatureUser = { id: string; email: string }

function parseList(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean),
  )
}

function inAllowlist(user: FeatureUser, value: string | undefined): boolean {
  const list = parseList(value)
  return list.has("*") || list.has(user.id.toLowerCase()) || list.has(user.email.toLowerCase())
}

export function hasFeature(user: FeatureUser, key: FeatureKey): boolean {
  const enabled =
    inAllowlist(user, process.env.FEATURE_ALL_USERS) ||
    inAllowlist(user, process.env[`FEATURE_${key.toUpperCase()}_USERS`])
  if (!enabled) return false
  return (REQUIRES[key] ?? []).every((dep) => hasFeature(user, dep))
}

export function activeFeatures(user: FeatureUser): FeatureKey[] {
  return FEATURES.filter((key) => hasFeature(user, key))
}

export function assertFeature(user: FeatureUser, key: FeatureKey) {
  if (!hasFeature(user, key)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Esta función aún no está disponible para tu cuenta" })
  }
}
