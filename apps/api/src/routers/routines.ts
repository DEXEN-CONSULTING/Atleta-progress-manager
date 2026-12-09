import { db } from "@atleta/db/client"
import { athleteSession, exercise, routine, trainingSession, type RoutineContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, countDistinct, eq, inArray, isNull } from "drizzle-orm"
import { z } from "zod"
import { routineContentSchema } from "../services/routine-content-schema"
import { resolveRoutineKind, routineKindSchema } from "../services/routine-kind"
import { exerciseZones, zoneProfiles } from "../services/body-zones"
import { assertExercisesVisible } from "../services/exercise-visibility"
import { assertRoutineLimits } from "../services/routine-content-input"
import { cloneRoutineContent } from "../services/routine-content"
import { assertFeature, hasFeature } from "../lib/features"
import { ErrorDetails, ROUTINE_CONFLICT_HINT } from "../mcp/errors"
import { protectedProcedure, router } from "../trpc"
import { assertCoach, assertMember } from "./teams"

// ─── Helper ───────────────────────────────────────────────────────────────────

function extractExerciseIds(content: RoutineContent): string[] {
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
function assertRoutineFeature(user: { id: string; email: string }, category: "evaluation" | "training") {
  if (category === "evaluation") assertFeature(user, "evaluation")
}

// ─── Router ───────────────────────────────────────────────────────────────────

export const routinesRouter = router({
  create: protectedProcedure
    .input(z.object({
      teamId:   z.string().uuid(),
      name:     z.string().min(1),
      category: z.enum(["evaluation", "training"]).default("training"),
      // Solo entrenamientos (por defecto "main"); las evaluaciones no tienen tipo
      kind:     routineKindSchema.optional(),
      // Opcional (herramientas MCP): la rutina nace con contenido en vez de vacía
      content:  routineContentSchema.optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      if (input.category === "evaluation") assertFeature(ctx.session.user, "evaluation")
      const kind = resolveRoutineKind(input.category, input.kind)
      const content = input.content ?? { v: 1 as const, items: [] }
      if (input.content) {
        assertRoutineLimits(content)
        await assertNewExercisesVisible(null, content, { userId: ctx.session.user.id, teamId: input.teamId })
      }
      const [r] = await db
        .insert(routine)
        .values({ teamId: input.teamId, name: input.name, category: input.category, kind, createdBy: ctx.session.user.id, content })
        .returning()
      return r
    }),

  duplicate: protectedProcedure
    .input(z.object({ id: z.string().uuid(), name: z.string().min(1).optional() }))
    .mutation(async ({ ctx, input }) => {
      const [r] = await db.select().from(routine).where(eq(routine.id, input.id)).limit(1)
      if (!r) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, r.teamId)
      assertRoutineFeature(ctx.session.user, r.category)

      const [copy] = await db
        .insert(routine)
        .values({
          name: input.name ?? `${r.name} (copia)`,
          teamId: r.teamId,
          createdBy: ctx.session.user.id,
          category: r.category,
          kind: r.kind,
          content: cloneRoutineContent(r.content),
        })
        .returning()
      return copy
    }),

  list: protectedProcedure
    .input(z.object({
      teamId:   z.string().uuid(),
      category: z.enum(["evaluation", "training"]).optional(),
      // Solo entrenamientos del tipo indicado (las evaluaciones no tienen tipo)
      kind: routineKindSchema.optional(),
      // Las archivadas quedan fuera salvo que se pidan
      includeArchived: z.boolean().optional(),
    }))
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId)
      const conditions = [eq(routine.teamId, input.teamId)]
      if (!input.includeArchived) conditions.push(isNull(routine.archivedAt))
      // Sin el flag las rutinas de evaluación quedan ocultas (no se borran)
      if (!hasFeature(ctx.session.user, "evaluation")) {
        if (input.category === "evaluation") return []
        conditions.push(eq(routine.category, "training"))
      }
      if (input.category) conditions.push(eq(routine.category, input.category))
      if (input.kind) conditions.push(eq(routine.kind, input.kind))
      const rows = await db.select().from(routine).where(and(...conditions))
      const profiles = await zoneProfiles(rows.map((r) => r.content))
      return rows.map((r, i) => ({ ...r, zoneProfile: profiles[i] }))
    }),

  get: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const [r] = await db.select().from(routine).where(eq(routine.id, input.id)).limit(1)
      if (!r) throw new TRPCError({ code: "NOT_FOUND" })
      await assertMember(ctx.session.user.id, r.teamId)
      assertRoutineFeature(ctx.session.user, r.category)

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
      return { ...r, exerciseNames: nameById, exerciseInfo }
    }),

  // `expectedUpdatedAt` (opcional): concurrencia optimista, CONFLICT si la rutina cambió desde esa
  // versión. `name` (opcional) renombra en la misma escritura (update_routine del MCP).
  updateContent: protectedProcedure
    .input(z.object({
      id:      z.string().uuid(),
      content: routineContentSchema,
      name:    z.string().min(1).optional(),
      kind:    routineKindSchema.optional(),
      expectedUpdatedAt: expectedUpdatedAtSchema,
    }))
    .mutation(async ({ ctx, input }) => {
      return db.transaction(async (tx) => {
        const { routine: r, assertVersion } = await lockRoutine(tx, input.id, input.expectedUpdatedAt)
        await assertCoach(ctx.session.user.id, r.teamId)
        assertRoutineFeature(ctx.session.user, r.category)
        assertVersion()
        await assertNewExercisesVisible(r.content, input.content, { userId: ctx.session.user.id, teamId: r.teamId })

        const [updated] = await tx
          .update(routine)
          .set({
            content: input.content,
            ...(input.name !== undefined && { name: input.name }),
            ...(input.kind !== undefined && { kind: resolveRoutineKind(r.category, input.kind, r.kind) }),
            updatedAt: new Date(),
          })
          .where(eq(routine.id, input.id))
          .returning()
        return updated!
      })
    }),

  // Archivar (sale de routines.list y no se puede asignar) o restaurar (`archived: false`)
  archive: protectedProcedure
    .input(z.object({ id: z.string().uuid(), archived: z.boolean().default(true) }))
    .mutation(async ({ ctx, input }) => {
      const [r] = await db.select().from(routine).where(eq(routine.id, input.id)).limit(1)
      if (!r) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, r.teamId)
      assertRoutineFeature(ctx.session.user, r.category)
      const now = new Date()
      const [updated] = await db
        .update(routine)
        .set({ archivedAt: input.archived ? (r.archivedAt ?? now) : null, updatedAt: now })
        .where(eq(routine.id, input.id))
        .returning()
      return updated!
    }),

  rename: protectedProcedure
    .input(z.object({
      id: z.string().uuid(),
      name: z.string().min(1).optional(),
      // Cambiar el tipo (solo entrenamientos); sin name ni kind no hay nada que cambiar
      kind: routineKindSchema.optional(),
      expectedUpdatedAt: expectedUpdatedAtSchema,
    }).refine((i) => i.name !== undefined || i.kind !== undefined, "Indica name o kind"))
    .mutation(async ({ ctx, input }) => {
      return db.transaction(async (tx) => {
        const { routine: r, assertVersion } = await lockRoutine(tx, input.id, input.expectedUpdatedAt)
        await assertCoach(ctx.session.user.id, r.teamId)
        assertRoutineFeature(ctx.session.user, r.category)
        assertVersion()
        const [updated] = await tx
          .update(routine)
          .set({
            ...(input.name !== undefined && { name: input.name }),
            ...(input.kind !== undefined && { kind: resolveRoutineKind(r.category, input.kind, r.kind) }),
            updatedAt: new Date(),
          })
          .where(eq(routine.id, input.id))
          .returning()
        return updated!
      })
    }),

  // Atletas con sesiones pendientes de esta plantilla: eliminarla las cancela (ver `delete`), así que la UI avisa antes
  pendingAssignments: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const [r] = await db.select().from(routine).where(eq(routine.id, input.id)).limit(1)
      if (!r) throw new TRPCError({ code: "NOT_FOUND" })
      await assertCoach(ctx.session.user.id, r.teamId)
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
      assertRoutineFeature(ctx.session.user, r.category)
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
