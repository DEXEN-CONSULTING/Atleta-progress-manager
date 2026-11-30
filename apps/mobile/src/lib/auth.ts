import { expoClient } from "@better-auth/expo/client"
import { createAuthClient } from "better-auth/react"
import Constants from "expo-constants"
import * as Crypto from "expo-crypto"
import * as Linking from "expo-linking"
import * as SecureStore from "expo-secure-store"
import * as WebBrowser from "expo-web-browser"
import { API_URL } from "./config"

// "atleta" en producción, "atleta-testing" en la app de testing (app.config.ts)
const scheme = (Constants.expoConfig?.scheme as string | undefined) ?? "atleta"

// La sesión (cookie de better-auth) se guarda cifrada en el Keystore de Android.
export const authClient = createAuthClient({
  baseURL: API_URL,
  plugins: [
    expoClient({
      scheme,
      storagePrefix: "atleta",
      storage: SecureStore,
    }),
  ],
})

export const { signIn, signOut, useSession } = authClient

export type BrowserSignInResult = "ok" | "cancelled" | "error"

/**
 * Entra con Google o con la sesión que ya tiene el navegador (ver apps/api/src/services/mobile-handoff.ts).
 * Abre la web en una pestaña del navegador (comparte cookies con Chrome); la web devuelve un código de un
 * solo uso a atleta://auth y aquí se cambia, con el verifier PKCE, por una sesión propia de la app.
 */
export async function signInWithBrowser(mode: "google" | "browser"): Promise<BrowserSignInResult> {
  const verifier = base64url(Crypto.getRandomBytes(32))
  const challenge = (
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 })
  ).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  const returnUrl = Linking.createURL("auth", { scheme })

  const query = new URLSearchParams({ mode, challenge, return: returnUrl })
  const result = await WebBrowser.openAuthSessionAsync(`${API_URL}/api/auth/mobile-handoff/start?${query}`, returnUrl)
  if (result.type !== "success") return "cancelled"

  const code = new URL(result.url).searchParams.get("code")
  if (!code) return "error"
  // El plugin de Expo guarda la cookie de la respuesta y actualiza useSession
  const { error } = await authClient.$fetch("/mobile-handoff/exchange", { method: "POST", body: { code, verifier } })
  return error ? "error" : "ok"
}

function base64url(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
  let out = ""
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += alphabet[(n >> 18) & 63]! + alphabet[(n >> 12) & 63]!
    if (i + 1 < bytes.length) out += alphabet[(n >> 6) & 63]!
    if (i + 2 < bytes.length) out += alphabet[n & 63]!
  }
  return out
}
