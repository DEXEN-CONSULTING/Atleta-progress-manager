// Atributos de plantilla en las herramientas MCP (D59): deporte, distancia, nivel por disciplina y contenido.
// Solo se publican con el flag `endurance`; sin él las herramientas son byte-idénticas a las de siempre
// (los helpers devuelven {} y los procedimientos tRPC rechazan los atributos con FORBIDDEN).

import { attributesFromColumns, hasTemplateAttributes, type TemplateAttributeColumns } from "@atleta/endurance"
import { z } from "zod"
import { templateAttributeFilterSchema, templateAttributesInputSchema } from "../../services/template-attributes"
import type { McpToolContext } from "../types"

// Schemas PUBLICADOS mínimos (tools/list tiene un presupuesto de peso, ver server.test.ts): un objeto abierto y la
// forma en la descripción; los valores permitidos están en atleta://guia/resistencia §10. La validación completa con los
// catálogos la hace el procedimiento tRPC (templateAttributesInputSchema) y devuelve el error con la ruta del campo.
export const ATTRIBUTES_HELP = "Clasificación { sport?, distance?, levels?: {swim?,bike?,run?}, content?: [] }; lo no enviado no cambia, null borra. Valores: atleta://guia/resistencia §10"

export const ATTRIBUTE_FILTERS_HELP = "Filtros { sports?, distances?, levelsSwim?, levelsBike?, levelsRun?, contentTags? } (listas: cualquiera de sus valores; entre filtros, todos). Valores: atleta://guia/resistencia §10"

/** `attributes` para create/update: solo con el flag `endurance`. */
export function attributesInput(ctx: McpToolContext): { attributes: z.ZodOptional<typeof templateAttributesInputSchema> } {
  // El tipo es el de la API (completo); el publicado es compacto. Sin el flag el campo no existe (patrón de onlyWithEndurance)
  return (ctx.features.has("endurance") ? { attributes: z.object({}).passthrough().optional().describe(ATTRIBUTES_HELP) } : {}) as never
}

/** `attributeFilters` para list_*: solo con el flag `endurance`. */
export function attributeFiltersInput(ctx: McpToolContext): { attributeFilters: z.ZodOptional<typeof templateAttributeFilterSchema> } {
  return (ctx.features.has("endurance") ? { attributeFilters: z.object({}).passthrough().optional().describe(ATTRIBUTE_FILTERS_HELP) } : {}) as never
}

/** `{ attributes }` de una fila con las columnas de atributos (solo con el flag y si tiene alguno). */
export function attributesField(ctx: McpToolContext, row: TemplateAttributeColumns): { attributes?: ReturnType<typeof attributesFromColumns> } {
  if (!ctx.features.has("endurance")) return {}
  const attributes = attributesFromColumns(row)
  return hasTemplateAttributes(attributes) ? { attributes } : {}
}
