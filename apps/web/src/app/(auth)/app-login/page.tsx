"use client"

import { authClient, signIn, signOut, useSession } from "@/lib/auth"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useCallback, useEffect, useRef, useState } from "react"
import { AuthShell, GoogleIcon } from "../_components/auth-ui"

// Inicio de sesión de la app móvil (ver apps/api/src/services/mobile-handoff.ts): la app abre esta
// página en una pestaña del navegador con `mode` (google | browser), `challenge` (PKCE) y `return`
// (atleta://auth). Con sesión en el navegador se pide un código de un solo uso y se vuelve a la app.
//   - google: va directo a Google y al volver entrega el código sin preguntar.
//   - browser: con sesión, pide confirmar la cuenta; sin sesión, pasa por /login y vuelve.
// `auto=1` marca la vuelta de un login hecho aquí mismo: no hace falta confirmar otra vez.

type Step = { kind: "idle" } | { kind: "sending" } | { kind: "done"; redirect: string } | { kind: "error"; message: string }

function AppLogin() {
  const router = useRouter()
  const params = useSearchParams()
  const { data: session, isPending } = useSession()
  const [step, setStep] = useState<Step>({ kind: "idle" })
  const started = useRef(false)

  const mode = params.get("mode") === "google" ? "google" : "browser"
  const challenge = params.get("challenge") ?? ""
  const returnUrl = params.get("return") ?? ""
  const auto = params.get("auto") === "1"
  const valid = challenge.length > 0 && returnUrl.length > 0

  // Esta misma página, marcada para entregar el código al volver del login
  const selfUrl = useCallback(() => {
    const q = new URLSearchParams({ mode, challenge, return: returnUrl, auto: "1" })
    return `/app-login?${q}`
  }, [mode, challenge, returnUrl])

  const handOff = useCallback(async () => {
    setStep({ kind: "sending" })
    const { data, error } = await authClient.$fetch<{ redirect: string }>("/mobile-handoff/create", {
      method: "POST",
      body: { challenge, return: returnUrl },
    })
    if (error || !data) {
      setStep({ kind: "error", message: "No pudimos conectar la app. Vuelve a intentarlo desde la app." })
      return
    }
    setStep({ kind: "done", redirect: data.redirect })
    window.location.href = data.redirect
  }, [challenge, returnUrl])

  useEffect(() => {
    if (!valid || isPending || started.current) return
    // Google siempre pasa por Google (aunque el navegador tenga otra sesión): es lo que eligió el usuario
    if (!session || (mode === "google" && !auto)) {
      started.current = true
      if (mode === "google") void signIn.social({ provider: "google", callbackURL: selfUrl() })
      else router.replace(`/login?redirect=${encodeURIComponent(selfUrl())}`)
      return
    }
    if (auto) {
      started.current = true
      void handOff()
    }
  }, [valid, isPending, session, mode, auto, selfUrl, handOff, router])

  // Cierra la sesión del navegador: el efecto manda al login y vuelve aquí con la cuenta nueva
  async function useOtherAccount() {
    started.current = false
    await signOut()
  }

  if (!valid) {
    return (
      <AuthShell tagline="Entrar en la app" title="Enlace incompleto">
        <p className="text-center text-sm text-muted-foreground">Abre esta página desde el botón de la app de Atleta.</p>
      </AuthShell>
    )
  }

  if (step.kind === "done") {
    return (
      <AuthShell tagline="Entrar en la app" title="Listo">
        <p className="text-center text-sm text-muted-foreground">Si la app no se abrió sola, toca el botón.</p>
        <a
          href={step.redirect}
          className="w-full flex items-center justify-center bg-primary text-primary-foreground rounded-lg px-4 min-h-[54px] text-base font-semibold hover:brightness-110 transition-all"
        >
          Volver a la app
        </a>
      </AuthShell>
    )
  }

  if (step.kind === "error") {
    return (
      <AuthShell tagline="Entrar en la app" title="Algo salió mal">
        <p className="text-center text-sm text-destructive">{step.message}</p>
      </AuthShell>
    )
  }

  // Confirmar la cuenta del navegador (modo browser sin login reciente)
  if (session && !auto && mode === "browser") {
    return (
      <AuthShell tagline="Entrar en la app" title="¿Entrar con esta cuenta?">
        <div className="rounded-lg border border-border bg-muted/40 p-4 text-center">
          <p className="font-semibold text-foreground">{session.user.name}</p>
          <p className="text-sm text-muted-foreground">{session.user.email}</p>
        </div>
        <button
          type="button"
          onClick={handOff}
          disabled={step.kind === "sending"}
          className="w-full bg-primary text-primary-foreground rounded-lg px-4 min-h-[54px] text-base font-semibold disabled:opacity-50 hover:brightness-110 transition-all"
        >
          {step.kind === "sending" ? "Conectando..." : "Continuar en la app"}
        </button>
        <button
          type="button"
          onClick={useOtherAccount}
          className="w-full text-sm text-muted-foreground hover:text-primary transition-colors py-2"
        >
          Usar otra cuenta
        </button>
      </AuthShell>
    )
  }

  return (
    <AuthShell tagline="Entrar en la app" title={mode === "google" ? "Conectando con Google" : "Conectando"}>
      <div className="flex items-center justify-center gap-2.5 text-muted-foreground">
        {mode === "google" && <GoogleIcon />}
        <span>Un momento...</span>
      </div>
    </AuthShell>
  )
}

export default function AppLoginPage() {
  return (
    <Suspense>
      <AppLogin />
    </Suspense>
  )
}
