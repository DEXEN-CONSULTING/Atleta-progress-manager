"use client"

// Cascarón único del portal del coach: navegación agrupada (barra lateral en escritorio,
// barra inferior + "Más" en móvil) y área de contenido. Lo monta AppShell para todas las
// rutas de equipo cuando el usuario es coach; el ítem activo sale de la URL.

import { AtletaMark } from "@/components/atleta-mark"
import { ToastHost } from "@/components/coach-ui/toast"
import { useIsAdmin, usePendingCount } from "@/lib/admin"
import { signOut } from "@/lib/auth"
import { activeCoachNavKey, coachNavSections, coachNavTarget, MOBILE_PRIMARY, type CoachNavItem, type CoachNavKey } from "@/lib/coach-nav"
import { isWorkoutEditorPath } from "@/lib/workout-routes"
import { trpc } from "@/lib/trpc/client"
import {
  ActivityIcon, BuildingIcon, CalendarRangeIcon, ChevronRightIcon, EllipsisIcon, HouseIcon, InboxIcon,
  LibraryIcon, LogOutIcon, SettingsIcon, ShieldCheckIcon, TrophyIcon, UserRoundIcon, UsersIcon, XIcon,
} from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from "react"
import "./teams/[teamId]/coach/coach-ui.css"

const ICONS: Record<CoachNavKey, ElementType> = {
  inicio: HouseIcon,
  calendario: CalendarRangeIcon,
  atletas: ActivityIcon,
  biblioteca: LibraryIcon,
  eventos: TrophyIcon,
  miembros: UsersIcon,
  ajustes: SettingsIcon,
}

type SavedSessions = Partial<Record<CoachNavKey, string>>
type StoredEntries = Partial<Record<CoachNavKey, { url: string; leftAt: number | null }>>

/** Tiempo que se conserva la sesión de una sección después de salir de ella. */
const SESSION_TTL_MS = 15_000

function NavLink({ item, active, href, onNavigate }: { item: CoachNavItem; active: boolean; href: string; onNavigate?: () => void }) {
  const Icon = ICONS[item.key]
  return (
    <Link href={href} className="cu-nav" aria-current={active ? "page" : undefined} onClick={onNavigate}>
      <Icon aria-hidden />
      <span className="cu-label">{item.label}</span>
    </Link>
  )
}

const ADMIN_SECTIONS = [
  { href: "/admin/solicitudes", label: "Solicitudes", Icon: InboxIcon },
  { href: "/admin/usuarios", label: "Usuarios", Icon: UsersIcon },
  { href: "/admin/equipos", label: "Equipos", Icon: BuildingIcon },
]

function PendingBadge() {
  const pending = usePendingCount()
  if (pending <= 0) return null
  return <span className="ad-badge" aria-label={`${pending} por revisar`}>{pending > 99 ? "99+" : pending}</span>
}

