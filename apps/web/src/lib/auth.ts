import { oauthProviderClient } from "@better-auth/oauth-provider/client"
import { inferAdditionalFields } from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/react"

export const authClient = createAuthClient({
  // No baseURL: uses same origin, /api/auth/* is proxied to the API via Next.js rewrites
  // oauthProviderClient: en el login, el registro y el consentimiento de un flujo OAuth
  // (conector MCP) agrega a las peticiones la query firmada de la página (`oauth_query`) y el
  // servidor responde con la siguiente URL del flujo, a la que el cliente navega solo.
  // inferAdditionalFields: la sesión trae el rol global (`isAdmin`) y el estado de acceso (`accessStatus`:
  // approved | pending | rejected), que fija la API; ver apps/api/src/auth.ts
  plugins: [
    oauthProviderClient(),
    inferAdditionalFields({ user: { isAdmin: { type: "boolean", required: false, input: false }, accessStatus: { type: "string", required: false, input: false } } }),
  ],
})

export const { signIn, signOut, signUp, useSession } = authClient
