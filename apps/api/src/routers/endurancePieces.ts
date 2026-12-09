import { db } from "@atleta/db/client"
import { endurancePiece } from "@atleta/db/schema"
import type { EnduranceNode } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { and, asc, count, desc, eq, sql } from "drizzle-orm"
import { z } from "zod"
import { enduranceNodeSchema } from "../services/endurance-content-schema"
import { MAX_PIECES_PER_DISCIPLINE, PIECE_DISCIPLINES, PIECE_GROUPS, pieceNameSchema, pieceNodesError } from "../services/endurance-pieces"
import { enduranceProcedure, router } from "../trpc"
import { assertCoach } from "./teams"

// Piezas del equipo para el catálogo del editor de resistencia (requiere deportes de resistencia). Las ven y usan todos los coaches
// del equipo; cualquiera puede guardar una y eliminar las que quiera.
const teamScope = z.object({ teamId: z.string().uuid() })
const pieceScope = teamScope.extend({ pieceId: z.string().uuid() })
const disciplineSchema = z.enum(PIECE_DISCIPLINES)

export const endurancePiecesRouter = router({
  list: enduranceProcedure
    .input(teamScope.extend({ discipline: disciplineSchema }))
    .query(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      return db
        .select({ id: endurancePiece.id, name: endurancePiece.name, group: endurancePiece.group, nodes: endurancePiece.nodes, uses: endurancePiece.uses, createdAt: endurancePiece.createdAt })
        .from(endurancePiece)
        .where(and(eq(endurancePiece.teamId, input.teamId), eq(endurancePiece.discipline, input.discipline)))
        .orderBy(desc(endurancePiece.uses), asc(endurancePiece.name))
    }),

  create: enduranceProcedure
    .input(
      teamScope.extend({
        discipline: disciplineSchema,
        name: pieceNameSchema,
        group: z.enum(PIECE_GROUPS),
        nodes: z.array(enduranceNodeSchema).min(1).max(100),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const error = pieceNodesError(input.discipline, input.nodes as EnduranceNode[])
      if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error })
      const [{ n } = { n: 0 }] = await db
        .select({ n: count() })
        .from(endurancePiece)
        .where(and(eq(endurancePiece.teamId, input.teamId), eq(endurancePiece.discipline, input.discipline)))
      if (n >= MAX_PIECES_PER_DISCIPLINE) throw new TRPCError({ code: "BAD_REQUEST", message: `Máximo ${MAX_PIECES_PER_DISCIPLINE} piezas por disciplina: elimina alguna` })
      const [row] = await db
        .insert(endurancePiece)
        .values({ teamId: input.teamId, createdBy: ctx.session.user.id, discipline: input.discipline, name: input.name, group: input.group, nodes: input.nodes as EnduranceNode[] })
        .returning({ id: endurancePiece.id })
      return row!
    }),

  rename: enduranceProcedure
    .input(pieceScope.extend({ name: pieceNameSchema }))
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const res = await db
        .update(endurancePiece)
        .set({ name: input.name, updatedAt: new Date() })
        .where(and(eq(endurancePiece.id, input.pieceId), eq(endurancePiece.teamId, input.teamId)))
        .returning({ id: endurancePiece.id })
      if (res.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "La pieza no existe" })
      return { ok: true as const }
    }),

  remove: enduranceProcedure
    .input(pieceScope)
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      const res = await db
        .delete(endurancePiece)
        .where(and(eq(endurancePiece.id, input.pieceId), eq(endurancePiece.teamId, input.teamId)))
        .returning({ id: endurancePiece.id })
      if (res.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "La pieza no existe" })
      return { ok: true as const }
    }),

  /** Cuenta un uso cuando el coach agrega la pieza a un entrenamiento (alimenta las sugerencias). */
  trackUse: enduranceProcedure
    .input(pieceScope)
    .mutation(async ({ ctx, input }) => {
      await assertCoach(ctx.session.user.id, input.teamId)
      await db
        .update(endurancePiece)
        .set({ uses: sql`${endurancePiece.uses} + 1` })
        .where(and(eq(endurancePiece.id, input.pieceId), eq(endurancePiece.teamId, input.teamId)))
      return { ok: true as const }
    }),
})
