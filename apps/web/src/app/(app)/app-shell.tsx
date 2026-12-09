"use client"

import { cn } from "@/lib/utils"
import { Suspense } from "react"
import { usePathname } from "next/navigation"
import { useFullscreenMode } from "@/lib/fullscreen-mode"
import { teamIdFromPath } from "@/lib/coach-nav"
import { useCoachPortal } from "@/lib/coach-portal"
import { trpc } from "@/lib/trpc/client"
import { useSession } from "@/lib/auth"
import { trpc } from "@/lib/trpc/client"
import { OnboardingTour } from "@/components/onboarding"
import { useTrackInAppNavigation } from "@/components/workout-ui/nav-history"
import { AccessGate } from "./access-gate"
import { CoachChrome } from "./coach-chrome"
import { Sidebar } from "./sidebar"

/**
 * Envuelve el sidebar/topbar y el contenido. En modo pantalla completa (activado por
 * quien lo necesite, como el entrenamiento en curso) se oculta todo el chrome de
 * navegación: sin sidebar, sin topbar móvil ni botón de hamburguesa, y la única forma
 * de salir queda en manos de la propia pantalla (su botón de salir).
 *
 * Portal único del coach: en rutas de equipo, si el usuario es coach y tiene
 * `coach_dashboard`, el chrome es el del coach (CoachChrome) en lugar del sidebar clásico.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  // Cuenta pendiente o rechazada (ADMIN_ACCESS): solo la pantalla de acceso. Va antes del cascarón para que ni
  // el menú ni las consultas de equipos se disparen, que la API rechazaría.
  const { data: session } = useSession()
  const access = session?.user.accessStatus
  if (access === "pending" || access === "rejected") return <AccessGate status={access} />
  return <ShellInner>{children}</ShellInner>
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const { fullscreen } = useFullscreenMode()
  const pathname = usePathname()
  const teamId = teamIdFromPath(pathname)
  // Rutas sin equipo en la URL (p. ej. /settings): un coach conserva el menú del portal, con su primer equipo
  const { data: teams } = trpc.teams.list.useQuery()
  const homeCoachTeamId = !teamId && !pathname.startsWith("/admin") ? (teams?.find((t) => t.role === "coach")?.team.id ?? null) : null
  const portal = useCoachPortal(teamId)
  const { data: teams } = trpc.teams.list.useQuery()
  // "Volver" inteligente (detalle de sesión, editor…): sabe si hay una pantalla de la app detrás
  useTrackInAppNavigation()

  const tour = (
    // Suspense: el tutorial lee la URL con useSearchParams
    <Suspense fallback={null}>
      <OnboardingTour />
    </Suspense>
  )

  // Panel de administración (/admin): mismo menú del coach (de su primera filial como coach, si la tiene) y,
  // para el administrador exclusivo, ese menú reducido a "Administración". Nunca el sidebar clásico.
  if (/^\/admin(\/|$)/.test(pathname) && !fullscreen) {
    if (!teams) return null
    const coachTeam = teams.find((t) => t.role === "coach")
    return (
      <>
        {/* Suspense: CoachChrome lee la URL con useSearchParams y /admin se prerenderiza */}
        <Suspense fallback={null}>
          <CoachChrome teamId={coachTeam?.team.id ?? null} hasTeams={teams.length > 0} legacy={false}>{children}</CoachChrome>
        </Suspense>
        {tour}
      </>
    )
  }

  if (teamId && portal.active && !fullscreen) {
    // Las vistas antiguas conservan su tema claro/oscuro dentro del cascarón. Ya rediseñadas: /coach, Atletas,
    // Historial (/rutinas), Miembros, el detalle y el alta de sesiones (/sesiones/…) y el editor y alta de entrenamientos (/plantillas/…)
    const legacy = !/^\/teams\/[^/]+\/(coach(\/|$)|(atletas|rutinas|equipo)\/?$|rutinas\/enlace\/|(sesiones|plantillas)\/[^/]+)/.test(pathname)
    return (
      <>
        <CoachChrome teamId={teamId} legacy={legacy}>{children}</CoachChrome>
        {tour}
      </>
    )
  }

  if (homeCoachTeamId && !fullscreen) {
    return (
      <>
        <CoachChrome teamId={homeCoachTeamId} legacy>{children}</CoachChrome>
        {tour}
      </>
    )
  }

  // Mientras se decide el portal en una ruta de equipo no se pinta el sidebar clásico (evita el parpadeo)
  // /dashboard es solo un redirector (post-login): tampoco pinta el menú clásico mientras decide a dónde mandarte
  const deciding = ((!!teamId && portal.loading) || (!teamId && teams === undefined) || pathname === "/dashboard") && !fullscreen

  return (
    <div className="flex h-dvh overflow-hidden">
      {!fullscreen && !deciding && <Sidebar />}
      {/* scrollbar-gutter: el hueco de la barra de scroll queda reservado siempre. Si no,
          al cambiar un esqueleto corto por el contenido real (más alto) aparecía la barra
          y todo lo centrado (max-w-* mx-auto) se corría unos píxeles a la izquierda. */}
      <main className={cn("flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]", !fullscreen && !deciding && "pt-14 lg:pt-0")}>
        {children}
      </main>
      {tour}
    </div>
  )
}
