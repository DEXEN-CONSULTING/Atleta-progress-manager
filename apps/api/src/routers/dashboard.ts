import { db } from "@atleta/db/client"
import { athleteSession, athleteZoneSet, teamMember, trainingPlan, trainingPlanAssignment, trainingPlanWeek, trainingSession, user } from "@atleta/db/schema"
import { pickLoadModel, type LoadModel } from "@atleta/endurance"
import { and, between, count, eq, inArray, isNotNull, lte, ne, or, sql } from "drizzle-orm"
import { z } from "zod"
import type { AthleteWeek } from "../services/athlete-week"
import { athletePendings, mesoWeek, weekLoad, type HomeLoad, type HomePending, type MesoWeek } from "../services/dashboard-home"
import { listLoadModelVersions } from "../services/load-model"
import { addDays, mondayOf } from "../services/plan-calendar"
import { todayUtc } from "../services/session-assign"
import { createCallerFactory, featureProcedure, router } from "../trpc"
import { insightsRouter } from "./insights"
import { assertCoach } from "./teams"

export type HomeAthlete = {
  athleteId: string
  name: string
  sessions: AthleteWeek["totals"]["sessions"]
  /** completadas / (completadas + saltadas + vencidas) × 100; null si todavía no hay nada exigible. */
  compliance: number | null
  load: HomeLoad
  mesocycle: MesoWeek | null
  /** true si el atleta tiene algún pendiente (V14). */
  attention: boolean
}

export type DashboardHome = {
  today: string
  week: { from: string; to: string }
  /** Método con que se expresa la carga de todos los atletas (modelo vigente del equipo; sin modelo, sRPE). */
  loadMethod: "eco" | "srpe"
  pendings: HomePending[]
  athletes: HomeAthlete[]
}

const CONCURRENCY = 8
const createInsightsCaller = createCallerFactory(insightsRouter)

// Inicio del coach (flag `endurance`, solo coach del equipo). La semana de cada atleta sale de `insights.athleteWeek`
// (mismo contrato y reglas); aquí solo se agrega carga en ECOs, mesociclo y pendientes del día.
export const dashboardRouter = router({
  home: featureProcedure("endurance")
    .input(z.object({ teamId: z.string().uuid() }))
    .query(async ({ ctx, input }): Promise<DashboardHome> => {
      const { teamId } = input
      await assertCoach(ctx.session.user.id, teamId)
      const today = todayUtc()
      const from = mondayOf(today)
      const to = addDays(from, 6)
      const nextFrom = addDays(from, 7)
      const nextTo = addDays(from, 13)

      const athletes = await db
        .select({ athleteId: user.id, name: user.name, email: user.email })
        .from(teamMember)
        .innerJoin(user, eq(teamMember.userId, user.id))
        .where(and(eq(teamMember.teamId, teamId), or(eq(teamMember.role, "athlete"), eq(teamMember.selfAthlete, true))))
      if (athletes.length === 0) return { today, week: { from, to }, loadMethod: "srpe", pendings: [], athletes: [] }
      const ids = athletes.map((a) => a.athleteId)

      const versions = await listLoadModelVersions(teamId)
      const model = pickLoadModel(versions, today) as (LoadModel & { id: string }) | null

      // Semana de cada atleta con athleteWeek (reutiliza permisos, flags y reglas; no se duplica su lógica)
      const caller = createInsightsCaller(ctx)
      const weeks = new Map<string, AthleteWeek>()
      for (let i = 0; i < ids.length; i += CONCURRENCY) {
        await Promise.all(
          ids.slice(i, i + CONCURRENCY).map(async (athleteId) => {
            weeks.set(athleteId, await caller.athleteWeek({ teamId, athleteId, from, to }))
          }),
        )
      }

      const [nextRows, zoneRows, planRows] = await Promise.all([
        // Sesiones programadas de la semana siguiente (no canceladas) por atleta
        db
          .select({ athleteId: athleteSession.athleteId, n: count() })
          .from(athleteSession)
          .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
          .where(and(
            inArray(athleteSession.athleteId, ids),
            eq(trainingSession.teamId, teamId),
            between(trainingSession.scheduledDate, nextFrom, nextTo),
            ne(athleteSession.status, "cancelled"),
            ne(trainingSession.status, "cancelled"),
          ))
          .groupBy(athleteSession.athleteId),
        db
          .selectDistinct({ athleteId: athleteZoneSet.athleteId })
          .from(athleteZoneSet)
          .where(and(eq(athleteZoneSet.teamId, teamId), inArray(athleteZoneSet.athleteId, ids), lte(athleteZoneSet.effectiveFrom, today))),
        // Mesociclo = asignación de plan activa con sesiones del atleta
        db
          .selectDistinct({
            athleteId: athleteSession.athleteId,
            planId: trainingPlanAssignment.planId,
            planName: trainingPlan.name,
            startDate: trainingPlanAssignment.startDate,
            totalWeeks: sql<number>`(select count(*)::int from ${trainingPlanWeek} where ${trainingPlanWeek.planId} = ${trainingPlanAssignment.planId})`,
          })
          .from(trainingSession)
          .innerJoin(athleteSession, eq(athleteSession.sessionId, trainingSession.id))
          .innerJoin(trainingPlanAssignment, eq(trainingSession.planAssignmentId, trainingPlanAssignment.id))
          .innerJoin(trainingPlan, eq(trainingPlanAssignment.planId, trainingPlan.id))
          .where(and(
            eq(trainingPlanAssignment.teamId, teamId),
            eq(trainingPlanAssignment.status, "active"),
            isNotNull(trainingSession.planAssignmentId),
            inArray(athleteSession.athleteId, ids),
          )),
      ])
      const nextBy = new Map(nextRows.map((r) => [r.athleteId, r.n]))
      const withZones = new Set(zoneRows.map((r) => r.athleteId))
      const mesoBy = new Map<string, MesoWeek & { startDate: string }>()
      for (const r of planRows) {
        if (!r.planId) continue
        const m = mesoWeek({ planId: r.planId, planName: r.planName, startDate: r.startDate, totalWeeks: r.totalWeeks, today, mondayOf })
        const cur = mesoBy.get(r.athleteId)
        // Si hay varias vigentes, la de inicio más reciente
        if (m && (!cur || r.startDate > cur.startDate)) mesoBy.set(r.athleteId, { ...m, startDate: r.startDate })
      }

      const pendings: HomePending[] = []
      const rows: HomeAthlete[] = athletes
        .map((a) => {
          const name = a.name || a.email
          const week = weeks.get(a.athleteId)!
          const mine = athletePendings({ athleteId: a.athleteId, name, week, nextWeekSessions: nextBy.get(a.athleteId) ?? 0, hasZones: withZones.has(a.athleteId) })
          pendings.push(...mine)
          const meso = mesoBy.get(a.athleteId)
          return {
            athleteId: a.athleteId,
            name,
            sessions: week.totals.sessions,
            compliance: week.totals.compliancePct,
            load: weekLoad(week, model),
            mesocycle: meso ? { planId: meso.planId, planName: meso.planName, week: meso.week, totalWeeks: meso.totalWeeks } : null,
            attention: mine.length > 0,
          }
        })
        .sort((x, y) => x.name.localeCompare(y.name, "es"))
      pendings.sort((x, y) => x.athleteName.localeCompare(y.athleteName, "es"))

      return { today, week: { from, to }, loadMethod: model?.method === "eco" ? "eco" : "srpe", pendings, athletes: rows }
    }),
})
