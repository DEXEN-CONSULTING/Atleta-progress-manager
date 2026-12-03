// Reglas puras de la plantilla de temporada (T4.5, V50): de temporada a estructura en semanas relativas y de
// estructura a fechas reales (por fecha de inicio o por la fecha de la competencia A). Sin base de datos.
import { z } from "zod"
import { dayNumber, EVENT_PRIORITIES, isoDate, MAX_NAME_CHARS, MAX_PHASES, PHASE_KINDS, seasonDatesError, validatePhases, type PhaseInput } from "./season-rules"

export const MAX_TEMPLATE_WEEKS = 54
export const MAX_TEMPLATE_BLOCKS = 40
export const MAX_TEMPLATE_EVENTS = 20
export const MAX_TEMPLATE_ATHLETES = 30

const weekIndex = z.number().int().min(0).max(MAX_TEMPLATE_WEEKS - 1)

export const templateStructureSchema = z.object({
  phases: z.array(z.object({ kind: z.enum(PHASE_KINDS), startWeek: weekIndex, weeks: z.number().int().min(1).max(MAX_TEMPLATE_WEEKS) })).max(MAX_PHASES),
  blocks: z.array(z.object({ planId: z.string().uuid(), startWeek: weekIndex, phase: z.enum(PHASE_KINDS).optional() })).max(MAX_TEMPLATE_BLOCKS),
  events: z.array(z.object({ label: z.string().trim().min(1).max(MAX_NAME_CHARS), weekOffset: weekIndex, priority: z.enum(EVENT_PRIORITIES) })).max(MAX_TEMPLATE_EVENTS),
})
export type TemplateStructure = z.infer<typeof templateStructureSchema>

export const templateAnchorSchema = z.union([
  z.object({ startDate: isoDate }).strict(),
  z.object({ competitionADate: isoDate }).strict(),
])
export type TemplateAnchor = z.infer<typeof templateAnchorSchema>

export const addDays = (date: string, days: number): string => new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10)
const weekOf = (seasonStart: string, date: string) => Math.floor((dayNumber(date) - dayNumber(seasonStart)) / 7)

/** Fases (rangos de fechas) a semanas relativas. Si dos fases comparten semana, la segunda empieza en la siguiente; sin semanas se omite. */
export function phasesToWeeks(seasonStart: string, phases: readonly PhaseInput[], weeksCount: number): TemplateStructure["phases"] {
  const sorted = [...phases].sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0))
  const out: TemplateStructure["phases"] = []
  let nextFree = 0
  for (const p of sorted) {
    const start = Math.max(0, weekOf(seasonStart, p.startDate), nextFree)
    const end = Math.min(weeksCount - 1, weekOf(seasonStart, p.endDate))
    if (end < start) continue
    out.push({ kind: p.kind, startWeek: start, weeks: end - start + 1 })
    nextFree = end + 1
  }
  return out
}

/** Semanas de una temporada (1..54), contando la semana parcial final. */
export function seasonWeeks(startDate: string, endDate: string): number {
  return Math.min(MAX_TEMPLATE_WEEKS, Math.max(1, Math.ceil((dayNumber(endDate) - dayNumber(startDate) + 1) / 7)))
}

export type SeasonSnapshot = {
  season: { startDate: string; endDate: string }
  phases: PhaseInput[]
  events: { name: string; eventDate: string; priority: "A" | "B" | "C" }[]
  /** Asignaciones de plan con season_id (activas y con plan vigente). */
  blocks: { planId: string; startDate: string; phase: PhaseInput["kind"] | null }[]
}

