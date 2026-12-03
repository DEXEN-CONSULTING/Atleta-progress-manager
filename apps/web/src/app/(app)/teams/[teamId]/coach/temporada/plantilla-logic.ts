// Lógica pura de la plantilla de temporada (T4.5, V50). Fechas YYYY-MM-DD en UTC. Refleja las reglas del API
// (services/season-template-rules.ts) para mostrar el resumen antes de aplicar; el API vuelve a validar todo.

import { addDays, isIsoDate, shortDate } from "../aplicar/aplicar-logic"

export const MAX_SEASON_DAYS = 380
export const MAX_TEMPLATE_ATHLETES = 30
export const MAX_NAME_CHARS = 120

type PhaseKind = "transition" | "base" | "build" | "specific" | "competition"
export type TemplateStructure = {
  phases: { kind: PhaseKind; startWeek: number; weeks: number }[]
  blocks: { planId: string; startWeek: number; phase?: PhaseKind }[]
  events: { label: string; weekOffset: number; priority: "A" | "B" | "C" }[]
}
export type TemplateRow = {
  id: string
  name: string
  description: string | null
  weeksCount: number
  visibility: "personal" | "team"
  level: string | null
  structure: TemplateStructure
}
export type Anchor = { startDate: string } | { competitionADate: string }
export type AnchorMode = "start" | "competition"
export type ApplyResult =
  | { athleteId: string; status: "created"; seasonId: string; assignmentIds: string[] }
  | { athleteId: string; status: "error"; message: string }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export const VISIBILITY_LABEL = { personal: "Personal", team: "Del equipo" } as const

/** "8 semanas · 2 fases · 1 competencia · 3 bloques de plan". */
export function structureSummary(t: Pick<TemplateRow, "weeksCount" | "structure">): string {
  const s = t.structure
  return [
    plural(t.weeksCount, "semana", "semanas"),
    plural(s.phases.length, "fase", "fases"),
    plural(s.events.length, "competencia", "competencias"),
    plural(s.blocks.length, "bloque de plan", "bloques de plan"),
  ].join(" · ")
}

export const hasAnchorEvent = (t: Pick<TemplateRow, "structure">) => t.structure.events.some((e) => e.priority === "A")

export function canSaveTemplate(name: string): { ok: boolean; reason: string | null } {
  const n = name.trim()
  if (!n) return { ok: false, reason: "Escribe un nombre." }
  if (n.length > MAX_NAME_CHARS) return { ok: false, reason: `Máximo ${MAX_NAME_CHARS} caracteres.` }
  return { ok: true, reason: null }
}

/** Nombre sugerido al guardar la temporada de un atleta como plantilla. */
export const suggestedTemplateName = (seasonName: string) => seasonName.trim().slice(0, MAX_NAME_CHARS)

export function buildAnchor(mode: AnchorMode, startDate: string, competitionADate: string): Anchor | null {
  if (mode === "start") return isIsoDate(startDate) ? { startDate } : null
  return isIsoDate(competitionADate) ? { competitionADate } : null
}

export type ApplyPreview = {
  startDate: string
  endDate: string
  weeks: number
  aDate: string | null
  eventDates: { label: string; date: string; priority: "A" | "B" | "C" }[]
  errors: string[]
}

/** Fechas resultantes de aplicar la plantilla con ese ancla. `errors` vacío = se puede aplicar. */
export function previewApply(t: TemplateRow, anchor: Anchor | null): ApplyPreview | null {
  if (!anchor) return null
  const a = t.structure.events.find((e) => e.priority === "A")
  const errors: string[] = []
  let startDate: string
  if ("startDate" in anchor) startDate = anchor.startDate
  else if (!a) {
    errors.push("La plantilla no tiene competencia A: elige una fecha de inicio.")
    startDate = anchor.competitionADate
  } else startDate = addDays(anchor.competitionADate, -a.weekOffset * 7)
  const endDate = addDays(startDate, t.weeksCount * 7 - 1)
  const days = Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000)
  if (days > MAX_SEASON_DAYS) errors.push(`La temporada no puede durar más de ${MAX_SEASON_DAYS} días.`)
  // Fases sin traslape y dentro de las semanas de la plantilla
  const phases = [...t.structure.phases].sort((x, y) => x.startWeek - y.startWeek)
  phases.forEach((p, i) => {
    if (p.startWeek + p.weeks > t.weeksCount) errors.push("Una fase de la plantilla queda fuera de la temporada.")
    const prev = phases[i - 1]
    if (prev && p.startWeek < prev.startWeek + prev.weeks) errors.push("Dos fases de la plantilla se traslapan.")
  })
  const eventDates = t.structure.events.map((e) => ({ label: e.label, date: addDays(startDate, e.weekOffset * 7), priority: e.priority }))
  return { startDate, endDate, weeks: t.weeksCount, aDate: eventDates.find((e) => e.priority === "A")?.date ?? null, eventDates, errors: [...new Set(errors)] }
}

