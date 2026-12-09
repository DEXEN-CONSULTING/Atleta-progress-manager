// Reglas puras de temporada (T4.2): esquemas zod, traslape de fases y A única. Sin base de datos.
import { z } from "zod"
import { addDays } from "./plan-calendar"
import { effectiveFromSchema, zoneDisciplineSchema, zoneReferenceSchema } from "./athlete-zones-schema"

export const MAX_SEASON_DAYS = 380
export const MAX_PHASES = 12
export const MAX_NAME_CHARS = 120
export const MAX_NOTES_CHARS = 2000

export const PHASE_KINDS = ["transition", "base", "build", "specific", "competition"] as const
export const EVENT_MODALITIES = ["triathlon", "duathlon", "aquathlon", "swim", "bike", "run", "other", "hyrox"] as const
export const EVENT_PRIORITIES = ["A", "B", "C"] as const
export const TEST_KINDS = ["ftp", "threshold_pace", "css", "hr_max", "other"] as const

export const isoDate = effectiveFromSchema
const name = z.string().trim().min(1).max(MAX_NAME_CHARS)
const notes = z.string().trim().max(MAX_NOTES_CHARS)

export const phaseInputSchema = z
  .object({ kind: z.enum(PHASE_KINDS), startDate: isoDate, endDate: isoDate })
  .strict()
export type PhaseInput = z.infer<typeof phaseInputSchema>

export const seasonBaseSchema = z.object({
  name,
  startDate: isoDate,
  endDate: isoDate,
  status: z.enum(["draft", "active"]).default("draft"),
})

export const eventBaseSchema = z.object({
  name,
  eventDate: isoDate,
  modality: z.enum(EVENT_MODALITIES),
  distanceLabel: z.string().trim().min(1).max(60).nullish(),
  location: z.string().trim().min(1).max(160).nullish(),
  notes: notes.nullish(),
})

export const testBaseSchema = z.object({
  discipline: zoneDisciplineSchema, // swim | bike | run: fuerza prohibida
  kind: z.enum(TEST_KINDS),
  testDate: isoDate,
  notes: notes.nullish(),
})
export const testResultSchema = zoneReferenceSchema

const DAY_MS = 86_400_000
export const dayNumber = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS)

/** Mensaje de error de fechas de temporada, o null si son válidas. */
export function seasonDatesError(startDate: string, endDate: string): string | null {
  if (endDate < startDate) return "La temporada no puede terminar antes de empezar"
  if (dayNumber(endDate) - dayNumber(startDate) > MAX_SEASON_DAYS) return `La temporada no puede durar más de ${MAX_SEASON_DAYS} días`
  return null
}

/** Valida un conjunto final de fases: rango propio, dentro de la temporada y sin traslape. Devuelve mensajes. */
export function validatePhases(phases: readonly PhaseInput[], season: { startDate: string; endDate: string }): string[] {
  const errors: string[] = []
  if (phases.length > MAX_PHASES) errors.push(`Máximo ${MAX_PHASES} fases por temporada`)
  for (const p of phases) {
    if (p.endDate < p.startDate) errors.push(`La fase ${p.kind} termina antes de empezar`)
    else if (p.startDate < season.startDate || p.endDate > season.endDate) {
      errors.push(`La fase ${p.kind} (${p.startDate} a ${p.endDate}) queda fuera de la temporada (${season.startDate} a ${season.endDate})`)
    }
  }
  const sorted = sortPhases(phases)
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!
    const cur = sorted[i]!
    if (cur.startDate <= prev.endDate) {
      errors.push(`Las fases ${prev.kind} (${prev.startDate} a ${prev.endDate}) y ${cur.kind} (${cur.startDate} a ${cur.endDate}) se traslapan`)
    }
  }
  return errors
}

export function sortPhases<T extends { startDate: string; endDate: string }>(phases: readonly T[]): T[] {
  return [...phases].sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : a.endDate < b.endDate ? -1 : a.endDate > b.endDate ? 1 : 0))
}

/** ¿Asignar `priority` a `eventId` deja dos A en la temporada? Devuelve el id de la A existente que choca, o null. */
export function conflictingA(
  existing: readonly { eventId: string; priority: (typeof EVENT_PRIORITIES)[number] }[],
  eventId: string,
  priority: (typeof EVENT_PRIORITIES)[number],
): string | null {
  if (priority !== "A") return null
  return existing.find((e) => e.priority === "A" && e.eventId !== eventId)?.eventId ?? null
}

const RESULT_FIELD: Partial<Record<(typeof TEST_KINDS)[number], keyof z.infer<typeof testResultSchema>>> = {
  ftp: "ftp",
  threshold_pace: "thresholdPaceSecondsPerKm",
  css: "cssSecondsPer100m",
  hr_max: "hrMax",
}

/** El resultado debe traer el dato propio del tipo de test (FTP, ritmo de umbral, CSS o FC máx.). Mensaje o null. */
export function testResultError(kind: (typeof TEST_KINDS)[number], result: z.infer<typeof testResultSchema>): string | null {
  const field = RESULT_FIELD[kind]
  if (field && result[field] === undefined) return `El resultado de un test ${kind} debe incluir ${field}`
  if (!field && Object.keys(result).length === 0) return "El resultado no puede estar vacío"
  return null
}

const ZONE_KIND_DISCIPLINE: Partial<Record<(typeof TEST_KINDS)[number], string[]>> = {
  ftp: ["bike"],
  threshold_pace: ["run"],
  css: ["swim"],
  hr_max: ["swim", "bike", "run"],
}

/** ¿Puede un test proponer zonas? Mensaje de error o null (T4.3). Solo mira estado, tipo, disciplina y dato. */
export function zoneProposalError(t: {
  status: "planned" | "done" | "cancelled"
  kind: (typeof TEST_KINDS)[number]
  discipline: string
  result: z.infer<typeof testResultSchema> | null
}): string | null {
  if (t.status !== "done") return "Solo un test hecho puede proponer zonas"
  if (t.discipline === "strength") return "La fuerza no tiene zonas"
  const allowed = ZONE_KIND_DISCIPLINE[t.kind]
  if (!allowed) return "Un test de tipo 'otro' no propone zonas"
  if (!allowed.includes(t.discipline)) return `Un test ${t.kind} no propone zonas de ${t.discipline}`
  if (!t.result) return "El test no tiene resultado"
  return testResultError(t.kind, t.result)
}

/**
 * Si dos mesociclos se empalman, manda el que empieza después (es el que sobrescribió al otro): el anterior se corta el día
 * antes de que empiece el nuevo y, si queda sin ningún día, desaparece. Entrada ordenada por inicio.
 */
export function cutOverwrittenMesocycles<T extends { startDate: string; endDate: string }>(list: readonly T[]): T[] {
  const sorted = [...list].sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0))
  const out: T[] = []
  sorted.forEach((m, i) => {
    // El primer mesociclo posterior (o del mismo inicio, el último de ellos) que lo pisa
    const next = sorted.slice(i + 1).find((n) => n.startDate <= m.endDate)
    if (!next) return void out.push(m)
    const end = next.startDate > m.startDate ? addDays(next.startDate, -1) : null
    if (end) out.push({ ...m, endDate: end })
  })
  return out
}
