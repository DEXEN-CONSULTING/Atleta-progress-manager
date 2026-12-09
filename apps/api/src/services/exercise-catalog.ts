// Búsqueda de ejercicios del catálogo y candidatos de alternativas. Las usan las herramientas del conector MCP
// (search_exercises, find_alternatives) y las habilidades de edición de rutinas.

import { db } from "@atleta/db/client"
import { exercise, exerciseMuscle } from "@atleta/db/schema"
import { and, arrayContains, arrayOverlaps, eq, inArray, ne, or } from "drizzle-orm"
import { z } from "zod"
import { containsText } from "../lib/text-search"
import { attachDetails } from "../routers/exercises"
import { bodyZones, levels, patterns } from "./ai-routine-editor/catalog-constants"
import type { AlternativeInfo } from "./ai-routine-editor/alternatives"
import { matchesAvoid } from "./ai-routine-editor/avoid"
import { exerciseVisibilityWhere } from "./exercise-visibility"

export type Ctx = {
  userId: string
  teamId: string
  allowedEquipment: Set<string> | null
  knownIds: Set<string>
  /** Términos a excluir de search_exercises (nombre o equipamiento), ya normalizados. */
  avoid?: string[]
}

// Solo se ve el catálogo del equipo de la rutina (no los demás equipos del usuario)
function visibleTo(ctx: Ctx) {
  return exerciseVisibilityWhere({ userId: ctx.userId, teamIds: [ctx.teamId] })
}

const searchArgsSchema = z.object({
  query:           z.string().max(80).optional().nullable(),
  movementPattern: z.enum(patterns).optional().nullable(),
  bodyZone:        z.enum(bodyZones).optional().nullable(),
  difficulty:      z.enum(levels).optional().nullable(),
  warmupOnly:      z.boolean().optional().nullable(),
})

export async function searchExercises(raw: unknown, ctx: Ctx) {
  const args = searchArgsSchema.parse(raw)
  const rows = await db
    .select()
    .from(exercise)
    .where(and(
      visibleTo(ctx),
      args.query?.trim() ? containsText(exercise.name, args.query) : undefined,
      args.movementPattern ? arrayContains(exercise.movementPatterns, [args.movementPattern]) : undefined,
      args.difficulty ? eq(exercise.difficulty, args.difficulty) : undefined,
      args.warmupOnly ? eq(exercise.suitableFor, "warmup") : undefined,
    ))
    .limit(80)

  const results = (await attachDetails(rows))
    .filter((ex) => !args.bodyZone || ex.muscles.some((m) => m.role === "primary" && m.bodyZone === args.bodyZone))
    .filter((ex) => !ctx.allowedEquipment || ex.equipment.every((e) => ctx.allowedEquipment!.has(e.equipmentId)))
    .filter((ex) => !ctx.avoid?.length || !matchesAvoid({ name: ex.name, equipment: ex.equipment }, ctx.avoid))
    .slice(0, 12)

  for (const ex of results) ctx.knownIds.add(ex.id)

  return results.map((ex) => ({
    id: ex.id,
    name: ex.name,
    difficulty: ex.difficulty,
    patterns: ex.movementPatterns,
    warmup: ex.suitableFor === "warmup" || undefined,
    equipment: ex.equipment.map((e) => e.equipmentName),
    primaryMuscles: ex.muscles.filter((m) => m.role === "primary").map((m) => m.muscleName),
    contraindications: ex.contraindications ? ex.contraindications.slice(0, 160) : undefined,
  }))
}

type DetailedExercise = Awaited<ReturnType<typeof attachDetails>>[number]

function toAlternativeInfo(ex: DetailedExercise): AlternativeInfo {
  const primary = ex.muscles.filter((m) => m.role === "primary")
  return {
    id: ex.id,
    name: ex.name,
    difficulty: ex.difficulty,
    patterns: ex.movementPatterns,
    primaryMuscles: [...new Set(primary.map((m) => m.muscleName))],
    bodyZones: [...new Set(primary.map((m) => m.bodyZone))],
    equipment: ex.equipment.map((e) => e.equipmentName),
  }
}

const POOL_LIMIT = 300

/**
 * Candidatos para reemplazar `exerciseId`: ejercicios visibles que comparten patrón de movimiento o músculo
 * primario con él (el orden y la selección final los hace rankAlternatives). Respeta el equipo permitido.
 */
export async function findAlternativePool(exerciseId: string, ctx: Ctx): Promise<{ target: AlternativeInfo | null; pool: AlternativeInfo[] }> {
  const [row] = await db.select().from(exercise).where(and(visibleTo(ctx), eq(exercise.id, exerciseId))).limit(1)
  if (!row) return { target: null, pool: [] }
  const [detailed] = await attachDetails([row])
  const target = toAlternativeInfo(detailed!)
  const muscleIds = detailed!.muscles.filter((m) => m.role === "primary").map((m) => m.muscleId)

  const related = or(
    target.patterns.length ? arrayOverlaps(exercise.movementPatterns, target.patterns as (typeof patterns)[number][]) : undefined,
    muscleIds.length
      ? inArray(exercise.id, db.select({ id: exerciseMuscle.exerciseId }).from(exerciseMuscle).where(and(inArray(exerciseMuscle.muscleId, muscleIds), eq(exerciseMuscle.role, "primary"))))
      : undefined,
  )
  if (!related) return { target, pool: [] }

  const rows = await db.select().from(exercise).where(and(visibleTo(ctx), ne(exercise.id, exerciseId), related)).orderBy(exercise.name).limit(POOL_LIMIT)
  const pool = (await attachDetails(rows))
    .filter((ex) => !ctx.allowedEquipment || ex.equipment.every((e) => ctx.allowedEquipment!.has(e.equipmentId)))
    .map(toAlternativeInfo)
  return { target, pool }
}

