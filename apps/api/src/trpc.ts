import { TRPCError, initTRPC } from "@trpc/server"
import type { CreateFastifyContextOptions } from "@trpc/server/adapters/fastify"
import { fromNodeHeaders } from "better-auth/node"
import { auth } from "./auth"
import { ACCESS_BLOCKED_MESSAGE, isAccessBlocked } from "./lib/admin-access"
import { assertEnduranceSports } from "./lib/sports"
import { ErrorDetails } from "./mcp/errors"
import type { SessionStartRefusal } from "./services/session-rules"

export async function createContext({ req }: CreateFastifyContextOptions) {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  })
  return { session, log: req.log }
}

export type Context = Awaited<ReturnType<typeof createContext>>

const t = initTRPC.context<Context>().create({
  // En producción no enviamos al cliente el mensaje ni el stack de errores internos
  // (p. ej. errores de Postgres); los demás códigos conservan su mensaje de negocio.
  // Solo se ocultan los errores que tRPC envolvió porque se lanzó algo que no era
  // TRPCError (en ese caso expone el original en `error.cause`); un TRPCError lanzado
  // a mano con INTERNAL_SERVER_ERROR y mensaje para el usuario se conserva.
  errorFormatter({ shape, error }) {
    const wrappedUnknownError = error.cause !== undefined
    if (
      error.code === "INTERNAL_SERVER_ERROR" &&
      wrappedUnknownError &&
      process.env.NODE_ENV === "production"
    ) {
      const { stack: _stack, ...data } = shape.data
      return {
        ...shape,
        message: "Ocurrió un error interno. Intenta de nuevo más tarde.",
        data,
      }
    }
    // Motivo estable de un rechazo de negocio (p. ej. FUTURE_SESSION al iniciar): los clientes
    // ramifican por `error.data.reason`, no por el mensaje.
    if (error.code === "BAD_REQUEST" && error.cause instanceof ErrorDetails && typeof error.cause.details.reason === "string") {
      return { ...shape, data: { ...shape.data, reason: error.cause.details.reason as SessionStartRefusal } }
    }
    return shape
  },
})

export const router = t.router
export const publicProcedure = t.procedure
// Llamar procedimientos desde el servidor (herramientas MCP) con las mismas reglas de rol y de deportes
export const createCallerFactory = t.createCallerFactory

// Requires a valid session. Una cuenta pendiente o rechazada (ADMIN_ACCESS) tiene sesión pero no entra a nada:
// la web lee `user.accessStatus` de la sesión y muestra la pantalla de revisión.
export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED" })
  const status = ctx.session.user.accessStatus
  if (isAccessBlocked(status)) {
    throw new TRPCError({ code: "FORBIDDEN", message: ACCESS_BLOCKED_MESSAGE[status as "pending" | "rejected"] ?? ACCESS_BLOCKED_MESSAGE.pending })
  }
  return next({ ctx: { session: ctx.session } })
})

// Solo administradores globales (panel /admin). Es un rol distinto del de coach/atleta de cada equipo.
export const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (!ctx.session.user.isAdmin) throw new TRPCError({ code: "FORBIDDEN", message: "Solo para administradores" })
  return next()
})

// Requires a valid session and at least one endurance sport (swim, bike, run) enabled in ENABLED_SPORTS
export const enduranceProcedure = protectedProcedure.use(({ next }) => {
  assertEnduranceSports()
  return next()
})