export const rangeText = (p: Pick<ApplyPreview, "startDate" | "endDate">) => `${shortDate(p.startDate)} ${p.startDate.slice(0, 4)} – ${shortDate(p.endDate)} ${p.endDate.slice(0, 4)}`

export function canApply(args: { template: TemplateRow | null; athleteIds: readonly string[]; mode: AnchorMode; startDate: string; competitionADate: string }): { ok: boolean; reason: string | null; preview: ApplyPreview | null } {
  const { template, athleteIds, mode, startDate, competitionADate } = args
  if (!template) return { ok: false, reason: "Elige una plantilla.", preview: null }
  if (athleteIds.length === 0) return { ok: false, reason: "Elige al menos un atleta.", preview: null }
  if (athleteIds.length > MAX_TEMPLATE_ATHLETES) return { ok: false, reason: `Máximo ${MAX_TEMPLATE_ATHLETES} atletas por aplicación.`, preview: null }
  if (mode === "competition" && !hasAnchorEvent(template)) return { ok: false, reason: "La plantilla no tiene competencia A: usa una fecha de inicio.", preview: null }
  const preview = previewApply(template, buildAnchor(mode, startDate, competitionADate))
  if (!preview) return { ok: false, reason: mode === "start" ? "Elige la fecha de inicio." : "Elige la fecha de la competencia A.", preview: null }
  if (preview.errors.length) return { ok: false, reason: preview.errors[0]!, preview }
  return { ok: true, reason: null, preview }
}

export function resultSummary(results: readonly ApplyResult[]): { created: number; failed: number; text: string } {
  const created = results.filter((r) => r.status === "created").length
  const failed = results.length - created
  const text =
    failed === 0 ? `Se creó la temporada para ${plural(created, "atleta", "atletas")}.`
    : created === 0 ? `No se creó ninguna temporada (${plural(failed, "error", "errores")}).`
    : `Se creó para ${plural(created, "atleta", "atletas")}; ${plural(failed, "falló", "fallaron")}.`
  return { created, failed, text }
}

export function describeTemplateError(e: unknown): string {
  const code = (e as { data?: { code?: string } } | null)?.data?.code
  const msg = e instanceof Error ? e.message : ""
  if (code === "FORBIDDEN") return "Solo quien creó la plantilla o un coach del equipo puede hacerlo."
  if (code === "NOT_FOUND") return "La plantilla, la temporada o algún atleta ya no existe."
  if (code === "BAD_REQUEST" && msg) return msg
  return msg || "No se pudo completar la acción. Intenta de nuevo."
}

/** Plantillas ordenadas: primero las del equipo, luego las personales; por nombre. */
export function sortTemplates<T extends Pick<TemplateRow, "name" | "visibility">>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => (a.visibility === b.visibility ? a.name.localeCompare(b.name, "es") : a.visibility === "team" ? -1 : 1))
}

export type AthleteChoice = { userId: string; name: string }
type MemberLike = { userId: string; userName: string; role: string; selfAthlete: boolean }
export const athleteChoices = (members: readonly MemberLike[]): AthleteChoice[] =>
  members.filter((m) => m.role === "athlete" || m.selfAthlete).map((m) => ({ userId: m.userId, name: m.userName })).sort((a, b) => a.name.localeCompare(b.name, "es"))
