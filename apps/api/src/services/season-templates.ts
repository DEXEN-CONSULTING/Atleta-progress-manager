// Plantillas de temporada (T4.5, V50): acceso a season_template y aplicación a atletas. Reglas puras en season-template-rules.ts.
import { db } from "@atleta/db/client"
import { season, seasonEvent, seasonPhase, seasonTemplate, teamEvent, trainingPlan, trainingPlanAssignment } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, desc, eq, inArray, isNotNull, or } from "drizzle-orm"
import { z } from "zod"
import { assertAthleteInTeam, assertCoach } from "../routers/teams"
import { type PlanActor, schedulePlan } from "./training-plans"
import { attributeConditions, attributesToColumns, templateAttributesInputSchema, type TemplateAttributeFilters } from "./template-attributes"
import { listPhases, listSeasonEvents, loadSeason, badRequest } from "./seasons"
import { MAX_NAME_CHARS, MAX_NOTES_CHARS } from "./season-rules"
import { buildAppliedSeason, seasonToStructure, templateAnchorSchema, templateStructureSchema, MAX_TEMPLATE_ATHLETES, type ApplyAthleteResult, type TemplateAnchor } from "./season-template-rules"

type Template = typeof seasonTemplate.$inferSelect

export const templateBaseSchema = z.object({
  name: z.string().trim().min(1).max(MAX_NAME_CHARS),
  description: z.string().trim().max(MAX_NOTES_CHARS).nullish(),
  level: z.string().trim().min(1).max(60).nullish(),
  visibility: z.enum(["personal", "team"]),
  // Atributos de plantilla (D59): el router exige los deportes de resistencia habilitados cuando traen algo
  attributes: templateAttributesInputSchema.optional(),
})
export const templateApplyInputSchema = z.object({
  teamId: z.string().uuid(),
  templateId: z.string().uuid(),
  athleteIds: z.array(z.string().min(1)).min(1).max(MAX_TEMPLATE_ATHLETES),
  anchor: templateAnchorSchema,
  seasonName: z.string().trim().min(1).max(MAX_NAME_CHARS).optional(),
})

/** Personal: solo su autor. Equipo: cualquier coach del equipo. */
const visibleTo = (userId: string, t: Pick<Template, "createdBy" | "visibility">) => t.createdBy === userId || t.visibility === "team"

export async function loadTemplate(userId: string, teamId: string, templateId: string, opts: { owner?: boolean } = {}): Promise<Template> {
  await assertCoach(userId, teamId)
  const [row] = await db.select().from(seasonTemplate).where(and(eq(seasonTemplate.id, templateId), eq(seasonTemplate.teamId, teamId))).limit(1)
  if (!row || !visibleTo(userId, row)) throw new TRPCError({ code: "NOT_FOUND", message: "Plantilla no encontrada" })
  if (opts.owner && row.createdBy !== userId) throw new TRPCError({ code: "FORBIDDEN", message: "Solo quien creó la plantilla puede modificarla" })
  return row
}

export async function listTemplates(userId: string, teamId: string, filters: TemplateAttributeFilters = {}) {
  await assertCoach(userId, teamId)
  return db
    .select()
    .from(seasonTemplate)
    .where(and(eq(seasonTemplate.teamId, teamId), or(eq(seasonTemplate.createdBy, userId), eq(seasonTemplate.visibility, "team")), ...attributeConditions(seasonTemplate, filters)))
    .orderBy(desc(seasonTemplate.updatedAt))
}

export async function createTemplateFromSeason(
  userId: string,
  input: z.infer<typeof templateBaseSchema> & { teamId: string; seasonId: string },
) {
  await assertCoach(userId, input.teamId)
  const s = await loadSeason(input.teamId, input.seasonId)
  const [phases, events, blocks] = await Promise.all([
    listPhases(s.id),
    listSeasonEvents(s.id),
    db
      .select({ planId: trainingPlanAssignment.planId, startDate: trainingPlanAssignment.startDate, phase: trainingPlanAssignment.phase })
      .from(trainingPlanAssignment)
      .where(and(eq(trainingPlanAssignment.seasonId, s.id), eq(trainingPlanAssignment.status, "active"), isNotNull(trainingPlanAssignment.planId))),
  ])
  const { weeksCount, structure } = seasonToStructure({
    season: s,
    phases,
    events: events.map((e) => ({ name: e.name, eventDate: e.eventDate, priority: e.priority })),
    blocks: blocks.map((b) => ({ planId: b.planId!, startDate: b.startDate, phase: b.phase })),
  })
  const [row] = await db
    .insert(seasonTemplate)
    .values({
      teamId: input.teamId,
      createdBy: userId,
      name: input.name,
      description: input.description ?? null,
      level: input.level ?? null,
      ...(input.attributes && attributesToColumns(input.attributes)),
      visibility: input.visibility,
      publishedAt: input.visibility === "team" ? new Date() : null,
      weeksCount,
      structure,
    })
    .returning()
  return row!
}

