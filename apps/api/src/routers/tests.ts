import { db } from "@atleta/db/client"
import { athleteTest } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { DEFAULT_ZONE_COUNT, defaultZoneTemplate, ZoneTemplateError, type ZoneCount } from "@atleta/endurance"
import { and, asc, eq, gte, lte } from "drizzle-orm"
import { z } from "zod"
import { assertCoachOrSelf, isCoachOf } from "./season-access"
import { badRequest, loadSeason } from "../services/seasons"
import { athleteZoneListSchema, validateZonesForDiscipline, type ZoneDiscipline } from "../services/athlete-zones-schema"
import { getEffectiveZones, saveZoneSet } from "../services/athlete-zones"
import { getEffectiveLoadModel } from "../services/load-model"
import { isoDate, testBaseSchema, testResultError, testResultSchema, zoneProposalError } from "../services/season-rules"
import { featureProcedure, router } from "../trpc"
import { assertAthleteInTeam, assertCoach, assertMember } from "./teams"

// Tests del atleta (flag `seasons`): programar, registrar resultado y proponer/confirmar zonas (T4.3).
// El enlace test → versión de zonas vive en `athlete_test.zone_set_id` (no necesita migración).
const teamScope = z.object({ teamId: z.string().uuid() })
const testScope = teamScope.extend({ testId: z.string().uuid() })

async function loadTest(teamId: string, testId: string) {
  const [row] = await db.select().from(athleteTest).where(and(eq(athleteTest.id, testId), eq(athleteTest.teamId, teamId))).limit(1)
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Test no encontrado" })
  return row
}

// La temporada enlazada debe ser del mismo equipo y atleta
async function assertSeasonOfAthlete(teamId: string, seasonId: string, athleteId: string) {
  const s = await loadSeason(teamId, seasonId)
  if (s.athleteId !== athleteId) throw badRequest("La temporada es de otro atleta")
}

type TestRow = typeof athleteTest.$inferSelect

/** Calcula la propuesta (pura salvo por leer el modelo de carga del equipo y las zonas vigentes). */
async function buildProposal(t: TestRow) {
  const msg = zoneProposalError(t)
  if (msg) throw badRequest(msg)
  const discipline = t.discipline as ZoneDiscipline
  const zoneCount = ((await getEffectiveLoadModel(t.teamId, t.testDate))?.zoneCount ?? DEFAULT_ZONE_COUNT) as ZoneCount
  let proposed
  try {
    proposed = defaultZoneTemplate(discipline, t.result!, zoneCount)
  } catch (e) {
    if (e instanceof ZoneTemplateError) throw badRequest(e.message)
    throw e
  }
  const current = await getEffectiveZones(t.athleteId, t.teamId, discipline, t.testDate)
  return { discipline, zoneCount, reference: t.result!, current, proposed }
}

