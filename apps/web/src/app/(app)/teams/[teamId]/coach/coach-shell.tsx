"use client"

// Cascarón del dashboard del coach (T0.1): barra lateral con icono + etiqueta (V18),
// barra inferior en móvil y área de contenido. Los enlaces apuntan a las pantallas
// que existen hoy; si no hay equivalente quedan deshabilitados (no se inventan pantallas).

import { AtletaMark } from "@/components/atleta-mark"
import { useFeature } from "@/lib/features"
import { useFullscreenWhileMounted } from "@/lib/fullscreen-mode"
import { trpc } from "@/lib/trpc/client"
import { ActivityIcon, CalendarRangeIcon, GaugeIcon, HouseIcon, LibraryIcon, SettingsIcon, UsersIcon } from "lucide-react"
import Link from "next/link"
import type { ElementType, ReactNode } from "react"
import "./coach-ui.css"

type Item = { key: string; label: string; icon: ElementType; href: string | null }

function useItems(teamId: string): Item[] {
  const endurance = useFeature("endurance")
  return [
    { key: "inicio", label: "Inicio", icon: HouseIcon, href: `/teams/${teamId}/coach` },
    // El expediente del atleta existe solo con multideporte
    { key: "atletas", label: "Atletas", icon: ActivityIcon, href: endurance ? `/teams/${teamId}/atletas` : null },
    { key: "zonas", label: "Zonas", icon: GaugeIcon, href: endurance ? `/teams/${teamId}/coach/zonas` : null },
    { key: "planificacion", label: "Planificación", icon: CalendarRangeIcon, href: `/teams/${teamId}/coach/temporada` },
    { key: "biblioteca", label: "Biblioteca", icon: LibraryIcon, href: `/teams/${teamId}/coach/biblioteca` },
    { key: "equipo", label: "Equipo", icon: UsersIcon, href: `/teams/${teamId}/equipo` },
    { key: "ajustes", label: "Ajustes", icon: SettingsIcon, href: `/teams/${teamId}/coach/ajustes` },
  ]
}

function NavLink({ item, active }: { item: Item; active: boolean }) {
  const Icon = item.icon
  const content = (
    <>
      <Icon aria-hidden />
      {item.label}
    </>
  )
  if (!item.href) {
    return (
      <span className="cu-nav" aria-disabled="true" title="Próximamente">
        {content}
      </span>
    )
  }
  return (
    <Link href={item.href} className="cu-nav" aria-current={active ? "page" : undefined}>
      {content}
    </Link>
  )
}

export function CoachShell({
  teamId,
  active = "inicio",
  title = "Inicio",
  children,
}: {
  teamId: string
  active?: string
  title?: string
  children?: ReactNode
}) {
  // El dashboard trae su propia navegación: se oculta el menú de la app mientras esté montado
  useFullscreenWhileMounted(true)
  const items = useItems(teamId)
  const { data: teams } = trpc.teams.list.useQuery()
  const teamName = teams?.find((t) => t.team.id === teamId)?.team.name

  return (
    <div className="coach-ui cu-shell">
      <aside className="cu-side" aria-label="Navegación del coach">
        <div className="cu-brand">
          <AtletaMark className="w-8 h-8 shrink-0" />
          <div>
            Atleta
            {teamName && <small>{teamName}</small>}
          </div>
        </div>
        <nav className="flex flex-col gap-1">
          {items.map((item) => (
            <NavLink key={item.key} item={item} active={item.key === active} />
          ))}
        </nav>
      </aside>

      <main className="cu-main">
        <p className="cu-eyebrow">{teamName ?? "Tu equipo"}</p>
        <h1 className="cu-title">{title}</h1>
        {children ?? <div className="cu-card">Aquí irá el resumen de tu equipo. Esta pantalla aún está en construcción.</div>}
      </main>

      <nav className="cu-bottom" aria-label="Navegación del coach">
        {items.map((item) => (
          <NavLink key={item.key} item={item} active={item.key === active} />
        ))}
      </nav>
    </div>
  )
}