/** Temporada existente a `weeksCount` + `structure` de plantilla. Eventos y bloques fuera de las semanas se omiten. */
export function seasonToStructure(snap: SeasonSnapshot): { weeksCount: number; structure: TemplateStructure } {
  const weeksCount = seasonWeeks(snap.season.startDate, snap.season.endDate)
  const start = snap.season.startDate
  const inRange = (w: number) => w >= 0 && w < weeksCount
  const structure: TemplateStructure = {
    phases: phasesToWeeks(start, snap.phases, weeksCount),
    blocks: snap.blocks
      .map((b) => ({ planId: b.planId, startWeek: weekOf(start, b.startDate), phase: b.phase ?? undefined }))
      .filter((b) => inRange(b.startWeek))
      .sort((a, b) => a.startWeek - b.startWeek),
    events: snap.events
      .map((e) => ({ label: e.name, weekOffset: weekOf(start, e.eventDate), priority: e.priority }))
      .filter((e) => inRange(e.weekOffset))
      .sort((a, b) => a.weekOffset - b.weekOffset),
  }
  // Una sola A (la más temprana conserva la A; las demás bajan a B) para que la plantilla siempre se pueda aplicar
  let seenA = false
  structure.events = structure.events.map((e) => {
    if (e.priority !== "A") return e
    if (seenA) return { ...e, priority: "B" as const }
    seenA = true
    return e
  })
  return { weeksCount, structure }
}

/** Fecha de inicio según el ancla; con la A, la semana de la competencia queda en `weekOffset` de la A. Mensaje si no se puede. */
export function resolveStartDate(structure: TemplateStructure, anchor: TemplateAnchor): { startDate: string } | { error: string } {
  if ("startDate" in anchor) return { startDate: anchor.startDate }
  const a = structure.events.find((e) => e.priority === "A")
  if (!a) return { error: "La plantilla no tiene una competencia A para anclar la fecha. Usa una fecha de inicio" }
  return { startDate: addDays(anchor.competitionADate, -a.weekOffset * 7) }
}

export type AppliedSeason = {
  startDate: string
  endDate: string
  phases: PhaseInput[]
  blocks: { planId: string; startDate: string; phase: PhaseInput["kind"] | null }[]
  events: { label: string; eventDate: string; priority: "A" | "B" | "C" }[]
}

/** Plantilla a fechas reales. Devuelve errores (traslape de fases, > 380 días, fase fuera de la temporada). */
export function buildAppliedSeason(structure: TemplateStructure, weeksCount: number, anchor: TemplateAnchor): { value: AppliedSeason; errors: [] } | { value: null; errors: string[] } {
  const resolved = resolveStartDate(structure, anchor)
  if ("error" in resolved) return { value: null, errors: [resolved.error] }
  const startDate = resolved.startDate
  const endDate = addDays(startDate, weeksCount * 7 - 1)
  const errors: string[] = []
  const dateError = seasonDatesError(startDate, endDate)
  if (dateError) errors.push(dateError)
  const phases: PhaseInput[] = structure.phases.map((p) => ({
    kind: p.kind,
    startDate: addDays(startDate, p.startWeek * 7),
    endDate: addDays(startDate, (p.startWeek + p.weeks) * 7 - 1),
  }))
  errors.push(...validatePhases(phases, { startDate, endDate }))
  if (structure.events.filter((e) => e.priority === "A").length > 1) errors.push("La plantilla tiene más de una competencia A")
  if (errors.length) return { value: null, errors }
  const phaseAt = (week: number) => structure.phases.find((p) => week >= p.startWeek && week < p.startWeek + p.weeks)?.kind ?? null
  return {
    errors: [],
    value: {
      startDate,
      endDate,
      phases,
      blocks: structure.blocks.map((b) => ({ planId: b.planId, startDate: addDays(startDate, b.startWeek * 7), phase: b.phase ?? phaseAt(b.startWeek) })),
      events: structure.events.map((e) => ({ label: e.label, eventDate: addDays(startDate, e.weekOffset * 7), priority: e.priority })),
    },
  }
}

export type ApplyAthleteResult =
  | { athleteId: string; status: "created"; seasonId: string; assignmentIds: string[] }
  | { athleteId: string; status: "error"; message: string }
