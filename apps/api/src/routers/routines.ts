import { db } from "@atleta/db/client"
import { athleteSession, disciplineEnum, templateVisibilityEnum, exercise, isEnduranceContent, routine, trainingSession, type AnyRoutineContent, type Discipline, type RoutineContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, countDistinct, desc, eq, ilike, inArray, isNotNull, isNull } from "drizzle-orm"
import { z } from "zod"
import { aiRoutineInputSchema, generateRoutineWithAI } from "../services/ai-routines"
import { createTweakDeps } from "../services/ai-routine-editor/deps-real"
import { tweakInputSchema } from "../services/ai-routine-editor/input"
import { tweakRoutineWithAI } from "../services/ai-routine-editor/tweak"
import { routineContentSchema } from "../services/routine-content-schema"
import { assertDisciplineMatchesContent, routineAnyContentSchema } from "../services/endurance-content-schema"
import { toRoutineOutput } from "../services/routine-output"
import { genericEnduranceFields } from "../services/endurance-view"
import { resolveRoutineKind, routineKindSchema } from "../services/routine-kind"
import { exerciseZones, zoneProfiles } from "../services/body-zones"
import { assertExercisesVisible } from "../services/exercise-visibility"
import { canUseAiRoutines } from "../services/feature-access"
import { assertRoutineLimits } from "../services/routine-content-input"
import { cloneRoutineContent } from "../services/routine-content"
import { assertFeature, hasFeature } from "../lib/features"
import { ErrorDetails, ROUTINE_CONFLICT_HINT } from "../mcp/errors"
import { createRateLimiter } from "../lib/rate-limit"
import { protectedProcedure, router } from "../trpc"
import { routinePlanUsage, routineUsage } from "../services/template-usage"
import { assertTemplateAttributesAccess, attributeConditions, attributesToColumns, hasAttributeChanges, hasAttributeFilters, templateAttributeFilterShape, templateAttributesInputSchema } from "../services/template-attributes"
import { assertCoach, assertMember } from "./teams"

// Límite por usuario para los ajustes (tweaks) con IA (en memoria, por proceso)
const TWEAK_RATE_MAX = 20
const TWEAK_RATE_WINDOW_MS = 10 * 60 * 1000
const tweakRateLimiter = createRateLimiter({ max: TWEAK_RATE_MAX, windowMs: TWEAK_RATE_WINDOW_MS })

const listInput = z.object({
  teamId:   z.string().uuid(),
  category: z.enum(["evaluation", "training"]).optional(),
  // Solo entrenamientos del tipo indicado (las evaluaciones no tienen tipo)
  kind: routineKindSchema.optional(),
  // Las archivadas quedan fuera salvo que se pidan
  includeArchived: z.boolean().optional(),
  // Solo rutinas de esa disciplina
  discipline: z.enum(disciplineEnum.enumValues).optional(),
  // Biblioteca de plantillas: personal / publicada al equipo
  visibility: z.enum(templateVisibilityEnum.enumValues).optional(),
  // true = solo publicadas; false = solo no publicadas
  published: z.boolean().optional(),
  // Atributos de plantilla (D59, flag `endurance`): varios valores = cualquiera; entre filtros = todos
  ...templateAttributeFilterShape,
})

/** Condiciones de `list`/`page`; null = el resultado es vacío por falta de flags. */
function listConditions(user: Parameters<typeof hasFeature>[0], input: z.infer<typeof listInput>) {
  if (hasAttributeFilters(input)) assertTemplateAttributesAccess(user)
  const conditions = [eq(routine.teamId, input.teamId), ...attributeConditions(routine, input)]
  if (input.visibility) conditions.push(eq(routine.visibility, input.visibility))
  if (input.published !== undefined) {
    conditions.push(input.published ? isNotNull(routine.publishedAt) : isNull(routine.publishedAt))
  }
  if (!input.includeArchived) conditions.push(isNull(routine.archivedAt))
  // Sin el flag las rutinas de evaluación quedan ocultas (no se borran)
  if (!hasFeature(user, "evaluation")) {
    if (input.category === "evaluation") return null
    conditions.push(eq(routine.category, "training"))
  }
  // Sin el flag `endurance` las de resistencia quedan ocultas (no se borran)
  if (!hasFeature(user, "endurance")) {
    if (input.discipline && input.discipline !== "strength") return null
    conditions.push(eq(routine.discipline, "strength"))
  }
  if (input.discipline) conditions.push(eq(routine.discipline, input.discipline))
  if (input.category) conditions.push(eq(routine.category, input.category))
  if (input.kind) conditions.push(eq(routine.kind, input.kind))
  return conditions
}

