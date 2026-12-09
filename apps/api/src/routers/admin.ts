// Panel de administración global (/admin): cuentas nuevas, usuarios y equipos (filiales). Todo es `adminProcedure`:
// el rol de administrador es global (`user.is_admin`) y no depende de ser coach o atleta de algún equipo.

import { db } from "@atleta/db/client"
import { session, team, teamGroup, teamGroupMember, teamMember, user } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, asc, count, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm"
import { z } from "zod"
import { adminProcedure, router } from "../trpc"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

const TeamRole = z.enum(["coach", "athlete"])
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()

const bad = (message: string) => new TRPCError({ code: "BAD_REQUEST", message })

/** Escapa los comodines de LIKE para que la búsqueda sea literal. */
function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

/** Plazas ocupadas en un equipo sin contar a `userId` (para validar altas y cambios de rol). */
async function occupancy(tx: Pick<Tx, "select">, teamId: string, excludeUserId: string) {
  const [row] = await tx
    .select({
      coaches: sql<number>`count(*) filter (where ${teamMember.role} = 'coach')::int`,
      athletes: sql<number>`count(*) filter (where ${teamMember.role} = 'athlete' or ${teamMember.selfAthlete})::int`,
    })
    .from(teamMember)
    .where(and(eq(teamMember.teamId, teamId), ne(teamMember.userId, excludeUserId)))
  return row ?? { coaches: 0, athletes: 0 }
}

/** Alta o cambio de rol de un usuario en un equipo, respetando los límites de coaches y atletas. */
async function setMember(tx: Tx, userId: string, teamId: string, role: "coach" | "athlete") {
  const [t] = await tx.select().from(team).where(eq(team.id, teamId)).limit(1)
  if (!t) throw new TRPCError({ code: "NOT_FOUND", message: "Equipo no encontrado" })
  const occ = await occupancy(tx, teamId, userId)
  if (role === "coach" && occ.coaches >= t.maxCoaches) throw bad(`«${t.name}» ya tiene el máximo de coaches (${t.maxCoaches}). Amplía el límite del equipo primero.`)
  if (role === "athlete" && occ.athletes >= t.maxAthletes) throw bad(`«${t.name}» ya tiene el máximo de atletas (${t.maxAthletes}). Amplía el límite del equipo primero.`)
  const [existing] = await tx
    .select({ id: teamMember.id })
    .from(teamMember)
    .where(and(eq(teamMember.teamId, teamId), eq(teamMember.userId, userId)))
    .limit(1)
  if (existing) await tx.update(teamMember).set({ role }).where(eq(teamMember.id, existing.id))
  else await tx.insert(teamMember).values({ teamId, userId, role })
}

async function getUserOrThrow(userId: string) {
  const [u] = await db.select().from(user).where(eq(user.id, userId)).limit(1)
  if (!u) throw new TRPCError({ code: "NOT_FOUND", message: "Usuario no encontrado" })
  return u
}