export async function updateTemplate(
  userId: string,
  input: { teamId: string; templateId: string; name?: string; description?: string | null; level?: string | null; attributes?: z.infer<typeof templateAttributesInputSchema> },
) {
  await loadTemplate(userId, input.teamId, input.templateId, { owner: true })
  const { teamId: _t, templateId, attributes, ...patch } = input
  const [row] = await db.update(seasonTemplate).set({ ...patch, ...(attributes && attributesToColumns(attributes)), updatedAt: new Date() }).where(eq(seasonTemplate.id, templateId)).returning()
  return row!
}

export async function deleteTemplate(userId: string, teamId: string, templateId: string) {
  await loadTemplate(userId, teamId, templateId, { owner: true })
  await db.delete(seasonTemplate).where(eq(seasonTemplate.id, templateId)) // las temporadas ya creadas conservan todo (template_id → null)
  return { ok: true as const }
}

export async function setTemplatePublished(userId: string, teamId: string, templateId: string, published: boolean) {
  await loadTemplate(userId, teamId, templateId, { owner: true })
  const [row] = await db
    .update(seasonTemplate)
    .set({ visibility: published ? "team" : "personal", publishedAt: published ? new Date() : null, updatedAt: new Date() })
    .where(eq(seasonTemplate.id, templateId))
    .returning()
  return row!
}

/**
 * Aplica la plantilla: por atleta, en una transacción propia, crea la temporada (template_id), sus fases, sus competencias y,
 * por bloque, una asignación normal de plan con season_id y phase (misma ruta que plans.schedule: el atleta recibe copia, V22).
 * Un fallo en un atleta deshace solo a ese atleta y se reporta en su resultado.
 */
export async function applyTemplate(actor: PlanActor, input: z.infer<typeof templateApplyInputSchema>, opts: { today: string }) {
  const tpl = await loadTemplate(actor.id, input.teamId, input.templateId)
  const parsed = templateStructureSchema.safeParse(tpl.structure)
  if (!parsed.success) throw badRequest("La plantilla tiene una estructura inválida")
  const structure = parsed.data
  const built = buildAppliedSeason(structure, tpl.weeksCount, input.anchor)
  if (built.value === null) throw badRequest(built.errors.join(". "))
  const applied = built.value

  const planIds = [...new Set(applied.blocks.map((b) => b.planId))]
  if (planIds.length) {
    const plans = await db.select({ id: trainingPlan.id, teamId: trainingPlan.teamId, status: trainingPlan.status, name: trainingPlan.name }).from(trainingPlan).where(inArray(trainingPlan.id, planIds))
    const byId = new Map(plans.map((p) => [p.id, p]))
    const bad = planIds.filter((id) => !byId.has(id) || byId.get(id)!.teamId !== input.teamId || byId.get(id)!.status === "archived")
    if (bad.length) throw badRequest("Uno o más planes de la plantilla ya no existen o están archivados. Revisa la plantilla")
  }

  const athleteIds = [...new Set(input.athleteIds)]
  const notices: (() => void)[] = [] // avisos de atletas confirmados; se envían al final
  const results: ApplyAthleteResult[] = []
  for (const athleteId of athleteIds) {
    const own: (() => void)[] = []
    try {
      const created = await db.transaction(async (tx) => {
        await assertAthleteInTeam(athleteId, input.teamId)
        const [row] = await tx
          .insert(season)
          .values({ teamId: input.teamId, athleteId, name: input.seasonName ?? tpl.name, startDate: applied.startDate, endDate: applied.endDate, status: "active", templateId: tpl.id, createdBy: actor.id })
          .returning()
        if (applied.phases.length) await tx.insert(seasonPhase).values(applied.phases.map((p) => ({ ...p, seasonId: row!.id })))
        for (const e of applied.events) {
          const [existing] = await tx
            .select({ id: teamEvent.id })
            .from(teamEvent)
            .where(and(eq(teamEvent.teamId, input.teamId), eq(teamEvent.name, e.label), eq(teamEvent.eventDate, e.eventDate)))
            .limit(1)
          const eventId =
            existing?.id ??
            (await tx.insert(teamEvent).values({ teamId: input.teamId, name: e.label, eventDate: e.eventDate, modality: "other", createdBy: actor.id }).returning({ id: teamEvent.id }))[0]!.id
          await tx.insert(seasonEvent).values({ seasonId: row!.id, eventId, priority: e.priority })
        }
        const assignmentIds: string[] = []
        for (const b of applied.blocks) {
          const res = await schedulePlan(
            actor,
            { planId: b.planId, athleteIds: [athleteId], startDate: b.startDate, dryRun: false, replaceOverlap: false },
            { today: opts.today, tx, seasonLink: { seasonId: row!.id, phase: b.phase }, deferNotify: (send) => void own.push(send) },
          )
          if (res.assignmentId) assignmentIds.push(res.assignmentId)
        }
        return { seasonId: row!.id, assignmentIds }
      })
      notices.push(...own)
      results.push({ athleteId, status: "created", ...created })
    } catch (e) {
      // Su transacción se deshizo: sus avisos se descartan
      results.push({ athleteId, status: "error", message: e instanceof TRPCError || e instanceof Error ? e.message || String(e) : "Error desconocido" })
    }
  }
  for (const send of notices) send()
  return { templateId: tpl.id, startDate: applied.startDate, endDate: applied.endDate, results }
}