async function withProfiles(rows: (typeof routine.$inferSelect)[]) {
  const profiles = await zoneProfiles(rows.map((r) => r.content))
  return rows.map((r, i) => {
    const out = toRoutineOutput(r)
    return { ...out, ...genericEnduranceFields(out.endurance), zoneProfile: profiles[i] }
  })
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function extractExerciseIds(content: RoutineContent): string[] {
  // Resistencia (v2) no referencia ejercicios del catálogo
  if (isEnduranceContent(content)) return []
  return content.items.flatMap((item) =>
    item.type === "exercise"
      ? [item.exerciseId]
      : item.exercises.map((e) => e.exerciseId),
  )
}

// Cada ejercicio que el contenido nuevo agrega (no estaba en el anterior) debe ser visible
// para quien edita; así no se pueden referenciar ejercicios privados de otro equipo (y
// filtrar su información por routines.get). Los que ya estaban se respetan aunque hoy no
// sean visibles (p. ej. un ejercicio borrado después). `previous` null = rutina nueva.
async function assertNewExercisesVisible(
  previous: RoutineContent | null,
  next: RoutineContent,
  ctx: { userId: string; teamId: string },
) {
  const before = new Set(previous ? extractExerciseIds(previous) : [])
  const added = extractExerciseIds(next).filter((id) => !before.has(id))
  await assertExercisesVisible(added, ctx)
}

// Concurrencia optimista: bloquea la fila (SELECT … FOR UPDATE) dentro de la transacción y, si
// el cliente indicó la versión que leyó (`expectedUpdatedAt`), exige que siga siendo la actual.
// Si no coincide falla con CONFLICT y devuelve el updatedAt vigente en `details` (herramientas MCP).
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

const expectedUpdatedAtSchema = z.string().datetime({ offset: true }).optional()

async function lockRoutine(tx: Tx, id: string, expectedUpdatedAt: string | undefined) {
  const [r] = await tx.select().from(routine).where(eq(routine.id, id)).limit(1).for("update")
  if (!r) throw new TRPCError({ code: "NOT_FOUND" })
  return {
    routine: r,
    // Se comprueba después de los permisos para no revelar nada a quien no puede editarla
    assertVersion() {
      if (expectedUpdatedAt !== undefined && r.updatedAt.getTime() !== Date.parse(expectedUpdatedAt)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "La rutina cambió desde que la leíste.",
          cause: new ErrorDetails({ updatedAt: r.updatedAt.toISOString() }, { hint: ROUTINE_CONFLICT_HINT }),
        })
      }
    },
  }
}

// Las rutinas de evaluación solo se pueden ver/tocar con el flag `evaluation`
// y las de resistencia (discipline ≠ strength) con el flag `endurance`
function assertRoutineFeature(
  user: { id: string; email: string },
  r: { category: "evaluation" | "training"; discipline: Discipline },
) {
  if (r.category === "evaluation") assertFeature(user, "evaluation")
  if (r.discipline !== "strength") assertFeature(user, "endurance")
}

// ─── Router ───────────────────────────────────────────────────────────────────

async function setRoutinePublished(userId: string, id: string, published: boolean) {
  const [r] = await db.select().from(routine).where(eq(routine.id, id)).limit(1)
  if (!r) throw new TRPCError({ code: "NOT_FOUND" })
  await assertCoach(userId, r.teamId)
  const [row] = await db
    .update(routine)
    .set(published
      ? { visibility: "team", publishedAt: new Date(), publishedBy: userId }
      : { visibility: "personal", publishedAt: null, publishedBy: null })
    .where(eq(routine.id, id))
    .returning()
  return { id: row!.id, visibility: row!.visibility, publishedAt: row!.publishedAt?.toISOString() ?? null }
}

