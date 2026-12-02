import { db } from "@atleta/db/client"
import { athleteSession, routine, trainingSession } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, eq, sql } from "drizzle-orm"
import { z } from "zod"
import { hasFeature } from "../lib/features"
import { buildAthleteWeek, type AthleteWeek, type WeekSessionInput } from "../services/athlete-week"
import { todayUtc } from "../services/session-assign"
import { calendarDate, MAX_CALENDAR_DAYS } from "../services/session-calendar"
import { enduranceViewsFor } from "../services/session-endurance"
import { featureProcedure, router } from "../trpc"
import { assertCanReadAthlete } from "./teams"

// Métricas por atleta (flag `endurance`): lee el coach del equipo o el propio atleta.
export const insightsRouter = router({
  // Semana (o rango de hasta 62 días) de un atleta en un equipo: programado contra terminado, volumen por zona y
  // disciplina, RPE, sRPE y comentarios. Reglas y forma en `services/athlete-week.ts` (D38–D43).
  athleteWeek: featureProcedure("endurance")
    .input(z.object({ teamId: z.string().uuid(), athleteId: z.string().min(1), from: z.string().date(), to: z.string().date() }))
    .query(async ({ ctx, input }): Promise<AthleteWeek> => {
      const span = (Date.parse(`${input.to}T00:00:00Z`) - Date.parse(`${input.from}T00:00:00Z`)) / 86_400_000
      if (span < 0) throw new TRPCError({ code: "BAD_REQUEST", message: "La fecha inicial debe ser anterior o igual a la final" })
      if (span > MAX_CALENDAR_DAYS) throw new TRPCError({ code: "BAD_REQUEST", message: `El rango máximo es de ${MAX_CALENDAR_DAYS} días` })
      await assertCanReadAthlete(ctx.session.user.id, input.teamId, input.athleteId)

      const today = todayUtc()
      const createdDay = sql`(${trainingSession.startedAt} at time zone 'UTC')::date`
      const rows = await db
        .select({
          sessionId: trainingSession.id,
          teamId: trainingSession.teamId,
          name: routine.name,
          category: routine.category,
          discipline: trainingSession.discipline,
          content: trainingSession.content,
          scheduledDate: trainingSession.scheduledDate,
          startedAt: trainingSession.startedAt,
          position: trainingSession.position,
          athleteStatus: athleteSession.status,
          rpe: athleteSession.rpe,
          comment: athleteSession.comment,
        })
        .from(athleteSession)
        .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
        .leftJoin(routine, eq(trainingSession.routineId, routine.id))
        .where(and(
          eq(athleteSession.athleteId, input.athleteId),
          eq(trainingSession.teamId, input.teamId),
          // Las que canceló el coach no cuentan; las que el atleta saltó sí (como en myCalendar). Saltar cierra el padre
          // como cancelado, así que no se distingue de una cancelación posterior del coach ni de `cancelAthlete` (D38)
          sql`(${trainingSession.status} <> 'cancelled' or ${athleteSession.status} = 'cancelled')`,
          // Misma fecha que myCalendar (calendarDate): una sin fecha y pendiente cae en hoy, así que entra si hoy está en el rango
          sql`(
            (${trainingSession.scheduledDate} between ${input.from}::date and ${input.to}::date)
            or (${trainingSession.scheduledDate} is null and (
              ${athleteSession.status} in ('scheduled', 'active')
              or ${createdDay} between ${input.from}::date and ${input.to}::date
            ))
          )`,
        ))

      // Las evaluaciones solo las ve quien tiene el flag `evaluation` (igual que el resto de lecturas)
      const canSeeEvaluation = hasFeature(ctx.session.user, "evaluation")
      const visible = rows
        .filter((r) => canSeeEvaluation || r.category !== "evaluation")
        .map((r) => ({ ...r, day: calendarDate({ scheduledDate: r.scheduledDate, startedAt: r.startedAt, athleteStatus: r.athleteStatus, today }) }))
        .filter((r) => r.day >= input.from && r.day <= input.to)

      // Estimate con las zonas del atleta vigentes en la fecha de cada sesión (una consulta de zonas por todo el rango)
      const views = await enduranceViewsFor(visible, () => input.athleteId)
      const sessions: WeekSessionInput[] = visible.map((r, i) => ({
        sessionId: r.sessionId,
        name: r.name,
        discipline: r.discipline,
        date: r.day,
        position: r.position,
        athleteStatus: r.athleteStatus,
        rpe: r.rpe,
        comment: r.comment,
        estimate: views[i]?.estimate ?? null,
      }))
      return buildAthleteWeek(sessions, { from: input.from, to: input.to, today })
    }),
})
