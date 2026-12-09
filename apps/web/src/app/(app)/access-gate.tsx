"use client"

// Pantalla de las cuentas que aún no tienen acceso (ADMIN_ACCESS): en revisión o rechazadas. Tienen sesión, pero la
// API no les responde nada hasta que un administrador las apruebe. Se vuelve a leer la sesión cada 15 s, así al
// aprobarlas la app se abre sola.

import { signOut, useSession } from "@/lib/auth"
import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { AuthShell } from "../(auth)/_components/auth-ui"

export function AccessGate({ status }: { status: "pending" | "rejected" }) {
  const router = useRouter()
  const { data: session, refetch } = useSession()

  useEffect(() => {
    if (status !== "pending") return
    const id = window.setInterval(() => { if (!document.hidden) void refetch() }, 15_000)
    return () => window.clearInterval(id)
  }, [status, refetch])

  async function handleSignOut() {
    await signOut()
    router.push("/login")
  }

  const pending = status === "pending"
  return (
    <AuthShell tagline="Acceso por aprobación" title={pending ? "Tu cuenta está en revisión" : "Tu solicitud no fue aprobada"}>
      <p className="text-center text-sm text-muted-foreground" role="status">
        {pending
          ? "Un administrador revisará tu solicitud y te dará acceso. Esta pantalla se actualiza sola cuando esté lista."
          : "Un administrador no aprobó el acceso de esta cuenta. Si crees que es un error, contáctalo directamente."}
      </p>
      {session?.user.email && <p className="text-center text-xs text-muted-foreground">{session.user.email}</p>}
      <button
        type="button"
        onClick={handleSignOut}
        className="w-full bg-foreground text-background rounded-lg px-4 min-h-[50px] text-[15px] font-semibold hover:brightness-90 transition-all"
      >
        Cerrar sesión
      </button>
    </AuthShell>
  )
}
