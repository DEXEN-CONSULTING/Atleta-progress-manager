import { db } from "@atleta/db/client"
import { team, teamGroup, teamGroupMember, teamInvite, teamMember, user } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, eq, gt, inArray, or } from "drizzle-orm"
import { randomBytes } from "node:crypto"
import { z } from "zod"
import { countAthletePlazas, createTeamWithCoach, ensureDefaultTeam } from "../services/team-setup"
import { hasFeature } from "../lib/features"
import { featureProcedure, protectedProcedure, router } from "../trpc"

export const teamsRouter = router({
  create: protectedProcedure
    .input(z.object({ name: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      return createTeamWithCoach(db, ctx.session.user.id, input.name)
    }),

  // Equipo "Mi equipo" con auto-entrenamiento para quien aún no tiene ninguno.
  // Idempotente: si ya pertenece a algún equipo no crea nada.
  ensureDefault: protectedProcedure.mutation(({ ctx }) => ensureDefaultTeam(ctx.session.user.id)),

  list: protectedProcedure.query(async ({ ctx }) => {
    return db
      .select({ team, role: teamMember.role, selfAthlete: teamMember.selfAthlete })
      .from(teamMember)
      .innerJoin(team, eq(teamMember.teamId, team.id))
      .where(eq(teamMember.userId, ctx.session.user.id))
  }),

  getInviteLink: protectedProcedure
    .input(z.object({ teamId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const [invite] = await db
        .select({ token: teamInvite.token, expiresAt: teamInvite.expiresAt })
        .from(teamInvite)
        .where(and(eq(teamInvite.teamId, input.teamId), gt(teamInvite.expiresAt, new Date())))
        .limit(1)
      return invite ?? null
    }),

  generateInviteLink: protectedProcedure
    .input(z.object({ teamId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)

      const [teamData] = await db.select().from(team).where(eq(team.id, input.teamId)).limit(1)
      const athleteCount = await countAthletePlazas(db, input.teamId)

      if (athleteCount >= teamData.maxAthletes) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "El equipo ha alcanzado el límite de atletas" })
      }

      await db.delete(teamInvite).where(eq(teamInvite.teamId, input.teamId))
      const token = randomBytes(24).toString("hex")
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      await db.insert(teamInvite).values({ teamId: input.teamId, token, createdBy: ctx.session.user.id, expiresAt })
      return { token, expiresAt }
    }),

  joinViaInvite: protectedProcedure
    .input(z.object({ token: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [invite] = await db.select().from(teamInvite).where(eq(teamInvite.token, input.token)).limit(1)
      if (!invite) throw new TRPCError({ code: "NOT_FOUND", message: "Invitación no válida o expirada" })
      if (invite.expiresAt < new Date()) throw new TRPCError({ code: "BAD_REQUEST", message: "La invitación ha expirado" })

      const [existing] = await db
        .select()
        .from(teamMember)
        .where(and(eq(teamMember.teamId, invite.teamId), eq(teamMember.userId, ctx.session.user.id)))
        .limit(1)

      if (!existing) {
        const [teamData] = await db.select().from(team).where(eq(team.id, invite.teamId)).limit(1)
        const athleteCount = await countAthletePlazas(db, invite.teamId)

        if (athleteCount >= teamData.maxAthletes) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "El equipo ya está lleno" })
        }

        await db.insert(teamMember).values({ teamId: invite.teamId, userId: ctx.session.user.id, role: "athlete" })
      }

      // Single-use: delete the invite regardless of whether user was already a member
      await db.delete(teamInvite).where(eq(teamInvite.id, invite.id))

      const [teamData] = await db.select().from(team).where(eq(team.id, invite.teamId)).limit(1)
      return { teamId: invite.teamId, teamName: teamData.name, logoDataUrl: teamData.logoDataUrl ?? null, alreadyMember: !!existing }
    }),

  updateMemberRole: protectedProcedure
    .input(z.object({ teamId: z.string().uuid(), userId: z.string(), role: z.enum(["coach", "athlete"]) }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      if (input.userId === ctx.session.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "No puedes cambiar tu propio rol" })
      await db
        .update(teamMember)
        .set({ role: input.role })
        .where(and(eq(teamMember.teamId, input.teamId), eq(teamMember.userId, input.userId)))
    }),

  // Permite a un coach entrenar dentro de su propio equipo (aparecer como atleta
  // en la asignación de sesiones) sin pasar por updateMemberRole, que bloquea
  // que un coach edite su propio rol de gestión.
  toggleSelfTraining: protectedProcedure
    .input(z.object({ teamId: z.string().uuid(), enabled: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const member = await assertCoach(ctx.session.user.id, input.teamId)
      // Activarlo ocupa una plaza de atleta; desactivarlo siempre se permite.
      if (input.enabled && !member.selfAthlete) {
        const [teamData] = await db.select().from(team).where(eq(team.id, input.teamId)).limit(1)
        if ((await countAthletePlazas(db, input.teamId)) >= teamData.maxAthletes) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "No hay plazas de atleta disponibles para el auto-entrenamiento" })
        }
      }
      await db
        .update(teamMember)
        .set({ selfAthlete: input.enabled })
        .where(and(eq(teamMember.teamId, input.teamId), eq(teamMember.userId, ctx.session.user.id)))
    }),

  deleteTeam: protectedProcedure
    .input(z.object({ teamId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      await db.delete(team).where(eq(team.id, input.teamId))
    }),

  removeMember: protectedProcedure
    .input(z.object({ teamId: z.string().uuid(), userId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      if (input.userId === ctx.session.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "No puedes eliminarte del equipo" })
      // Al salir del equipo, también sale de los grupos de ese equipo (si no, quedaba como miembro fantasma)
      await db.transaction(async (tx) => {
        const groupIds = (await tx.select({ id: teamGroup.id }).from(teamGroup).where(eq(teamGroup.teamId, input.teamId))).map((g) => g.id)
        if (groupIds.length > 0) {
          await tx.delete(teamGroupMember).where(and(inArray(teamGroupMember.groupId, groupIds), eq(teamGroupMember.athleteId, input.userId)))
        }
        await tx
          .delete(teamMember)
          .where(and(eq(teamMember.teamId, input.teamId), eq(teamMember.userId, input.userId)))
      })
    }),

  members: protectedProcedure
    .input(z.object({ teamId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId)
      return db
        .select({
          id: teamMember.id,
          userId: teamMember.userId,
          role: teamMember.role,
          selfAthlete: teamMember.selfAthlete,
          userName: user.name,
          userEmail: user.email,
        })
        .from(teamMember)
        .innerJoin(user, eq(teamMember.userId, user.id))
        .where(eq(teamMember.teamId, input.teamId))
    }),

  // Modo del equipo (solo UI por ahora): multideporte exige la función `endurance` del coach
  setSportMode: protectedProcedure
    .input(z.object({ teamId: z.string().uuid(), mode: z.enum(["classic", "multisport"]) }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      if (input.mode === "multisport" && !hasFeature(ctx.session.user, "endurance")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "El modo multideporte aún no está disponible para tu cuenta" })
      }
      await db.update(team).set({ sportMode: input.mode }).where(eq(team.id, input.teamId))
      return { sportMode: input.mode }
    }),

  // Método de zonas del equipo (D60): generic = plantilla genérica; aiym = anclas Z2/Z4/Z6 (exige `endurance`)
  setZoneMethod: protectedProcedure
    .input(z.object({ teamId: z.string().uuid(), method: z.enum(["generic", "aiym"]) }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      if (!hasFeature(ctx.session.user, "endurance")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "El método de zonas aún no está disponible para tu cuenta" })
      }
      await db.update(team).set({ zoneMethod: input.method }).where(eq(team.id, input.teamId))
      return { zoneMethod: input.method }
    }),

  getBranding: protectedProcedure
    .input(z.object({ teamId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await assertMember(ctx.session.user.id, input.teamId)
      const [data] = await db
        .select({ logoDataUrl: team.logoDataUrl, brandPalette: team.brandPalette })
        .from(team)
        .where(eq(team.id, input.teamId))
        .limit(1)
      return data ?? null
    }),

  updateBranding: featureProcedure("team_appearance")
    .input(z.object({
      teamId: z.string().uuid(),
      logoDataUrl: z.string().optional(),
      brandColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      await db.update(team).set({
        ...(input.logoDataUrl !== undefined && { logoDataUrl: input.logoDataUrl }),
        ...(input.brandColor !== undefined && { brandPalette: { color: input.brandColor } }),
      }).where(eq(team.id, input.teamId))
    }),
})

