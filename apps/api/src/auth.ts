import { db } from "@atleta/db/client"
import * as schema from "@atleta/db/schema"
import { oauthProvider } from "@better-auth/oauth-provider"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { eq } from "drizzle-orm"
import { Resend } from "resend"
import { createRateLimiter } from "./lib/rate-limit"
import { OAUTH_ACCESS_TOKEN_PREFIX, OAUTH_CLIENT_SECRET_PREFIX, OAUTH_REFRESH_TOKEN_PREFIX } from "./mcp/auth"
import { OAUTH_SCOPES, mcpResourceUrl, webUrl } from "./mcp/config"
import { mobileHandoff } from "./services/mobile-handoff"
import { mobileOrigin } from "./services/mobile-origin"
import { adminAccessEnabled, initialAccess, isBootstrapAdmin } from "./lib/admin-access"
import { notifyNewSignup, notifyPasswordReset, telegramEnabled } from "./services/telegram"

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null
const FROM = process.env.FROM_EMAIL ?? "onboarding@resend.dev"

// Enmascara el email para logs: "arturo@dominio.com" → "a***@dominio.com"
function maskEmail(email: string) {
  const at = email.indexOf("@")
  if (at <= 0) return "***"
  return `${email[0]}***${email.slice(at)}`
}

// Sin RESEND_API_KEY (desarrollo local) el correo no se envía: el enlace se imprime en consola.
// En producción nunca se loguea el enlace (contiene el token) ni el email completo.
async function sendEmail(to: string, subject: string, html: string, link: string) {
  if (!resend) {
    if (process.env.NODE_ENV === "production") {
      console.warn(`[ALERTA] RESEND_API_KEY no configurada en producción — "${subject}" no se envió a ${maskEmail(to)}`)
    } else {
      console.warn(`[email deshabilitado] ${subject} → ${to}: ${link}`)
    }
    return
  }
  await resend.emails.send({ from: FROM, to, subject, html })
}

// Solo para el entorno de testing: las cuentas nuevas nacen verificadas y con sesión iniciada, sin correo.
const AUTO_VERIFY_EMAIL = process.env.AUTO_VERIFY_EMAIL === "true"

// Con ADMIN_ACCESS la aprobación del administrador (/admin) sustituye a la verificación por correo: las cuentas
// nacen verificadas pero `pending`, y la web les muestra la pantalla de revisión hasta que se aprueben.
const ADMIN_ACCESS = adminAccessEnabled()
const SKIP_EMAIL_VERIFICATION = AUTO_VERIFY_EMAIL || ADMIN_ACCESS

// Ascenso de los correos de ADMIN_EMAILS que ya tenían cuenta (los nuevos nacen administradores en el hook de creación)
async function promoteBootstrapAdmin(userId: string) {
  const [row] = await db
    .select({ email: schema.user.email, isAdmin: schema.user.isAdmin, accessStatus: schema.user.accessStatus })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1)
  if (!row || !isBootstrapAdmin(row.email) || (row.isAdmin && row.accessStatus === "approved")) return
  await db.update(schema.user).set({ isAdmin: true, accessStatus: "approved", updatedAt: new Date() }).where(eq(schema.user.id, userId))
}

// Con Telegram, el registro avisa al administrador en vez de mandar un correo. Better Auth vuelve
// a llamar al hook en cada intento de login de una cuenta pendiente: un aviso por cuenta cada 10 min.
const signupNotice = createRateLimiter({ max: 1, windowMs: 10 * 60_000 })