export const testsRouter = router({
  list: featureProcedure("seasons")
    .input(
      teamScope.extend({
        athleteId: z.string().min(1).optional(),
        seasonId: z.string().uuid().optional(),
        status: z.enum(["planned", "done", "cancelled"]).optional(),
        from: isoDate.optional(),
        to: isoDate.optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id
      const coach = await isCoachOf(userId, input.teamId)
      if (!coach && input.athleteId && input.athleteId !== userId) throw new TRPCError({ code: "FORBIDDEN" })
      const athleteId = coach ? input.athleteId : userId
      const conds = [eq(athleteTest.teamId, input.teamId)]
      if (athleteId) conds.push(eq(athleteTest.athleteId, athleteId))
      if (input.seasonId) conds.push(eq(athleteTest.seasonId, input.seasonId))
      if (input.status) conds.push(eq(athleteTest.status, input.status))
      if (input.from) conds.push(gte(athleteTest.testDate, input.from))
      if (input.to) conds.push(lte(athleteTest.testDate, input.to))
      return db.select().from(athleteTest).where(and(...conds)).orderBy(asc(athleteTest.testDate))
    }),

  get: featureProcedure("seasons")
    .input(testScope)
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId)
      const t = await loadTest(input.teamId, input.testId)
      await assertCoachOrSelf(ctx.session.user.id, input.teamId, t.athleteId)
      return t
    }),

  // Programa un test (estado planned). Si ya trae resultado, queda hecho.
  schedule: featureProcedure("seasons")
    .input(
      teamScope.extend({
        athleteId: z.string().min(1),
        seasonId: z.string().uuid().optional(),
        result: testResultSchema.optional(),
        ...testBaseSchema.shape,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      await assertAthleteInTeam(input.athleteId, input.teamId)
      if (input.seasonId) await assertSeasonOfAthlete(input.teamId, input.seasonId, input.athleteId)
      if (input.result) {
        const msg = testResultError(input.kind, input.result)
        if (msg) throw badRequest(msg)
      }
      const [row] = await db
        .insert(athleteTest)
        .values({ ...input, status: input.result ? "done" : "planned", createdBy: ctx.session.user.id })
        .returning()
      return row!
    }),

  // Cambia fecha, notas, temporada o tipo de un test que aún no está hecho
  update: featureProcedure("seasons")
    .input(
      testScope.extend({
        seasonId: z.string().uuid().nullable().optional(),
        discipline: testBaseSchema.shape.discipline.optional(),
        kind: testBaseSchema.shape.kind.optional(),
        testDate: isoDate.optional(),
        notes: testBaseSchema.shape.notes,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const t = await loadTest(input.teamId, input.testId)
      if (t.status === "done" && (input.kind || input.discipline)) throw badRequest("Un test hecho no cambia de tipo ni de disciplina")
      if (input.seasonId) await assertSeasonOfAthlete(input.teamId, input.seasonId, t.athleteId)
      const { teamId: _t, testId: _i, ...patch } = input
      if (Object.keys(patch).length === 0) return t
      const [row] = await db.update(athleteTest).set(patch).where(eq(athleteTest.id, t.id)).returning()
      return row!
    }),

  // Registra el resultado: el test pasa a done (fecha opcional si se hizo otro día)
  recordResult: featureProcedure("seasons")
    .input(testScope.extend({ result: testResultSchema, testDate: isoDate.optional(), notes: testBaseSchema.shape.notes }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const t = await loadTest(input.teamId, input.testId)
      if (t.status === "cancelled") throw badRequest("El test está cancelado")
      const msg = testResultError(t.kind, input.result)
      if (msg) throw badRequest(msg)
      const [row] = await db
        .update(athleteTest)
        .set({ status: "done", result: input.result, ...(input.testDate ? { testDate: input.testDate } : {}), ...(input.notes !== undefined ? { notes: input.notes } : {}) })
        .where(eq(athleteTest.id, t.id))
        .returning()
      return row!
    }),

  cancel: featureProcedure("seasons")
    .input(testScope)
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const t = await loadTest(input.teamId, input.testId)
      if (t.status === "done") throw badRequest("Un test hecho no se cancela")
      const [row] = await db.update(athleteTest).set({ status: "cancelled" }).where(eq(athleteTest.id, t.id)).returning()
      return row!
    }),

  delete: featureProcedure("seasons")
    .input(testScope)
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      await loadTest(input.teamId, input.testId)
      await db.delete(athleteTest).where(eq(athleteTest.id, input.testId))
      return { ok: true as const }
    }),

  // Propuesta de zonas desde un test hecho: rangos vigentes a la fecha del test contra los nuevos. Solo lectura.
  proposeZones: featureProcedure("seasons")
    .input(testScope)
    .query(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const t = await loadTest(input.teamId, input.testId)
      return {
        testId: t.id,
        athleteId: t.athleteId,
        kind: t.kind,
        testDate: t.testDate,
        alreadyConfirmed: t.zoneSetId !== null,
        ...(await buildProposal(t)),
      }
    }),

  // Crea la versión de zonas (effective_from = fecha del test) y la enlaza al test. Una sola vez por test.
  confirmZones: featureProcedure("seasons")
    .input(testScope.extend({ zones: athleteZoneListSchema.optional() }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const first = await loadTest(input.teamId, input.testId)
      if (first.zoneSetId) throw new TRPCError({ code: "CONFLICT", message: "Las zonas de este test ya se confirmaron" })
      const proposal = await buildProposal(first)
      const zones = input.zones ?? proposal.proposed
      if (input.zones) {
        const check = z.array(z.unknown()).superRefine((_z, c) => validateZonesForDiscipline(proposal.discipline, input.zones!, c)).safeParse(input.zones)
        const issues = check.success ? [] : check.error.issues.map((i) => i.message)
        if (issues.length) throw badRequest(issues.join(". "))
      }
      return db.transaction(async (tx) => {
        // Bloquea la fila: dos confirmaciones simultáneas no crean dos versiones
        const [t] = await tx.select().from(athleteTest).where(eq(athleteTest.id, first.id)).for("update")
        if (!t || t.zoneSetId) throw new TRPCError({ code: "CONFLICT", message: "Las zonas de este test ya se confirmaron" })
        const saved = await saveZoneSet(
          {
            teamId: t.teamId,
            athleteId: t.athleteId,
            discipline: proposal.discipline,
            zones,
            reference: t.result,
            effectiveFrom: t.testDate,
            createdBy: ctx.session.user.id,
          },
          tx,
        )
        const [row] = await tx.update(athleteTest).set({ zoneSetId: saved.id }).where(eq(athleteTest.id, t.id)).returning()
        return { test: row!, zoneSet: saved }
      })
    }),
})
