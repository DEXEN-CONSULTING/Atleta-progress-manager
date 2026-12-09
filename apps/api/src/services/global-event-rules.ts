// Reglas puras de los eventos globales (flag `events`): esquemas, etiquetas y fechas. Sin base de datos.
// La web importa el mismo catálogo de etiquetas en `apps/web/src/lib/events.ts` (copia pequeña: son solo presets).

import { z } from "zod"
import { effectiveFromSchema } from "./athlete-zones-schema"

export const MAX_EVENT_NAME_CHARS = 120
export const MAX_EVENT_DESCRIPTION_CHARS = 2000
export const MAX_EVENT_DAYS = 90
export const MAX_EVENT_TAGS = 6
export const MAX_TAG_CHARS = 30
// Tope en caracteres del data URL (la web reduce la imagen antes de enviarla)
export const MAX_THUMB_CHARS = 120_000
export const MAX_IMAGE_CHARS = 700_000

export const EVENT_VISIBILITIES = ["public", "team", "athlete"] as const
export type EventVisibility = (typeof EVENT_VISIBILITIES)[number]

/** Etiquetas predefinidas: deporte y sus combinaciones. El resto de etiquetas son texto libre. */
export const EVENT_TAG_PRESETS = ["swim", "bike", "run", "swim_bike", "swim_run", "bike_run", "triathlon"] as const
export type EventTagPreset = (typeof EVENT_TAG_PRESETS)[number]
const PRESET_SET = new Set<string>(EVENT_TAG_PRESETS)

/** Quita espacios sobrantes, descarta vacías y repetidas (sin distinguir mayúsculas) y pasa a clave las predefinidas. */
export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of tags) {
    const t = raw.replace(/\s+/g, " ").trim()
    if (!t) continue
    const lower = t.toLowerCase()
    const value = PRESET_SET.has(lower) ? lower : t
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value)
  }
  return out
}

const DAY_MS = 86_400_000
/** Días que cubre el evento, inclusivos (un evento de un día = 1). */
export function eventDays(startDate: string, endDate: string): number {
  return Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / DAY_MS) + 1
}

/** Mensaje de error de las fechas, o null si son válidas. */
export function eventDatesError(startDate: string, endDate: string): string | null {
  if (endDate < startDate) return "El evento no puede terminar antes de empezar"
  if (eventDays(startDate, endDate) > MAX_EVENT_DAYS) return `El evento no puede durar más de ${MAX_EVENT_DAYS} días`
  return null
}

/** El evento cubre `[from, to]` en algún día (rangos inclusivos). */
export const overlapsRange = (e: { startDate: string; endDate: string }, from: string, to: string) => e.startDate <= to && e.endDate >= from

const IMAGE_URL = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/
const imageSchema = (max: number) =>
  z.string().max(max, "La imagen es demasiado grande").regex(IMAGE_URL, "La imagen debe ser JPG, PNG o WebP")

export const eventFieldsSchema = z.object({
  name: z.string().trim().min(1, "Escribe el nombre del evento").max(MAX_EVENT_NAME_CHARS),
  description: z.string().trim().max(MAX_EVENT_DESCRIPTION_CHARS).nullish(),
  startDate: effectiveFromSchema,
  endDate: effectiveFromSchema,
  visibility: z.enum(EVENT_VISIBILITIES).default("public"),
  athleteId: z.string().min(1).nullish(),
  tags: z
    .array(z.string().trim().min(1).max(MAX_TAG_CHARS))
    .max(MAX_EVENT_TAGS * 2)
    .default([])
    .transform(normalizeTags)
    .refine((t) => t.length <= MAX_EVENT_TAGS, `Máximo ${MAX_EVENT_TAGS} etiquetas`),
  imageThumbDataUrl: imageSchema(MAX_THUMB_CHARS).nullish(),
  imageDataUrl: imageSchema(MAX_IMAGE_CHARS).nullish(),
})

export type EventFields = z.infer<typeof eventFieldsSchema>

/** Reglas entre campos (fechas, atleta según la visibilidad, imagen completa con su miniatura). Mensaje o null. */
export function eventFieldsError(e: Pick<EventFields, "startDate" | "endDate" | "visibility" | "athleteId"> & { imageThumbDataUrl?: string | null; imageDataUrl?: string | null }): string | null {
  const dates = eventDatesError(e.startDate, e.endDate)
  if (dates) return dates
  if (e.visibility === "athlete" && !e.athleteId) return "Elige el atleta del evento"
  if (e.visibility !== "athlete" && e.athleteId) return "Solo un evento para un atleta lleva atleta"
  if (!!e.imageDataUrl !== !!e.imageThumbDataUrl) return "La imagen y su miniatura van juntas"
  return null
}
