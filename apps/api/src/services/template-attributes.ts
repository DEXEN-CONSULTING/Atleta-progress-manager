// Atributos de plantilla (D59): validación (zod con los catálogos de @atleta/endurance), conversión a columnas,
// filtros y proyección de salida. Compartido por plans.*, routines.* y seasonTemplates.* (y las herramientas MCP).
// Todo lo que toca atributos exige los deportes de resistencia habilitados (assertTemplateAttributesAccess): sin él nada cambia.

import {
  attributesFromColumns,
  MAX_TEMPLATE_CONTENT_TAGS,
  TEMPLATE_CONTENT_TAGS,
  TEMPLATE_DISTANCE_CODES,
  TEMPLATE_LEVELS,
  TEMPLATE_SPORTS,
  type TemplateAttributeColumns,
  type TemplateAttributes,
  type TemplateSport,
} from "@atleta/endurance"
import { and, arrayOverlaps, inArray, type SQL } from "drizzle-orm"
import type { PgColumn } from "drizzle-orm/pg-core"
import { z } from "zod"
import { assertEnduranceSports } from "../lib/sports"

const sport = z.enum(TEMPLATE_SPORTS)
const distance = z.enum(TEMPLATE_DISTANCE_CODES)
const level = z.enum(TEMPLATE_LEVELS)
const contentTag = z.enum(TEMPLATE_CONTENT_TAGS)

const levels = z
  .object({ swim: level.nullable().optional(), bike: level.nullable().optional(), run: level.nullable().optional() })
  .strict()

/**
 * Atributos de una plantilla al crear o editar. Parcial: lo que no se envía no cambia; `null` borra el valor
 * (`content: []` vacía los tags). El contenido se guarda ordenado según el catálogo y sin repetidos.
 */
export const templateAttributesInputSchema = z
  .object({
    sport: sport.nullable().optional(),
    distance: distance.nullable().optional(),
    levels: levels.optional(),
    content: z.array(contentTag).max(MAX_TEMPLATE_CONTENT_TAGS).optional(),
  })
  .strict()
export type TemplateAttributesInput = z.infer<typeof templateAttributesInputSchema>

/** Filtros de las listas (todos opcionales; varios valores = cualquiera de ellos; entre filtros = todos). */
export const templateAttributeFilterShape = {
  sports: z.array(sport).max(TEMPLATE_SPORTS.length).optional(),
  distances: z.array(distance).max(TEMPLATE_DISTANCE_CODES.length).optional(),
  levelsSwim: z.array(level).max(TEMPLATE_LEVELS.length).optional(),
  levelsBike: z.array(level).max(TEMPLATE_LEVELS.length).optional(),
  levelsRun: z.array(level).max(TEMPLATE_LEVELS.length).optional(),
  contentTags: z.array(contentTag).max(MAX_TEMPLATE_CONTENT_TAGS).optional(),
}
export const templateAttributeFilterSchema = z.object(templateAttributeFilterShape)
export type TemplateAttributeFilters = z.infer<typeof templateAttributeFilterSchema>

/** ¿El filtro trae algún criterio? */
export const hasAttributeFilters = (f: TemplateAttributeFilters): boolean =>
  Boolean(f.sports?.length || f.distances?.length || f.levelsSwim?.length || f.levelsBike?.length || f.levelsRun?.length || f.contentTags?.length)

/** Guardar o filtrar por atributos necesita algún deporte de resistencia habilitado (la API rechaza con FORBIDDEN aunque la UI esté oculta). */
export function assertTemplateAttributesAccess(): void {
  assertEnduranceSports()
}

/** Columnas a escribir (solo las enviadas). Contenido: sin repetidos y en el orden del catálogo. */
export type TemplateAttributeColumnChanges = Partial<Omit<TemplateAttributeColumns, "sport"> & { sport: TemplateSport | null }>
export function attributesToColumns(a: TemplateAttributesInput): TemplateAttributeColumnChanges {
  const out: TemplateAttributeColumnChanges = {}
  if (a.sport !== undefined) out.sport = a.sport
  if (a.distance !== undefined) out.distance = a.distance
  if (a.levels?.swim !== undefined) out.levelSwim = a.levels.swim
  if (a.levels?.bike !== undefined) out.levelBike = a.levels.bike
  if (a.levels?.run !== undefined) out.levelRun = a.levels.run
  if (a.content !== undefined) out.contentTags = TEMPLATE_CONTENT_TAGS.filter((t) => a.content!.includes(t))
  return out
}

/** ¿El input cambia algo? (para validar "no hay cambios" y exigir deportes de resistencia solo cuando hay atributos) */
export const hasAttributeChanges = (a: TemplateAttributesInput | undefined): boolean => a !== undefined && Object.keys(attributesToColumns(a)).length > 0

type AttributeTable = {
  sport: PgColumn
  distance: PgColumn
  levelSwim: PgColumn
  levelBike: PgColumn
  levelRun: PgColumn
  contentTags: PgColumn
}

/** Condiciones SQL de los filtros sobre cualquiera de las tres tablas con atributos. */
export function attributeConditions(t: AttributeTable, f: TemplateAttributeFilters): SQL[] {
  const out: SQL[] = []
  if (f.sports?.length) out.push(inArray(t.sport, f.sports))
  if (f.distances?.length) out.push(inArray(t.distance, f.distances))
  if (f.levelsSwim?.length) out.push(inArray(t.levelSwim, f.levelsSwim))
  if (f.levelsBike?.length) out.push(inArray(t.levelBike, f.levelsBike))
  if (f.levelsRun?.length) out.push(inArray(t.levelRun, f.levelsRun))
  if (f.contentTags?.length) out.push(arrayOverlaps(t.contentTags, f.contentTags))
  return out
}

/** Atajo: `and(...)` de las condiciones (undefined si no hay filtros). */
export const attributeWhere = (t: AttributeTable, f: TemplateAttributeFilters): SQL | undefined => and(...attributeConditions(t, f))

/** Proyección de salida: `attributes` agrupado (el mismo en planes, plantillas de temporada y rutinas). */
export function toAttributes(row: TemplateAttributeColumns): TemplateAttributes {
  return attributesFromColumns(row)
}