// Solo administradores, escritorio: el botón "Administración" abre al lado (al pasar el cursor o enfocarlo) sus
// secciones: Solicitudes, Usuarios y Equipos. Cada una es su propia vista con su lista.
function AdminMenu() {
  const pathname = usePathname()
  const onAdmin = /^\/admin(\/|$)/.test(pathname)
  const [open, setOpen] = useState(false)
  const [top, setTop] = useState(0)
  const wrap = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const show = () => {
    clearTimeout(closeTimer.current)
    if (wrap.current) setTop(wrap.current.getBoundingClientRect().top)
    setOpen(true)
  }
  // Pequeña espera al salir: el cursor cruza el hueco entre el botón y el menú
  const hide = () => {
    clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => setOpen(false), 160)
  }
  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  return (
    <div
      ref={wrap}
      className="ad-menu-wrap"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hide() }}
      onKeyDown={(e) => { if (e.key === "Escape") setOpen(false) }}
    >
      <Link href="/admin/solicitudes" className="cu-nav" aria-current={onAdmin ? "page" : undefined} aria-haspopup="menu" aria-expanded={open}>
        <ShieldCheckIcon aria-hidden />
        <span className="cu-label">Administración</span>
        <PendingBadge />
        <ChevronRightIcon aria-hidden className="ad-chev" />
      </Link>
      {open && (
        <div className="ad-flyout" role="menu" aria-label="Administración" style={{ top }}>
          {ADMIN_SECTIONS.map(({ href, label, Icon }) => (
            <Link key={href} href={href} role="menuitem" className="cu-nav" aria-current={pathname === href ? "page" : undefined}>
              <Icon aria-hidden />
              <span className="cu-label">{label}</span>
              {href === "/admin/solicitudes" && <PendingBadge />}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

// Móvil (sin hover): las tres secciones como enlaces directos
function AdminLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname()
  return (
    <>
      {ADMIN_SECTIONS.map(({ href, label, Icon }) => (
        <Link key={href} href={href} className="cu-nav" aria-current={pathname === href ? "page" : undefined} onClick={onNavigate}>
          <Icon aria-hidden />
          <span className="cu-label">{label}</span>
          {href === "/admin/solicitudes" && <PendingBadge />}
        </Link>
      ))}
    </>
  )
}

function SignOutButton({ style }: { style?: CSSProperties }) {
  const router = useRouter()
  async function handleSignOut() {
    await signOut()
    router.push("/login")
  }
  return (
    <button type="button" className="cu-nav" style={style} onClick={handleSignOut}>
      <LogOutIcon aria-hidden />
      <span className="cu-label">Cerrar sesión</span>
    </button>
  )
}

// `teamId` null: panel de administración de quien no es coach de ninguna filial (administrador exclusivo). Mismo
// cascarón, pero sin secciones de equipo: solo "Administración" (y "Mi equipo" si además pertenece a alguno).
export function CoachChrome({ teamId, legacy, hasTeams = false, children }: { teamId: string | null; legacy: boolean; hasTeams?: boolean; children: ReactNode }) {
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const sections = teamId ? coachNavSections(teamId) : []
  const flat = sections.flatMap((s) => s.items)
  const active = activeCoachNavKey(pathname)
  const { data: teams } = trpc.teams.list.useQuery()
  const teamName = teamId ? teams?.find((t) => t.team.id === teamId)?.team.name : "Administración"
  const [more, setMore] = useState(false)
  const isAdmin = useIsAdmin()
  // El editor de entrenamientos ocupa toda la pantalla: sin riel ni barra inferior (su catálogo es la barra lateral)
  const editorMode = isWorkoutEditorPath(pathname)

  // Sesión por sección: guarda la última URL de cada una (con su query) para volver donde se quedó,
  // pero solo SESSION_TTL_MS después de salir de ella; pasado ese tiempo se borra y el ítem vuelve a su inicio.
  const storeKey = `coach-nav:${teamId}`
  const [saved, setSaved] = useState<SavedSessions>({})
  const entries = useRef<StoredEntries>({})
  const prevActive = useRef<CoachNavKey | null>(null)
  const timers = useRef<Partial<Record<CoachNavKey, ReturnType<typeof setTimeout>>>>({})

  const commit = () => {
    const urls: SavedSessions = {}
    for (const k of Object.keys(entries.current) as CoachNavKey[]) urls[k] = entries.current[k]!.url
    setSaved(urls)
    try { sessionStorage.setItem(storeKey, JSON.stringify(entries.current)) } catch {}
  }
  const expire = (key: CoachNavKey, delay: number) => {
    clearTimeout(timers.current[key])
    timers.current[key] = setTimeout(() => {
      delete entries.current[key]
      commit()
    }, Math.max(0, delay))
  }

  useEffect(() => {
    let stored: StoredEntries = {}
    try { stored = JSON.parse(sessionStorage.getItem(storeKey) ?? "{}") } catch {}
    const now = Date.now()
    entries.current = {}
    for (const k of Object.keys(stored) as CoachNavKey[]) {
      const e = stored[k]
      if (!e || typeof e.url !== "string") continue
      if (e.leftAt == null) entries.current[k] = e
      else if (now - e.leftAt < SESSION_TTL_MS) { entries.current[k] = e; expire(k, SESSION_TTL_MS - (now - e.leftAt)) }
    }
    commit()
    const t = timers.current
    return () => { for (const k of Object.keys(t) as CoachNavKey[]) clearTimeout(t[k]) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeKey])

  useEffect(() => {
    const prev = prevActive.current
    if (prev && prev !== active && entries.current[prev]) {
      entries.current[prev]!.leftAt = Date.now()
      expire(prev, SESSION_TTL_MS)
    }
    prevActive.current = active
    if (!active) { commit(); return }
    clearTimeout(timers.current[active])
    entries.current[active] = { url: search ? `${pathname}?${search}` : pathname, leftAt: null }
    commit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, pathname, search, storeKey])
  const hrefFor = (item: CoachNavItem) => coachNavTarget(item, active, saved)
  useEffect(() => setMore(false), [pathname])

  const primary = MOBILE_PRIMARY.map((k) => flat.find((i) => i.key === k)).filter((i): i is CoachNavItem => !!i)
  const rest = flat.filter((i) => !MOBILE_PRIMARY.includes(i.key))
  const moreActive = rest.some((i) => i.key === active)

  return (
    <div className="coach-ui cu-shell">
      {!editorMode && <div className="cu-side-slot">
      <aside className="cu-side" aria-label="Navegación del coach">
        <div className="cu-brand">
          <AtletaMark className="w-8 h-8 shrink-0" />
          <div className="cu-brand-text">
            Atleta
            {teamName && <small>{teamName}</small>}
          </div>
        </div>
        <nav className="cu-nav-groups">
          {sections.map((s) => (
            <div key={s.title || "principal"} className="cu-nav-group">
              {s.title && <p className="cu-nav-head">{s.title}</p>}
              {s.items.map((item) => (
                <NavLink key={item.key} item={item} active={item.key === active} href={hrefFor(item)} />
              ))}
            </div>
          ))}
          {/* Administrador exclusivo (sin equipo): sus secciones van directas en el menú; con equipo, desplegable */}
          {isAdmin && <div className="cu-nav-group">{teamId ? <AdminMenu /> : <AdminLinks />}</div>}
          {!teamId && hasTeams && (
            <div className="cu-nav-group">
              <Link href="/dashboard" className="cu-nav"><UserRoundIcon aria-hidden /><span className="cu-label">Mi equipo</span></Link>
            </div>
          )}
        </nav>
        <SignOutButton style={{ marginTop: "auto" }} />
      </aside>
      </div>}

      <main className={`cu-main${legacy ? " cu-main-legacy" : ""}`}>
        <div key={pathname} className="cu-route">
          {children}
        </div>
      </main>

      {!editorMode && <nav className="cu-bottom" aria-label="Navegación del coach">
        {primary.map((item) => (
          <NavLink key={item.key} item={item} active={item.key === active} href={hrefFor(item)} />
        ))}
        {teamId ? (
          <button type="button" className="cu-nav" aria-current={moreActive ? "page" : undefined} aria-expanded={more} onClick={() => setMore(true)}>
            <EllipsisIcon aria-hidden />
            Más
          </button>
        ) : (
          <>
            {isAdmin && <AdminLinks />}
            {hasTeams && <Link href="/dashboard" className="cu-nav"><UserRoundIcon aria-hidden />Mi equipo</Link>}
            <SignOutButton />
          </>
        )}
      </nav>}

      {more && !editorMode && (
        <div className="cu-sheet-wrap" role="dialog" aria-modal="true" aria-label="Más opciones">
          <button type="button" className="cu-sheet-scrim" aria-label="Cerrar" onClick={() => setMore(false)} />
          <div className="cu-sheet">
            <div className="cu-sheet-top">
              <strong>Más</strong>
              <button type="button" className="cu-btn cu-btn-ghost cu-btn-icon" aria-label="Cerrar" onClick={() => setMore(false)}>
                <XIcon aria-hidden />
              </button>
            </div>
            {rest.map((item) => (
              <NavLink key={item.key} item={item} active={item.key === active} href={hrefFor(item)} onNavigate={() => setMore(false)} />
            ))}
            {isAdmin && <AdminLinks onNavigate={() => setMore(false)} />}
            <SignOutButton />
          </div>
        </div>
      )}
      {/* Aviso global (toast) del portal: sobrevive a la navegación entre vistas */}
      <ToastHost />
    </div>
  )
}
