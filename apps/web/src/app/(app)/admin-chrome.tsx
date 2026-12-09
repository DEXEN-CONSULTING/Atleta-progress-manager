"use client"

// Cascarón del panel de administración (/admin): mismo lenguaje visual que el del coach (riel lateral en escritorio,
// barra inferior en móvil), pero con su propia navegación y sin nada de equipos: un administrador exclusivo no
// tiene atletas, entrenamientos ni equipo. Si además es coach o atleta de alguna filial, "Mi equipo" lo lleva allí.

import { AtletaMark } from "@/components/atleta-mark"
import { ToastHost } from "@/components/coach-ui/toast"
import { usePendingCount, useIsAdmin } from "@/lib/admin"
import { signOut, useSession } from "@/lib/auth"
import { trpc } from "@/lib/trpc/client"
import { BuildingIcon, InboxIcon, LogOutIcon, UserRoundIcon, UsersIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, type ElementType, type ReactNode } from "react"
import "./teams/[teamId]/coach/coach-ui.css"
import "./admin/admin.css"

export type AdminTab = "solicitudes" | "usuarios" | "equipos"
export const ADMIN_TABS: { key: AdminTab; label: string; icon: ElementType }[] = [
  { key: "solicitudes", label: "Solicitudes", icon: InboxIcon },
  { key: "usuarios", label: "Usuarios", icon: UsersIcon },
  { key: "equipos", label: "Equipos", icon: BuildingIcon },
]

export function adminTabFromSearch(value: string | null): AdminTab {
  return ADMIN_TABS.some((t) => t.key === value) ? (value as AdminTab) : "solicitudes"
}

export function AdminChrome({ children }: { children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const active = adminTabFromSearch(useSearchParams().get("tab"))
  const { isPending: sessionPending } = useSession()
  const isAdmin = useIsAdmin()
  const pending = usePendingCount()
  const { data: teams } = trpc.teams.list.useQuery()
  const hasTeams = (teams?.length ?? 0) > 0

  // Quien no es administrador no tiene nada que hacer aquí (la API tampoco le responde)
  // (hasta que la sesión cargue `isAdmin` es false: sin esperar, un enlace directo a /admin?tab=… rebotaría)
  useEffect(() => {
    if (!sessionPending && !isAdmin) router.replace("/dashboard")
  }, [sessionPending, isAdmin, router])

  async function handleSignOut() {
    await signOut()
    router.push("/login")
  }

  const link = (key: AdminTab, label: string, Icon: ElementType) => (
    <Link key={key} href={`/admin?tab=${key}`} className="cu-nav" aria-current={key === active ? "page" : undefined}>
      <Icon aria-hidden />
      <span className="cu-label">{label}</span>
      {key === "solicitudes" && pending > 0 && <span className="ad-badge" aria-label={`${pending} por revisar`}>{pending > 99 ? "99+" : pending}</span>}
    </Link>
  )

  return (
    <div className="coach-ui cu-shell">
      <div className="cu-side-slot">
        <aside className="cu-side" aria-label="Navegación de administración">
          <div className="cu-brand">
            <AtletaMark className="w-8 h-8 shrink-0" />
            <div className="cu-brand-text">
              Atleta
              <small>Administración</small>
            </div>
          </div>
          <nav className="cu-nav-groups">
            <div className="cu-nav-group">{ADMIN_TABS.map((t) => link(t.key, t.label, t.icon))}</div>
            {hasTeams && (
              <div className="cu-nav-group">
                <p className="cu-nav-head">Cuenta</p>
                <Link href="/dashboard" className="cu-nav">
                  <UserRoundIcon aria-hidden />
                  <span className="cu-label">Mi equipo</span>
                </Link>
              </div>
            )}
          </nav>
          <button type="button" className="cu-nav" style={{ marginTop: "auto" }} onClick={handleSignOut}>
            <LogOutIcon aria-hidden />
            <span className="cu-label">Cerrar sesión</span>
          </button>
        </aside>
      </div>

      <main className="cu-main">
        <div key={pathname} className="cu-route">{children}</div>
      </main>

      <nav className="cu-bottom" aria-label="Navegación de administración">
        {ADMIN_TABS.map((t) => link(t.key, t.label, t.icon))}
        {hasTeams && (
          <Link href="/dashboard" className="cu-nav">
            <UserRoundIcon aria-hidden />
            Mi equipo
          </Link>
        )}
        <button type="button" className="cu-nav" onClick={handleSignOut}>
          <LogOutIcon aria-hidden />
          Salir
        </button>
      </nav>
      <ToastHost />
    </div>
  )
}
