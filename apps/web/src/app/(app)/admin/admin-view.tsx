"use client"

import { useIsAdmin } from "@/lib/admin"
import { useSession } from "@/lib/auth"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect } from "react"
import { adminTabFromSearch } from "../admin-chrome"
import { EquiposTab } from "./equipos-tab"
import { SolicitudesTab } from "./solicitudes-tab"
import { UsuariosTab } from "./usuarios-tab"
import "../teams/[teamId]/coach/inicio/inicio.css"

const TITLES = {
  solicitudes: ["Cuentas nuevas", "Solicitudes"],
  usuarios: ["Personas con acceso", "Usuarios"],
  equipos: ["Filiales", "Equipos"],
} as const

export function AdminView() {
  const router = useRouter()
  const tab = adminTabFromSearch(useSearchParams().get("tab"))
  const { isPending } = useSession()
  const isAdmin = useIsAdmin()

  useEffect(() => {
    if (!isPending && !isAdmin) router.replace("/dashboard")
  }, [isPending, isAdmin, router])

  if (!isAdmin) return null
  const [eyebrow, title] = TITLES[tab]
  return (
    <div className="cu-page ad-page">
      <div>
        <p className="cu-eyebrow">{eyebrow}</p>
        <h1 className="cu-title">{title}</h1>
      </div>
      {tab === "solicitudes" && <SolicitudesTab />}
      {tab === "usuarios" && <UsuariosTab />}
      {tab === "equipos" && <EquiposTab />}
    </div>
  )
}
