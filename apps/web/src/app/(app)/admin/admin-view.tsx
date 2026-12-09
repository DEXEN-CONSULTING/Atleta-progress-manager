"use client"

// Panel de administración: UNA sola vista seccionada (Solicitudes, Usuarios, Equipos), dentro del menú normal de la
// app. Sin pestañas ni navegación propia: las secciones se apilan y la barra de arriba salta a cada una.

import { ToastHost } from "@/components/coach-ui/toast"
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

export function AdminView() {
  const router = useRouter()
  const { isPending } = useSession()
  const isAdmin = useIsAdmin()
  const pending = usePendingCount()

  // Quien no es administrador no tiene nada que hacer aquí (la API tampoco le responde)
  useEffect(() => {
    if (!isPending && !isAdmin) router.replace("/dashboard")
  }, [isPending, isAdmin, router])

  if (!isAdmin) return null
  return (
    <div className="coach-ui ad-root">
      <div className="cu-page ad-page">
        <div>
          <p className="cu-eyebrow">Panel global</p>
          <h1 className="cu-title">Administración</h1>
        </div>

        <nav className="ad-jump" aria-label="Secciones">
          <a href="#solicitudes">Solicitudes{pending > 0 && <span className="ad-badge" aria-label={`${pending} por revisar`}>{pending > 99 ? "99+" : pending}</span>}</a>
          <a href="#usuarios">Usuarios</a>
          <a href="#equipos">Equipos</a>
        </nav>

        <section id="solicitudes" className="ad-section" aria-labelledby="ad-h-solicitudes">
          <h2 id="ad-h-solicitudes" className="ad-h2">Solicitudes <small>Cuentas nuevas por aprobar</small></h2>
          <SolicitudesTab />
        </section>
        <section id="usuarios" className="ad-section" aria-labelledby="ad-h-usuarios">
          <h2 id="ad-h-usuarios" className="ad-h2">Usuarios <small>Personas con acceso</small></h2>
          <UsuariosTab />
        </section>
        <section id="equipos" className="ad-section" aria-labelledby="ad-h-equipos">
          <h2 id="ad-h-equipos" className="ad-h2">Equipos <small>Filiales y ubicaciones</small></h2>
          <EquiposTab />
        </section>
      </div>
      <ToastHost />
    </div>
  )
}