// El enlace de Better Auth lleva un callbackURL relativo; se vuelve absoluto hacia el web
function withAbsoluteCallback(url: string, fallback: string) {
  const u = new URL(url)
  const callback = u.searchParams.get("callbackURL") ?? fallback
  const absolute = callback.startsWith("http") ? callback : `${process.env.WEB_URL ?? "http://localhost:3000"}${callback}`
  u.searchParams.set("callbackURL", absolute)
  return u.toString()
}

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      // Servidor de autorización OAuth del conector MCP (@better-auth/oauth-provider)
      oauthClient: schema.oauthClient,
      oauthAccessToken: schema.oauthAccessToken,
      oauthRefreshToken: schema.oauthRefreshToken,
      oauthConsent: schema.oauthConsent,
    },
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: !SKIP_EMAIL_VERIFICATION,
    sendResetPassword: async ({ user, url }) => {
      if (telegramEnabled) {
        await notifyPasswordReset(user, withAbsoluteCallback(url, "/reset-password"))
        return
      }
      await sendEmail(
        user.email,
        "Restablece tu contraseña",
        `<p>Haz clic <a href="${url}">aquí</a> para restablecer tu contraseña.</p><p>El enlace expira en 1 hora.</p>`,
        url,
      )
    },
  },
  emailVerification: {
    sendOnSignUp: !SKIP_EMAIL_VERIFICATION,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      if (telegramEnabled) {
        if (signupNotice.hit(user.id).ok) await notifyNewSignup(user)
        return
      }

      // Ensure the post-verification redirect goes to the web app, not the API
      const verifyUrl = withAbsoluteCallback(url, "/dashboard")
      await sendEmail(
        user.email,
        "Verifica tu cuenta",
        `<p>Haz clic <a href="${verifyUrl}">aquí</a> para verificar tu cuenta de Atleta CMW.</p>`,
        verifyUrl,
      )
    },
  },
  user: {
    // Rol global y estado de acceso: solo los fija el servidor (nunca el cliente) y viajan en la sesión
    additionalFields: {
      isAdmin: { type: "boolean", required: false, defaultValue: false, input: false },
      accessStatus: { type: "string", required: false, defaultValue: "approved", input: false },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({
          data: { ...user, ...initialAccess(user.email), ...(SKIP_EMAIL_VERIFICATION && { emailVerified: true }) },
        }),
      },
    },
    session: {
      create: {
        before: async (session) => {
          await promoteBootstrapAdmin(session.userId)
        },
      },
    },
  },
  socialProviders: process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        },
      }
    : {},
  plugins: [
    mobileOrigin(),
    // Login de la app móvil con la sesión del navegador o con Google (ver services/mobile-handoff.ts)
    mobileHandoff(),
    // Servidor de autorización OAuth 2.1 para el conector MCP (Claude, ChatGPT…). Issuer:
    // `${BETTER_AUTH_URL}/api/auth` (origen web). Consentimiento obligatorio, solo PKCE S256,
    // registro dinámico público (los conectores no tienen client secret) y tokens opacos
    // hasheados, para que revocar sea inmediato. Ver docs/mcp.md ("Autenticación").
    oauthProvider({
      loginPage: `${webUrl()}/login`,
      consentPage: `${webUrl()}/oauth/consent`,
      scopes: [...OAUTH_SCOPES],
      clientRegistrationDefaultScopes: [...OAUTH_SCOPES],
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      // El login muestra qué app pide acceso antes de iniciar sesión (con la query firmada)
      allowPublicClientPrelogin: true,
      grantTypes: ["authorization_code", "refresh_token"],
      validAudiences: [mcpResourceUrl(), `${mcpResourceUrl()}/`],
      disableJwtPlugin: true,
      accessTokenExpiresIn: 3600,
      refreshTokenExpiresIn: 30 * 86400,
      prefix: {
        opaqueAccessToken: OAUTH_ACCESS_TOKEN_PREFIX,
        refreshToken: OAUTH_REFRESH_TOKEN_PREFIX,
        clientSecret: OAUTH_CLIENT_SECRET_PREFIX,
      },
      // Los usuarios no administran clientes OAuth (create/update/delete/rotate/list): solo
      // existe el registro dinámico. Además el proxy de app.ts responde 404 a esas rutas.
      clientPrivileges: ({ action }) => action === "read",
      // Límites propios del plugin (better-auth solo los aplica en producción)
      rateLimit: {
        register: { window: 3600, max: 20 },
        token: { window: 60, max: 30 },
      },
    }),
  ],
  // La consulta de sesión es de solo lectura y el web la hace en cada navegación: sin límite propio
  // (el general de 100 por 10 s por IP daba 429 a un coach navegando rápido). Login, registro y
  // contraseñas conservan sus límites estrictos por defecto.
  rateLimit: { customRules: { "/get-session": false } },
  trustedOrigins: [
    process.env.WEB_URL ?? "http://localhost:3000",
    "atleta://",
    // App de testing (com.atleta.app.testing), con su propio esquema para no chocar con la de producción
    "atleta-testing://",
    // Expo Go / dev client en desarrollo
    ...(process.env.NODE_ENV === "production" ? [] : ["exp://"]),
  ],
  secret: process.env.BETTER_AUTH_SECRET!,
})

export type Session = typeof auth.$Infer.Session
export type User = typeof auth.$Infer.Session.user
