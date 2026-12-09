import { z } from "zod"
import {
  applyTemplate,
  createTemplateFromSeason,
  deleteTemplate,
  listTemplates,
  loadTemplate,
  setTemplatePublished,
  templateApplyInputSchema,
  templateBaseSchema,
  updateTemplate,
} from "../services/season-templates"
import { assertTemplateAttributesAccess, hasAttributeChanges, hasAttributeFilters, templateAttributeFilterSchema, templateAttributesInputSchema } from "../services/template-attributes"
import { MAX_NAME_CHARS, MAX_NOTES_CHARS } from "../services/season-rules"
import { todayUtc } from "../services/session-assign"
import { protectedProcedure, router } from "../trpc"

// Plantillas de temporada (T4.5). Solo coach. Aplicar crea temporadas y asignaciones de plan (copias, V22);
// editar o borrar la plantilla no cambia lo ya aplicado (V33).
const teamScope = z.object({ teamId: z.string().uuid() })
const templateScope = teamScope.extend({ templateId: z.string().uuid() })

export const seasonTemplatesRouter = router({
  // Filtros de atributos (D59, requiere deportes de resistencia): varios valores = cualquiera; entre filtros = todos
  list: protectedProcedure
    .input(teamScope.merge(templateAttributeFilterSchema))
    .query(({ ctx, input }) => {
      const { teamId, ...filters } = input
      if (hasAttributeFilters(filters)) assertTemplateAttributesAccess()
      return listTemplates(ctx.session.user.id, teamId, filters)
    }),

  get: protectedProcedure
    .input(templateScope)
    .query(({ ctx, input }) => loadTemplate(ctx.session.user.id, input.teamId, input.templateId)),

  createFromSeason: protectedProcedure
    .input(teamScope.extend({ seasonId: z.string().uuid() }).extend(templateBaseSchema.shape))
    .mutation(({ ctx, input }) => {
      if (hasAttributeChanges(input.attributes)) assertTemplateAttributesAccess()
      return createTemplateFromSeason(ctx.session.user.id, input)
    }),

  update: protectedProcedure
    .input(
      templateScope.extend({
        name: z.string().trim().min(1).max(MAX_NAME_CHARS).optional(),
        description: z.string().trim().max(MAX_NOTES_CHARS).nullish(),
        level: z.string().trim().min(1).max(60).nullish(),
        attributes: templateAttributesInputSchema.optional(),
      }),
    )
    .mutation(({ ctx, input }) => {
      if (hasAttributeChanges(input.attributes)) assertTemplateAttributesAccess()
      return updateTemplate(ctx.session.user.id, input)
    }),

  delete: protectedProcedure
    .input(templateScope)
    .mutation(({ ctx, input }) => deleteTemplate(ctx.session.user.id, input.teamId, input.templateId)),

  publish: protectedProcedure
    .input(templateScope)
    .mutation(({ ctx, input }) => setTemplatePublished(ctx.session.user.id, input.teamId, input.templateId, true)),

  unpublish: protectedProcedure
    .input(templateScope)
    .mutation(({ ctx, input }) => setTemplatePublished(ctx.session.user.id, input.teamId, input.templateId, false)),

  // Se llama applyTemplate (y no `apply`): tRPC reserva `apply` como nombre de procedimiento.
  // Por atleta: crea temporada + fases + asignaciones de plan en una transacción; devuelve creado/error por atleta
  applyTemplate: protectedProcedure
    .input(templateApplyInputSchema)
    .mutation(({ ctx, input }) => applyTemplate(ctx.session.user, input, { today: todayUtc() })),
})
