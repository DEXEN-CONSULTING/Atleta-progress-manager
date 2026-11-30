import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto"
import { db } from "@atleta/db/client"
import { verification } from "@atleta/db/schema"
import type { BetterAuthPlugin } from "better-auth"
import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api"
import { setSessionCookie } from "better-auth/cookies"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { webUrl } from "../mcp/config"

// Inicio de sesión de la app móvil con la sesión del navegador (o con Google, que entra por la web).
// Es un traspaso tipo OAuth con PKCE, ver docs/mobile.md ("Autenticación"):
//
// 1. La app abre en el navegador (Custom Tab, que comparte cookies con Chrome)
//    GET /api/auth/mobile-handoff/start?mode&challenge&return → redirige a <web>/app-login.
// 2. La web, con la sesión del navegador (o tras iniciarla con Google o correo), llama a
//    POST /mobile-handoff/create con el challenge y `return`, y recibe `return` con un código de un
//    solo uso (2 min).
// 3. La web navega ahí (atleta://auth?code=…), la app lo recibe y llama a
//    POST /mobile-handoff/exchange con el código y su verifier: se crea una sesión NUEVA para la app.
//
// El código solo sirve con el verifier, que nunca sale de la app: si otra app intercepta el enlace
// atleta:// no puede usarlo. Google no se hace desde la app porque el estado OAuth vive en una cookie
// del dominio web (BETTER_AUTH_URL), ver docs/deploy.md.

const PREFIX = "mobile-handoff:"
const CODE_TTL_MS = 2 * 60_000

// Esquemas a los que se puede devolver el código: producción y testing. Expo Go (exp://) solo fuera
// de producción: un exp:// puede apuntar a un servidor ajeno, que recibiría el código.
const RETURN_PROTOCOLS = ["atleta:", "atleta-testing:", ...(process.env.NODE_ENV === "production" ? [] : ["exp:"])]

export function isMobileReturnUrl(value: string): boolean {
  try {
    return RETURN_PROTOCOLS.includes(new URL(value).protocol)
  } catch {
    return false
  }
}

const returnSchema = z.string().max(500).refine(isMobileReturnUrl, "URL de regreso no permitida")

const sha256 = (value: string) => createHash("sha256").update(value).digest("base64url")

function sameString(a: string, b: string) {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

// S256 en base64url (sin relleno): siempre 43 caracteres
const challengeSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/)

export const mobileHandoff = (): BetterAuthPlugin => ({
  id: "mobile-handoff",
  endpoints: {
    startMobileHandoff: createAuthEndpoint(
      "/mobile-handoff/start",
      {
        method: "GET",
        query: z.object({
          mode: z.enum(["google", "browser"]),
          challenge: challengeSchema,
          return: returnSchema,
        }),
      },
      async (ctx) => {
        const target = new URL(`${webUrl()}/app-login`)
        target.searchParams.set("mode", ctx.query.mode)
        target.searchParams.set("challenge", ctx.query.challenge)
        target.searchParams.set("return", ctx.query.return)
        throw ctx.redirect(target.toString())
      },
    ),

    createMobileHandoff: createAuthEndpoint(
      "/mobile-handoff/create",
      { method: "POST", body: z.object({ challenge: challengeSchema, return: returnSchema }), use: [sessionMiddleware] },
      async (ctx) => {
        const code = randomBytes(32).toString("base64url")
        const now = new Date()
        await db.insert(verification).values({
          id: randomUUID(),
          identifier: PREFIX + sha256(code),
          value: JSON.stringify({ userId: ctx.context.session.user.id, challenge: ctx.body.challenge }),
          expiresAt: new Date(now.getTime() + CODE_TTL_MS),
          createdAt: now,
          updatedAt: now,
        })
        // La web navega a esta URL: así solo la API decide a qué esquemas puede ir el código
        const redirect = new URL(ctx.body.return)
        redirect.searchParams.set("code", code)
        return ctx.json({ redirect: redirect.toString() })
      },
    ),

    exchangeMobileHandoff: createAuthEndpoint(
      "/mobile-handoff/exchange",
      {
        method: "POST",
        body: z.object({ code: z.string().min(1).max(100), verifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/) }),
      },
      async (ctx) => {
        const invalid = () => new APIError("UNAUTHORIZED", { message: "El código venció o ya se usó. Intenta de nuevo." })
        // Borrar y leer en una sola sentencia: el código se puede usar una sola vez, aun en paralelo
        const [row] = await db
          .delete(verification)
          .where(eq(verification.identifier, PREFIX + sha256(ctx.body.code)))
          .returning()
        if (!row || row.expiresAt.getTime() < Date.now()) throw invalid()

        const { userId, challenge } = JSON.parse(row.value) as { userId: string; challenge: string }
        if (!sameString(sha256(ctx.body.verifier), challenge)) throw invalid()

        const user = await ctx.context.internalAdapter.findUserById(userId)
        if (!user) throw invalid()
        const session = await ctx.context.internalAdapter.createSession(user.id)
        await setSessionCookie(ctx, { session, user })
        return ctx.json({ user: { id: user.id, name: user.name, email: user.email } })
      },
    ),
  },
  rateLimit: [{ pathMatcher: (path) => path.startsWith("/mobile-handoff/"), window: 60, max: 10 }],
})