// Helpers — shared with other routers via re-export
export async function assertMember(userId: string, teamId: string) {
  const [member] = await db
    .select()
    .from(teamMember)
    .where(and(eq(teamMember.userId, userId), eq(teamMember.teamId, teamId)))
    .limit(1)
  if (!member) throw new TRPCError({ code: "FORBIDDEN" })
  return member
}

export async function assertCoach(userId: string, teamId: string) {
  const member = await assertMember(userId, teamId)
  if (member.role !== "coach") throw new TRPCError({ code: "FORBIDDEN" })
  return member
}

// NOT_FOUND (no FORBIDDEN) para no revelar si el atleta existe en otro equipo
export async function assertAthleteInTeam(athleteId: string, teamId: string) {
  const [member] = await db
    .select()
    .from(teamMember)
    .where(and(eq(teamMember.userId, athleteId), eq(teamMember.teamId, teamId), or(eq(teamMember.role, "athlete"), eq(teamMember.selfAthlete, true))))
    .limit(1)
  if (!member) throw new TRPCError({ code: "NOT_FOUND" })
  return member
}

/** Lectura de datos de un atleta: él mismo (basta ser miembro) o un coach del equipo; el atleta debe ser del equipo. */
export async function assertCanReadAthlete(userId: string, teamId: string, athleteId: string) {
  if (userId === athleteId) await assertMember(userId, teamId)
  else await assertCoach(userId, teamId)
  await assertAthleteInTeam(athleteId, teamId)
}