export const adminRouter = router({
  // Contadores: el navbar consulta `pendingCount` cada tanto para avisar de cuentas por revisar
  pendingCount: adminProcedure.query(async () => {
    const [row] = await db.select({ n: count() }).from(user).where(eq(user.accessStatus, "pending"))
    return row?.n ?? 0
  }),

  summary: adminProcedure.query(async () => {
    const [byStatus, [teams]] = await Promise.all([
      db.select({ status: user.accessStatus, n: count() }).from(user).groupBy(user.accessStatus),
      db.select({ n: count() }).from(team),
    ])
    const n = (s: string) => byStatus.find((r) => r.status === s)?.n ?? 0
    return { pending: n("pending"), approved: n("approved"), rejected: n("rejected"), teams: teams?.n ?? 0 }
  }),

  users: adminProcedure
    .input(
      z.object({
        status: z.enum(["all", "pending", "approved", "rejected"]).default("all"),
        search: z.string().trim().max(100).optional(),
        limit: z.number().int().min(1).max(100).default(50),
        offset: z.number().int().min(0).default(0),
      }),
    )
    .query(async ({ input }) => {
      const filters = [
        input.status !== "all" ? eq(user.accessStatus, input.status) : undefined,
        input.search ? or(ilike(user.name, likePattern(input.search)), ilike(user.email, likePattern(input.search))) : undefined,
      ].filter((f) => f !== undefined)
      const where = filters.length > 0 ? and(...filters) : undefined

      const [[total], rows] = await Promise.all([
        db.select({ n: count() }).from(user).where(where),
        db
          .select({
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
            isAdmin: user.isAdmin,
            accessStatus: user.accessStatus,
            accessDecidedAt: user.accessDecidedAt,
            createdAt: user.createdAt,
          })
          .from(user)
          .where(where)
          // Las solicitudes por revisar: la más antigua primero; el resto, lo más reciente primero
          .orderBy(input.status === "pending" ? asc(user.createdAt) : desc(user.createdAt))
          .limit(input.limit)
          .offset(input.offset),
      ])

      const memberships =
        rows.length === 0
          ? []
          : await db
              .select({ userId: teamMember.userId, teamId: team.id, teamName: team.name, role: teamMember.role })
              .from(teamMember)
              .innerJoin(team, eq(teamMember.teamId, team.id))
              .where(inArray(teamMember.userId, rows.map((r) => r.id)))
              .orderBy(asc(team.name))
      return {
        total: total?.n ?? 0,
        users: rows.map((r) => ({
          ...r,
          teams: memberships.filter((m) => m.userId === r.id).map(({ userId: _u, ...m }) => m),
        })),
      }
    }),

  // Aprobar (también reabre una solicitud rechazada). Opcionalmente la ubica ya en una filial con un rol.
  approveUser: adminProcedure
    .input(z.object({ userId: z.string().min(1), teamId: z.string().uuid().optional(), role: TeamRole.default("athlete") }))
    .mutation(async ({ ctx, input }) => {
      await getUserOrThrow(input.userId)
      await db.transaction(async (tx) => {
        if (input.teamId) await setMember(tx, input.userId, input.teamId, input.role)
        await tx
          .update(user)
          .set({ accessStatus: "approved", emailVerified: true, accessDecidedAt: new Date(), accessDecidedBy: ctx.session.user.id, updatedAt: new Date() })
          .where(eq(user.id, input.userId))
      })
    }),

  // Rechazar o suspender: deja rastro (no borra la cuenta) y cierra sus sesiones. Los tokens MCP dejan de servir
  // solos porque `protectedProcedure` revisa el estado en cada llamada.
  rejectUser: adminProcedure.input(z.object({ userId: z.string().min(1) })).mutation(async ({ ctx, input }) => {
    if (input.userId === ctx.session.user.id) throw bad("No puedes rechazar tu propia cuenta")
    const target = await getUserOrThrow(input.userId)
    if (target.isAdmin) throw bad("Quita primero el rol de administrador a esta cuenta")
    await db.transaction(async (tx) => {
      await tx
        .update(user)
        .set({ accessStatus: "rejected", accessDecidedAt: new Date(), accessDecidedBy: ctx.session.user.id, updatedAt: new Date() })
        .where(eq(user.id, input.userId))
      await tx.delete(session).where(eq(session.userId, input.userId))
    })
  }),

  setAdmin: adminProcedure.input(z.object({ userId: z.string().min(1), isAdmin: z.boolean() })).mutation(async ({ ctx, input }) => {
    if (input.userId === ctx.session.user.id) throw bad("No puedes cambiar tu propio rol de administrador")
    const target = await getUserOrThrow(input.userId)
    if (input.isAdmin && target.accessStatus !== "approved") throw bad("Aprueba la cuenta antes de nombrarla administradora")
    await db.update(user).set({ isAdmin: input.isAdmin, updatedAt: new Date() }).where(eq(user.id, input.userId))
  }),

  // Alta o cambio de rol de un usuario en una filial
  setMembership: adminProcedure
    .input(z.object({ userId: z.string().min(1), teamId: z.string().uuid(), role: TeamRole }))
    .mutation(async ({ input }) => {
      const target = await getUserOrThrow(input.userId)
      if (target.accessStatus !== "approved") throw bad("Aprueba la cuenta antes de asignarla a un equipo")
      await db.transaction((tx) => setMember(tx, input.userId, input.teamId, input.role))
    }),

  removeMembership: adminProcedure.input(z.object({ userId: z.string().min(1), teamId: z.string().uuid() })).mutation(async ({ input }) => {
    await db.transaction(async (tx) => {
      // Como en teams.removeMember: al salir del equipo también sale de sus grupos
      const groupIds = (await tx.select({ id: teamGroup.id }).from(teamGroup).where(eq(teamGroup.teamId, input.teamId))).map((g) => g.id)
      if (groupIds.length > 0) {
        await tx.delete(teamGroupMember).where(and(inArray(teamGroupMember.groupId, groupIds), eq(teamGroupMember.athleteId, input.userId)))
      }
      await tx.delete(teamMember).where(and(eq(teamMember.teamId, input.teamId), eq(teamMember.userId, input.userId)))
    })
  }),

  // ─── Equipos (filiales) ─────────────────────────────────────────────────────

  teams: adminProcedure.query(async () => {
    const [teams, counts] = await Promise.all([
      db
        .select({
          id: team.id,
          name: team.name,
          city: team.city,
          address: team.address,
          maxAthletes: team.maxAthletes,
          maxCoaches: team.maxCoaches,
          sportMode: team.sportMode,
          createdAt: team.createdAt,
        })
        .from(team)
        .orderBy(asc(team.name)),
      db
        .select({
          teamId: teamMember.teamId,
          coaches: sql<number>`count(*) filter (where ${teamMember.role} = 'coach')::int`,
          athletes: sql<number>`count(*) filter (where ${teamMember.role} = 'athlete' or ${teamMember.selfAthlete})::int`,
        })
        .from(teamMember)
        .groupBy(teamMember.teamId),
    ])
    return teams.map((t) => {
      const c = counts.find((x) => x.teamId === t.id)
      return { ...t, coaches: c?.coaches ?? 0, athletes: c?.athletes ?? 0 }
    })
  }),

  teamMembers: adminProcedure.input(z.object({ teamId: z.string().uuid() })).query(async ({ input }) =>
    db
      .select({ userId: user.id, name: user.name, email: user.email, role: teamMember.role, selfAthlete: teamMember.selfAthlete })
      .from(teamMember)
      .innerJoin(user, eq(teamMember.userId, user.id))
      .where(eq(teamMember.teamId, input.teamId))
      .orderBy(asc(teamMember.role), asc(user.name)),
  ),

  createTeam: adminProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(80),
        city: optionalText(80),
        address: optionalText(200),
        maxAthletes: z.number().int().min(1).max(10_000),
        maxCoaches: z.number().int().min(1).max(1_000),
      }),
    )
    .mutation(async ({ input }) => {
      const [created] = await db
        .insert(team)
        .values({ name: input.name, city: input.city ?? null, address: input.address ?? null, maxAthletes: input.maxAthletes, maxCoaches: input.maxCoaches })
        .returning({ id: team.id })
      return created!
    }),

  updateTeam: adminProcedure
    .input(
      z.object({
        teamId: z.string().uuid(),
        name: z.string().trim().min(1).max(80).optional(),
        city: optionalText(80),
        address: optionalText(200),
        maxAthletes: z.number().int().min(1).max(10_000).optional(),
        maxCoaches: z.number().int().min(1).max(1_000).optional(),
      }),
    )
    .mutation(async ({ input }) => {
      const { teamId, ...fields } = input
      const patch = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
      if (Object.keys(patch).length === 0) return
      const updated = await db.update(team).set(patch).where(eq(team.id, teamId)).returning({ id: team.id })
      if (updated.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Equipo no encontrado" })
    }),
})
