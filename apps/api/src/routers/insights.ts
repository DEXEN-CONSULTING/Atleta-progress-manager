import { db } from "@atleta/db/client"
import { athleteSession, routine, teamMember, trainingSession, user } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import type { LoadModel } from "@atleta/endurance"
import { and, eq, inArray, or, sql } from "drizzle-orm"
import { z } from "zod"
import { hasFeature } from "../lib/features"
import { buildAthleteHistory, MAX_HISTORY_DAYS, type AthleteHistory } from "../services/athlete-history"
import { buildAthleteWeek, type AthleteWeek, type WeekSessionInput } from "../services/athlete-week"
import { todayUtc } from "../services/session-assign"
import { calendarDate, MAX_CALENDAR_DAYS } from "../services/session-calendar"
import { listLoadModelVersions } from "../services/load-model"
import { enduranceViewsFor } from "../services/session-endurance"
import { featureProcedure, router } from "../trpc"
import { assertAthleteInTeam, assertCanReadAthlete, assertCoach } from "./teams"

export type TeamWeekAthlete = {
  athleteId: string
  name: string
  sessionsPlanned: number
  sessionsCompleted: number
  /** completadas / (completadas + saltadas + vencidas) × 100; null si todavía no hay nada exigible. */
  compliance: number | null
  rpeAvg: number | null
  sRPE: number | null
}

function assertRange(from: string, to: string) {
  const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
  if (span < 0) throw new TRPCError({ code: "BAD_REQUEST", message: "La fecha inicial debe ser anterior o igual a la final" })
  if (span > MAX_CALENDAR_DAYS) throw new TRPCError({ code: "BAD_REQUEST", message: `El rango máximo es de ${MAX_CALENDAR_DAYS} días` })
}

/**
 * Sesiones de los atletas dados en el equipo y el rango, con fecha (`calendarDate`) y estimate (zonas vigentes por
 * atleta y fecha, una consulta para todo el lote). Las evaluaciones solo con el flag `evaluation`.
 */
async function loadWeekRows(p: { user: Parameters<typeof hasFeature>[0]; teamId: string; athletes: string[]; from: string; to: string; today: string }) {
  const { teamId, from, to, today } = p
  const createdDay = sql`(${trainingSession.startedAt} at time zone 'UTC')::date`
  const rows = await db
    .select({
      sessionId: trainingSession.id,
      athleteId: athleteSession.athleteId,
      teamId: trainingSession.teamId,
      name: routine.name,
      category: routine.category,
      discipline: trainingSession.discipline,
      content: trainingSession.content,
      scheduledDate: trainingSession.scheduledDate,
      startedAt: trainingSession.startedAt,
      position: trainingSession.position,
      sessionStatus: trainingSession.status,
      athleteStatus: athleteSession.status,
      rpe: athleteSession.rpe,
      comment: athleteSession.comment,
    })
    .from(athleteSession)
    .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
    .leftJoin(routine, eq(trainingSession.routineId, routine.id))
    .where(and(
      inArray(athleteSession.athleteId, p.athletes),
      eq(trainingSession.teamId, teamId),
      // Entran también las que canceló el coach (se listan como `cancelled`, sin contar en el agregado). Saltar cierra el
      // padre como cancelado, así que "sesión cancelada + atleta cancelado" se lee como saltada y no se distingue
      // de una cancelación posterior del coach ni de `cancelAthlete` (D38, D57)
      // Misma fecha que myCalendar (calendarDate): una sin fecha y pendiente cae en hoy, así que entra si hoy está en el rango.
      // Excepción: la que canceló el coach (padre cancelado) nunca es "pendiente": se ubica en su día de creación (UTC)
      sql`(
        (${trainingSession.scheduledDate} between ${from}::date and ${to}::date)
        or (${trainingSession.scheduledDate} is null and (
          (${athleteSession.status} in ('scheduled', 'active') and ${trainingSession.status} <> 'cancelled')
          or ${createdDay} between ${from}::date and ${to}::date
        ))
      )`,
    ))

  const canSeeEvaluation = hasFeature(p.user, "evaluation")
  const visible = rows
    .filter((r) => canSeeEvaluation || r.category !== "evaluation")
    .map((r) => ({
      ...r,
      // Padre cancelado sin fecha: día de creación, no "hoy" (se trata como no pendiente)
      day: calendarDate({ scheduledDate: r.scheduledDate, startedAt: r.startedAt, athleteStatus: r.sessionStatus === "cancelled" ? "cancelled" : r.athleteStatus, today }),
    }))
    .filter((r) => r.day >= from && r.day <= to)

  const views = await enduranceViewsFor(visible, (r) => r.athleteId)
  return visible.map((r, i): WeekSessionInput & { athleteId: string } => ({
    athleteId: r.athleteId,
    sessionId: r.sessionId,
    name: r.name,
    discipline: r.discipline,
    date: r.day,
    position: r.position,
    athleteStatus: r.athleteStatus,
    // Una fila del atleta ya `completed` sigue completada aunque el coach cancele el padre después
    cancelledByCoach: r.sessionStatus === "cancelled" && r.athleteStatus !== "cancelled" && r.athleteStatus !== "completed",
    rpe: r.rpe,
    comment: r.comment,
    estimate: views[i]?.estimate ?? null,
  }))
}

