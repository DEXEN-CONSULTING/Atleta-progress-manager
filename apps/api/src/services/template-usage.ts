// "Quién la usa" de una plantilla publicada (Ajustes · Plantillas publicadas, T2.4). Solo lectura.
// Lo asignado es copia (V33): se rastrea por el origen que guarda cada copia.
//   - Plan: training_plan_assignment.plan_id → sesiones con plan_assignment_id.
//   - Sesión: training_session.routine_id (al borrar la rutina se pierde el vínculo).
// Cuenta atletas con copia activa (athlete_session scheduled/active en una sesión no cancelada).

import { db } from "@atleta/db/client"
import { athleteSession, routine, trainingPlan, trainingPlanAssignment, trainingPlanWorkout, trainingSession, user } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, asc, count, eq, inArray, ne } from "drizzle-orm"
import { assertCoach } from "../routers/teams"

export type TemplateUsage = { athletes: { athleteId: string; name: string; sessions: number }[]; totalAthletes: number }

const ACTIVE = ["scheduled", "active"] as const

async function usageWhere(teamId: string, where: ReturnType<typeof and>): Promise<TemplateUsage> {
  const rows = await db
    .select({ athleteId: athleteSession.athleteId, name: user.name, sessions: count() })
    .from(athleteSession)
    .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
    .innerJoin(user, eq(athleteSession.athleteId, user.id))
    .where(and(eq(trainingSession.teamId, teamId), ne(trainingSession.status, "cancelled"), inArray(athleteSession.status, [...ACTIVE]), where))
    .groupBy(athleteSession.athleteId, user.name)
    .orderBy(asc(user.name))
  return { athletes: rows.map((r) => ({ athleteId: r.athleteId, name: r.name, sessions: Number(r.sessions) })), totalAthletes: rows.length }
}

export async function planUsage(actorId: string, input: { planId: string }): Promise<TemplateUsage> {
  const [plan] = await db.select({ teamId: trainingPlan.teamId }).from(trainingPlan).where(eq(trainingPlan.id, input.planId)).limit(1)
  if (!plan) throw new TRPCError({ code: "NOT_FOUND" })
  await assertCoach(actorId, plan.teamId)
  const assignments = await db
    .select({ id: trainingPlanAssignment.id })
    .from(trainingPlanAssignment)
    .where(and(eq(trainingPlanAssignment.planId, input.planId), eq(trainingPlanAssignment.status, "active")))
  if (assignments.length === 0) return { athletes: [], totalAthletes: 0 }
  return usageWhere(plan.teamId, inArray(trainingSession.planAssignmentId, assignments.map((a) => a.id)))
}

export async function routineUsage(actorId: string, input: { id: string }): Promise<TemplateUsage> {
  const [r] = await db.select({ teamId: routine.teamId }).from(routine).where(eq(routine.id, input.id)).limit(1)
  if (!r) throw new TRPCError({ code: "NOT_FOUND" })
  await assertCoach(actorId, r.teamId)
  return usageWhere(r.teamId, eq(trainingSession.routineId, input.id))
}

/**
 * Planes del equipo (no archivados) que tienen esta rutina en alguno de sus huecos. Es lo que el editor de
 * entrenamientos muestra junto a "asignado a N atletas": aplicar un plan copia el contenido en ese momento, así que
 * editar la rutina solo cambia lo que se aplique desde ahora. Incluye mesociclos y plantillas de semana.
 */
export async function routinePlanUsage(actorId: string, input: { id: string }): Promise<{ plans: { id: string; name: string }[] }> {
  const [r] = await db.select({ teamId: routine.teamId }).from(routine).where(eq(routine.id, input.id)).limit(1)
  if (!r) throw new TRPCError({ code: "NOT_FOUND" })
  await assertCoach(actorId, r.teamId)
  const rows = await db
    .selectDistinct({ id: trainingPlan.id, name: trainingPlan.name })
    .from(trainingPlanWorkout)
    .innerJoin(trainingPlan, eq(trainingPlanWorkout.planId, trainingPlan.id))
    .where(and(eq(trainingPlanWorkout.routineId, input.id), eq(trainingPlan.teamId, r.teamId), ne(trainingPlan.status, "archived")))
    .orderBy(asc(trainingPlan.name), asc(trainingPlan.id))
  return { plans: rows }
}
