"use client"

// Cada sección del panel de administración (Solicitudes, Usuarios, Equipos) es su propia vista con su lista,
// dentro del menú normal de la app. Se llega a ellas desde el menú que se abre al pasar sobre "Administración".

import { useIsAdmin, usePendingCount } from "@/lib/admin"
import { useSession } from "@/lib/auth"
import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { EquiposTab } from "./equipos-tab"
import { SolicitudesTab } from "./solicitudes-tab"
import { UsuariosTab } from "./usuarios-tab"
import "../teams/[teamId]/coach/coach-ui.css"
import "../teams/[teamId]/coach/inicio/inicio.css"
import "./admin.css"

export type AdminSectionKey = "solicitudes" | "usuarios" | "equipos"

const SECTIONS: Record<AdminSectionKey, { title: string; sub: string }> = {
  solicitudes: { title: "Solicitudes", sub: "Cuentas nuevas por aprobar" },
  usuarios: { title: "Usuarios", sub: "Personas con acceso" },
  equipos: { title: "Equipos", sub: "Filiales y ubicaciones" },
}

export function AdminSection({ section }: { section: AdminSectionKey }) {
  const router = useRouter()
  const { isPending } = useSession()
  const isAdmin = useIsAdmin()
  const pending = usePendingCount()

  // Quien no es administrador no tiene nada que hacer aquí (la API tampoco le responde)
  useEffect(() => {
    if (!isPending && !isAdmin) router.replace("/dashboard")
  }, [isPending, isAdmin, router])

  if (!isAdmin) return null
  const { title, sub } = SECTIONS[section]
  return (
    <div className="cu-page ad-page">
      <div>
        <p className="cu-eyebrow">Administración</p>
        <h1 className="cu-title">
          {title}
          {section === "solicitudes" && pending > 0 && <span className="ad-badge ad-title-badge" aria-label={`${pending} por revisar`}>{pending > 99 ? "99+" : pending}</span>}
        </h1>
        <p className="ad-sub">{sub}</p>
      </div>
      {section === "solicitudes" && <SolicitudesTab />}
      {section === "usuarios" && <UsuariosTab />}
      {section === "equipos" && <EquiposTab />}
    </div>
  )
}