export const routinesRouter = router({
  create: protectedProcedure
    .input(z.object({
      teamId:   z.string().uuid(),
      name:     z.string().min(1),
      category: z.enum(["evaluation", "training"]).default("training"),
      // Solo entrenamientos (por defecto "main"); las evaluaciones no tienen tipo
      kind:     routineKindSchema.optional(),
      // Disciplina: `strength` (por defecto) o resistencia; esta última exige el flag `endurance`
      discipline: z.enum(disciplineEnum.enumValues).default("strength"),
      // Opcional (herramientas MCP): la rutina nace con contenido en vez de vacía. v1 (fuerza) o v2 (resistencia)
      content:  routineAnyContentSchema.optional(),
      // Atributos de plantilla (D59): deporte, distancia, nivel por disciplina y contenido. Exige el flag `endurance`
      attributes: templateAttributesInputSchema.optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      if (hasAttributeChanges(input.attributes)) assertTemplateAttributesAccess(ctx.session.user)
      if (input.category === "evaluation") assertFeature(ctx.session.user, "evaluation")
      if (input.discipline !== "strength") {
        assertFeature(ctx.session.user, "endurance")
        if (input.category === "evaluation") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Las rutinas de resistencia solo pueden ser de entrenamiento" })
        }
        if (!input.content) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `Una rutina de ${input.discipline} requiere contenido v2` })
        }
      }
      const kind = resolveRoutineKind(input.category, input.kind)
      const content: AnyRoutineContent = input.content ?? { v: 1, items: [] }
      assertDisciplineMatchesContent(input.discipline, content)
      if (!isEnduranceContent(content) && input.content) {
        assertRoutineLimits(content)
        await assertNewExercisesVisible(null, content, { userId: ctx.session.user.id, teamId: input.teamId })
      }
      const [r] = await db
        .insert(routine)
        .values({
          teamId: input.teamId, name: input.name, category: input.category, kind, createdBy: ctx.session.user.id,
          discipline: input.discipline,
          // La columna se tipa v1 (D18): el contenido v2 se guarda aquí tal cual y se proyecta al salir
          content: content as RoutineContent,
          ...(input.attributes && attributesToColumns(input.attributes)),
        })
        .returning()
      return toRoutineOutput(r!)
    }),

  duplicate: protectedProcedure
    .input(z.object({ id: z.string().uuid(), name: z.string().min(1).optional() }))
    .mutation(async ({ ctx, input }) => {
      const [r] = await db.select().from(routine).where(eq(routine.id, input.id)).limit(1)
      if (!r) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, r.teamId)
      assertRoutineFeature(ctx.session.user, r)

      const [copy] = await db
        .insert(routine)
        .values({
          name: input.name ?? `${r.name} (copia)`,
          teamId: r.teamId,
          createdBy: ctx.session.user.id,
          category: r.category,
          kind: r.kind,
          discipline: r.discipline,
          content: cloneRoutineContent(r.content),
          sport: r.sport, distance: r.distance, levelSwim: r.levelSwim, levelBike: r.levelBike, levelRun: r.levelRun, contentTags: r.contentTags,
        })
        .returning()
      return toRoutineOutput(copy!)
    }),

  list: protectedProcedure
    .input(listInput)
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId)
      const conditions = listConditions(ctx.session.user, input)
      if (!conditions) return []
      const rows = await db.select().from(routine).where(and(...conditions))
      return withProfiles(rows)
    }),

  // Biblioteca: misma lista que `list` pero paginada (límite + cursor) y con búsqueda/ámbito en servidor.
  // Orden estable: más recientes primero. `nextCursor` es null cuando no quedan más.
  page: protectedProcedure
    .input(listInput.extend({
      query: z.string().trim().max(100).optional(),
      disciplines: z.array(z.enum(disciplineEnum.enumValues)).max(4).optional(),
      kinds: z.array(routineKindSchema).max(8).optional(),
      limit: z.number().int().min(1).max(100).default(50),
      cursor: z.number().int().min(0).optional(),
    }))
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId)
      const conditions = listConditions(ctx.session.user, input)
      if (!conditions) return { items: [], nextCursor: null as number | null }
      if (input.query) conditions.push(ilike(routine.name, `%${input.query.replace(/[\\%_]/g, "\\$&")}%`))
      if (input.disciplines?.length) conditions.push(inArray(routine.discipline, input.disciplines))
      if (input.kinds?.length) conditions.push(inArray(routine.kind, input.kinds))
      const offset = input.cursor ?? 0
      const rows = await db
        .select()
        .from(routine)
        .where(and(...conditions))
        .orderBy(desc(routine.updatedAt), desc(routine.id))
        .limit(input.limit + 1)
        .offset(offset)
      const hasMore = rows.length > input.limit
      const items = await withProfiles(hasMore ? rows.slice(0, input.limit) : rows)
      return { items, nextCursor: hasMore ? offset + input.limit : null }
    }),

  // Biblioteca: publicar al equipo / volver a personal. Solo coach; no toca updatedAt (no rompe la concurrencia optimista).
  publish: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(({ ctx, input }) => setRoutinePublished(ctx.session.user.id, input.id, true)),

  unpublish: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(({ ctx, input }) => setRoutinePublished(ctx.session.user.id, input.id, false)),

  // Atletas con copia activa asignada desde la plantilla (solo lectura, solo coach)
  usage: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(({ ctx, input }) => routineUsage(ctx.session.user.id, input)),

  // Planes no archivados que tienen esta rutina en algún hueco (solo lectura, solo coach); junto con `usage`
  // alimenta el aviso "Asignado a N atletas y en M planes" del editor de entrenamientos
  planUsage: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(({ ctx, input }) => routinePlanUsage(ctx.session.user.id, input)),

  get: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const [r] = await db.select().from(routine).where(eq(routine.id, input.id)).limit(1)
      if (!r) throw new TRPCError({ code: "NOT_FOUND" })
      await assertMember(ctx.session.user.id, r.teamId)
      assertRoutineFeature(ctx.session.user, r)

      const exerciseIds = extractExerciseIds(r.content)
      const exercises = exerciseIds.length > 0
        ? await db
            .select({
              id: exercise.id,
              name: exercise.name,
              description: exercise.description,
              youtubeVideoId: exercise.youtubeVideoId,
              videoOrientation: exercise.videoOrientation,
            })
            .from(exercise)
            .where(inArray(exercise.id, exerciseIds))
        : []

      const zones = await exerciseZones(exerciseIds)
      const nameById = Object.fromEntries(exercises.map((e) => [e.id, e.name ?? "Ejercicio eliminado"]))
      const exerciseInfo = Object.fromEntries(exercises.map((e) => [e.id, { ...e, zone: zones.get(e.id) ?? null }]))
      const out = toRoutineOutput(r)
      return { ...out, ...genericEnduranceFields(out.endurance), exerciseNames: nameById, exerciseInfo }
    }),

  // `expectedUpdatedAt` (opcional): concurrencia optimista, CONFLICT si la rutina cambió desde esa
  // versión. `name` (opcional) renombra en la misma escritura (update_routine del MCP).
  updateContent: protectedProcedure
    .input(z.object({
      id:      z.string().uuid(),
      // v1 o v2; debe corresponder a la disciplina de la rutina (no se puede cambiar)
      content: routineAnyContentSchema,
      name:    z.string().min(1).optional(),
      kind:    routineKindSchema.optional(),
      attributes: templateAttributesInputSchema.optional(),
      expectedUpdatedAt: expectedUpdatedAtSchema,
    }))
    .mutation(async ({ ctx, input }) => {
      return db.transaction(async (tx) => {
        const { routine: r, assertVersion } = await lockRoutine(tx, input.id, input.expectedUpdatedAt)
        await assertCoach(ctx.session.user.id, r.teamId)
        assertRoutineFeature(ctx.session.user, r)
        if (hasAttributeChanges(input.attributes)) assertTemplateAttributesAccess(ctx.session.user)
        assertVersion()
        assertDisciplineMatchesContent(r.discipline, input.content)
        if (!isEnduranceContent(input.content)) {
          await assertNewExercisesVisible(r.content, input.content, { userId: ctx.session.user.id, teamId: r.teamId })
        }

        const [updated] = await tx
          .update(routine)
          .set({
            content: input.content as RoutineContent,
            ...(input.name !== undefined && { name: input.name }),
            ...(input.kind !== undefined && { kind: resolveRoutineKind(r.category, input.kind, r.kind) }),
            ...(input.attributes && attributesToColumns(input.attributes)),
            updatedAt: new Date(),
          })
          .where(eq(routine.id, input.id))
          .returning()
        return toRoutineOutput(updated!)
      })
    }),

  // Archivar (sale de routines.list y no se puede asignar) o restaurar (`archived: false`)
  archive: protectedProcedure
    .input(z.object({ id: z.string().uuid(), archived: z.boolean().default(true) }))
    .mutation(async ({ ctx, input }) => {
      const [r] = await db.select().from(routine).where(eq(routine.id, input.id)).limit(1)
      if (!r) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, r.teamId)
      assertRoutineFeature(ctx.session.user, r)
      const now = new Date()
      const [updated] = await db
        .update(routine)
        .set({ archivedAt: input.archived ? (r.archivedAt ?? now) : null, updatedAt: now })
        .where(eq(routine.id, input.id))
        .returning()
      return toRoutineOutput(updated!)
    }),

  aiAvailable: protectedProcedure
    .input(z.object({ teamId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId)
      return canUseAiRoutines(ctx.session.user, input.teamId)
    }),

  // Experimental: devuelve una propuesta; el entrenador la revisa y guarda con updateContent
  generateWithAI: protectedProcedure
    .input(aiRoutineInputSchema)
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      if (!canUseAiRoutines(ctx.session.user, input.teamId)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "La generación con IA no está habilitada para este equipo" })
      }
      const result = await generateRoutineWithAI(input, ctx.session.user.id, ctx.log)
      return { ...result, content: routineContentSchema.parse(result.content) }
    }),

  // Experimental (flag ai_routine_tweaks): AI Routine Editor. Un tweak = una tarea, sin historial. No guarda
  // nada: devuelve una pregunta de aclaración (máx. una) o la propuesta (mensaje, contenido y cambios);
  // el cliente aplica al borrador y guarda con updateContent.
  tweakWithAI: protectedProcedure
    .input(tweakInputSchema)
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      assertFeature(ctx.session.user, "ai_routine_tweaks")
      if (!canUseAiRoutines(ctx.session.user, input.teamId)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "La IA para rutinas no está habilitada para este equipo" })
      }
      const limit = tweakRateLimiter.hit(ctx.session.user.id)
      if (!limit.ok) {
        ctx.log.warn({ userId: ctx.session.user.id, retryAfterSeconds: limit.retryAfterSeconds }, "[ai-routines] tweak limitado por tasa")
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: `Demasiados ajustes con IA seguidos. Intenta de nuevo en ${limit.retryAfterSeconds} s.` })
      }
      return tweakRoutineWithAI(input, ctx.session.user.id, ctx.log, createTweakDeps())
    }),

  rename: protectedProcedure
    .input(z.object({
      id: z.string().uuid(),
      name: z.string().min(1).optional(),
      // Cambiar el tipo (solo entrenamientos); sin name ni kind no hay nada que cambiar
      kind: routineKindSchema.optional(),
      // Atributos de plantilla (D59); exige el flag `endurance`
      attributes: templateAttributesInputSchema.optional(),
      expectedUpdatedAt: expectedUpdatedAtSchema,
    }).refine((i) => i.name !== undefined || i.kind !== undefined || i.attributes !== undefined, "Indica name, kind o attributes"))
    .mutation(async ({ ctx, input }) => {
      return db.transaction(async (tx) => {
        const { routine: r, assertVersion } = await lockRoutine(tx, input.id, input.expectedUpdatedAt)
        await assertCoach(ctx.session.user.id, r.teamId)
        assertRoutineFeature(ctx.session.user, r)
        if (hasAttributeChanges(input.attributes)) assertTemplateAttributesAccess(ctx.session.user)
        assertVersion()
        const [updated] = await tx
          .update(routine)
          .set({
            ...(input.name !== undefined && { name: input.name }),
            ...(input.kind !== undefined && { kind: resolveRoutineKind(r.category, input.kind, r.kind) }),
            ...(input.attributes && attributesToColumns(input.attributes)),
            updatedAt: new Date(),
          })
          .where(eq(routine.id, input.id))
          .returning()
        return toRoutineOutput(updated!)
      })
    }),

  // Atletas con sesiones pendientes de esta plantilla: eliminarla las cancela (ver `delete`), así que la UI avisa antes
  pendingAssignments: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const [r] = await db.select().from(routine).where(eq(routine.id, input.id)).limit(1)
      if (!r) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, r.teamId)
      assertRoutineFeature(ctx.session.user, r)
      const [row] = await db
        .select({ athletes: countDistinct(athleteSession.athleteId) })
        .from(trainingSession)
        .innerJoin(athleteSession, eq(athleteSession.sessionId, trainingSession.id))
        .where(and(
          eq(trainingSession.routineId, input.id),
          inArray(trainingSession.status, ["scheduled", "active"]),
          inArray(athleteSession.status, ["scheduled", "active"]),
        ))
      return { athletes: Number(row?.athletes ?? 0) }
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const [r] = await db.select().from(routine).where(eq(routine.id, input.id)).limit(1)
      if (!r) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, r.teamId)
      assertRoutineFeature(ctx.session.user, r)
      // Las sesiones asignadas pendientes sobreviven al borrado (routine_id pasa a null) y la app móvil las
      // mostraba como "Sesión libre" mientras "Asignados" las ocultaba: se cancelan junto con la plantilla.
      // Las completadas se conservan como historial.
      await db.transaction(async (tx) => {
        await tx
          .update(trainingSession)
          .set({ status: "cancelled" })
          .where(and(eq(trainingSession.routineId, input.id), inArray(trainingSession.status, ["scheduled", "active"])))
        await tx.delete(routine).where(eq(routine.id, input.id))
      })
    }),
})
