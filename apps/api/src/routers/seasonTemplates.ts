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
import { featureProcedure, router } from "../trpc"

// Plantillas de temporada (flag `seasons`, T4.5). Solo coach. Aplicar crea temporadas y asignaciones de plan (copias, V22);
// editar o borrar la plantilla no cambia lo ya aplicado (V33).
const teamScope = z.object({ teamId: z.string().uuid() })
const templateScope = teamScope.extend({ templateId: z.string().uuid() })

export const seasonTemplatesRouter = router({
  // Filtros de atributos (D58, flag `endurance`): varios valores = cualquiera; entre filtros = todos
  list: featureProcedure("seasons")
    .input(teamScope.merge(templateAttributeFilterSchema))
    .query(({ ctx, input }) => {
      const { teamId, ...filters } = input
      if (hasAttributeFilters(filters)) assertTemplateAttributesAccess(ctx.session.user)
      return listTemplates(ctx.session.user.id, teamId, filters)
    }),

  get: featureProcedure("seasons")
    .input(templateScope)
    .query(({ ctx, input }) => loadTemplate(ctx.session.user.id, input.teamId, input.templateId)),

  createFromSeason: featureProcedure("seasons")
    .input(teamScope.extend({ seasonId: z.string().uuid() }).extend(templateBaseSchema.shape))
    .mutation(({ ctx, input }) => {
      if (hasAttributeChanges(input.attributes)) assertTemplateAttributesAccess(ctx.session.user)
      return createTemplateFromSeason(ctx.session.user.id, input)
    }),

  update: featureProcedure("seasons")
    .input(
      templateScope.extend({
        name: z.string().trim().min(1).max(MAX_NAME_CHARS).optional(),
        description: z.string().trim().max(MAX_NOTES_CHARS).nullish(),
        level: z.string().trim().min(1).max(60).nullish(),
        attributes: templateAttributesInputSchema.optional(),
      }),
    )
    .mutation(({ ctx, input }) => {
      if (hasAttributeChanges(input.attributes)) assertTemplateAttributesAccess(ctx.session.user)
      return updateTemplate(ctx.session.user.id, input)
    }),

  delete: featureProcedure("seasons")
    .input(templateScope)
    .mutation(({ ctx, input }) => deleteTemplate(ctx.session.user.id, input.teamId, input.templateId)),

  publish: featureProcedure("seasons")
    .input(templateScope)
    .mutation(({ ctx, input }) => setTemplatePublished(ctx.session.user.id, input.teamId, input.templateId, true)),

  unpublish: featureProcedure("seasons")
    .input(templateScope)
    .mutation(({ ctx, input }) => setTemplatePublished(ctx.session.user.id, input.teamId, input.templateId, false)),

  // Se llama applyTemplate (y no `apply`): tRPC reserva `apply` como nombre de procedimiento.
  // Por atleta: crea temporada + fases + asignaciones de plan en una transacción; devuelve creado/error por atleta
  applyTemplate: featureProcedure("seasons")
    .input(templateApplyInputSchema)
    .mutation(({ ctx, input }) => applyTemplate(ctx.session.user, input, { today: todayUtc() })),
})
