import { z } from "zod"
import { seasonPhaseKindEnum, templateVisibilityEnum, trainingPlanKindEnum } from "@atleta/db/schema"
import { todayUtc } from "../services/session-assign"
import {
  cancelPlanAssignment,
  createPlan,
  duplicatePlan,
  estimatePlan,
  getPlan,
  listPlans,
  planCancelAssignmentInputSchema,
  planCreateInputSchema,
  planDuplicateInputSchema,
  planEstimateInputSchema,
  planScheduleInputSchema,
  planUpdateInputSchema,
  schedulePlan,
  setPlanArchived,
  setPlanPublished,
  updatePlan,
} from "../services/training-plans"
import { planUsage } from "../services/template-usage"
import { templateAttributeFilterShape } from "../services/template-attributes"
import { protectedProcedure, router } from "../trpc"

// Planes de entrenamiento multi-semana (que requiere
// `scheduled_sessions`). La lógica vive en services/training-plans.ts: lectura para
// miembros del equipo (las asignaciones solo las ve el coach) y escritura para coaches.
// Ver docs/mcp.md ("Planes de entrenamiento").
const planProcedure = protectedProcedure

export const plansRouter = router({
  list: planProcedure
    .input(z.object({
      teamId: z.string().uuid(),
      includeArchived: z.boolean().default(false),
      // Filtros opcionales de la biblioteca de plantillas
      kind: z.enum(trainingPlanKindEnum.enumValues).optional(),
      visibility: z.enum(templateVisibilityEnum.enumValues).optional(),
      level: z.string().trim().min(1).max(60).optional(),
      phase: z.enum(seasonPhaseKindEnum.enumValues).optional(),
      published: z.boolean().optional(),
      // Atributos de plantilla (D59, requiere deportes de resistencia): varios valores = cualquiera; entre filtros = todos
      ...templateAttributeFilterShape,
    }))
    .query(({ ctx, input }) => listPlans(ctx.session.user, input)),

  // Biblioteca de plantillas: igual que list, con kind/visibility/level/phase/publishedAt/disciplines (aditivo; list no cambia)
  library: planProcedure
    .input(z.object({
      teamId: z.string().uuid(),
      includeArchived: z.boolean().default(false),
      kind: z.enum(trainingPlanKindEnum.enumValues).optional(),
      visibility: z.enum(templateVisibilityEnum.enumValues).optional(),
      level: z.string().trim().min(1).max(60).optional(),
      phase: z.enum(seasonPhaseKindEnum.enumValues).optional(),
      published: z.boolean().optional(),
      // Atributos de plantilla (D59, requiere deportes de resistencia): varios valores = cualquiera; entre filtros = todos
      ...templateAttributeFilterShape,
    }))
    .query(({ ctx, input }) => listPlans(ctx.session.user, input, { templateMeta: true })),

  publish: planProcedure
    .input(z.object({ planId: z.string().uuid() }))
    .mutation(({ ctx, input }) => setPlanPublished(ctx.session.user, input, true)),

  unpublish: planProcedure
    .input(z.object({ planId: z.string().uuid() }))
    .mutation(({ ctx, input }) => setPlanPublished(ctx.session.user, input, false)),

  // Archivar saca el plan de la biblioteca (no toca lo ya programado); restaurar lo devuelve a `restoreStatus` (por defecto activo)
  archive: planProcedure
    .input(z.object({ planId: z.string().uuid() }))
    .mutation(({ ctx, input }) => setPlanArchived(ctx.session.user, input, true)),

  restore: planProcedure
    .input(z.object({ planId: z.string().uuid(), restoreStatus: z.enum(["draft", "active"]).optional() }))
    .mutation(({ ctx, input }) => setPlanArchived(ctx.session.user, input, false)),

  // Atletas con copia activa derivada de la plantilla (solo lectura, solo coach)
  usage: planProcedure
    .input(z.object({ planId: z.string().uuid() }))
    .query(({ ctx, input }) => planUsage(ctx.session.user.id, input)),

  get: planProcedure
    .input(z.object({ planId: z.string().uuid() }))
    .query(({ ctx, input }) => getPlan(ctx.session.user, input)),

  create: planProcedure
    .input(planCreateInputSchema)
    .mutation(({ ctx, input }) => createPlan(ctx.session.user, input)),

  // Concurrencia optimista: expectedUpdatedAt distinto del actual → CONFLICT
  update: planProcedure
    .input(planUpdateInputSchema)
    .mutation(({ ctx, input }) => updatePlan(ctx.session.user, input)),

  duplicate: planProcedure
    .input(planDuplicateInputSchema)
    .mutation(({ ctx, input }) => duplicatePlan(ctx.session.user, input)),

  // "Hoy" en UTC, igual que sessions.create; dryRun no escribe nada
  schedule: planProcedure
    .input(planScheduleInputSchema)
    .mutation(({ ctx, input }) => schedulePlan(ctx.session.user, input, { today: todayUtc() })),

  // Carga estimada (minutos, metros y zonas por semana y disciplina) de un plan o un borrador; no guarda nada.
  // Exige además los deportes de resistencia habilitados (assertEnduranceSports en el servicio). "Hoy" = UTC cuando no hay startDate.
  estimate: planProcedure
    .input(planEstimateInputSchema)
    .query(({ ctx, input }) => estimatePlan(ctx.session.user, input, { today: todayUtc() })),

  cancelAssignment: planProcedure
    .input(planCancelAssignmentInputSchema)
    .mutation(({ ctx, input }) => cancelPlanAssignment(ctx.session.user, input)),
})