// Métricas por atleta (flag `endurance`): lee el coach del equipo o el propio atleta.
export const insightsRouter = router({
  // Semana (o rango de hasta 62 días) de un atleta en un equipo: programado contra terminado, volumen por zona y
  // disciplina, RPE, sRPE y comentarios. Reglas y forma en `services/athlete-week.ts` (D38–D43).
  athleteWeek: featureProcedure("endurance")
    .input(z.object({ teamId: z.string().uuid(), athleteId: z.string().min(1), from: z.string().date(), to: z.string().date() }))
    .query(async ({ ctx, input }): Promise<AthleteWeek> => {
      assertRange(input.from, input.to)
      await assertCanReadAthlete(ctx.session.user.id, input.teamId, input.athleteId)

      const today = todayUtc()
      const rows = await loadWeekRows({ user: ctx.session.user, teamId: input.teamId, athletes: [input.athleteId], from: input.from, to: input.to, today })
      return buildAthleteWeek(rows, { from: input.from, to: input.to, today })
    }),

  // Resumen de la semana de todos los atletas del equipo (solo coach), en una sola pasada: una consulta de sesiones, una de
  // zonas y una de atletas, sin consultas por atleta. Mismas reglas que `athleteWeek` por atleta (D57).
  teamWeek: featureProcedure("endurance")
    .input(z.object({ teamId: z.string().uuid(), from: z.string().date(), to: z.string().date() }))
    .query(async ({ ctx, input }): Promise<TeamWeekAthlete[]> => {
      assertRange(input.from, input.to)
      await assertCoach(ctx.session.user.id, input.teamId)
      const athletes = await db
        .select({ athleteId: user.id, name: user.name, email: user.email })
        .from(teamMember)
        .innerJoin(user, eq(teamMember.userId, user.id))
        .where(and(eq(teamMember.teamId, input.teamId), or(eq(teamMember.role, "athlete"), eq(teamMember.selfAthlete, true))))
      if (athletes.length === 0) return []

      const today = todayUtc()
      const rows = await loadWeekRows({ user: ctx.session.user, teamId: input.teamId, athletes: athletes.map((a) => a.athleteId), from: input.from, to: input.to, today })
      const byAthlete = new Map<string, WeekSessionInput[]>()
      for (const { athleteId, ...row } of rows) {
        if (row.cancelledByCoach) continue
        const list = byAthlete.get(athleteId) ?? []
        list.push(row)
        byAthlete.set(athleteId, list)
      }
      return athletes
        .map((a) => {
          const { totals } = buildAthleteWeek(byAthlete.get(a.athleteId) ?? [], { from: input.from, to: input.to, today })
          return {
            athleteId: a.athleteId,
            name: a.name || a.email,
            sessionsPlanned: totals.sessions.planned,
            sessionsCompleted: totals.sessions.completed,
            compliance: totals.compliancePct,
            rpeAvg: totals.rpe.mean,
            sRPE: totals.srpe.total,
          }
        })
        .sort((x, y) => x.name.localeCompare(y.name, "es"))
    }),

  // Historial del atleta (solo coach, V42/V52): serie semanal (mensual si el rango pasa de 26 semanas) con cumplimiento,
  // carga (ECOs con el modelo vigente en la fecha de cada sesión; sin modelo, sRPE), minutos por disciplina/zona y el
  // detalle por sesión. Sin tablas nuevas: todo sale de las sesiones. Forma y reglas en `services/athlete-history.ts`.
  athleteHistory: featureProcedure("endurance")
    .input(z.object({ teamId: z.string().uuid(), athleteId: z.string().min(1), from: z.string().date(), to: z.string().date() }))
    .query(async ({ ctx, input }): Promise<AthleteHistory> => {
      const span = (Date.parse(`${input.to}T00:00:00Z`) - Date.parse(`${input.from}T00:00:00Z`)) / 86_400_000
      if (span < 0) throw new TRPCError({ code: "BAD_REQUEST", message: "La fecha inicial debe ser anterior o igual a la final" })
      if (span > MAX_HISTORY_DAYS) throw new TRPCError({ code: "BAD_REQUEST", message: `El rango máximo es de ${MAX_HISTORY_DAYS} días` })
      await assertCoach(ctx.session.user.id, input.teamId)
      await assertAthleteInTeam(input.athleteId, input.teamId)

      const today = todayUtc()
      const [rows, versions] = await Promise.all([
        loadWeekRows({ user: ctx.session.user, teamId: input.teamId, athletes: [input.athleteId], from: input.from, to: input.to, today }),
        listLoadModelVersions(input.teamId),
      ])
      return buildAthleteHistory(rows, { from: input.from, to: input.to, today, versions: versions as unknown as LoadModel[] })
    }),
})
