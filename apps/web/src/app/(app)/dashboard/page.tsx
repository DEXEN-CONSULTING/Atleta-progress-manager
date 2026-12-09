"use client"

import { useIsAdmin } from "@/lib/admin"
import { useSession } from "@/lib/auth"
import { useFeatures } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { useRouter } from "next/navigation"
import { useEffect, useRef } from "react"

export default function DashboardPage() {
  const router = useRouter()
  const utils = trpc.useUtils()
  const { data: teams } = trpc.teams.list.useQuery()
  const features = useFeatures()
  // Administrador sin equipos = administrador exclusivo: su inicio es el panel, no un "Mi equipo" propio
  const { isPending: sessionPending } = useSession()
  const isAdmin = useIsAdmin()
  const ensureCalled = useRef(false)
  const ensureDefault = trpc.teams.ensureDefault.useMutation({
    onSuccess: async ({ teamId }) => {
      await utils.teams.list.invalidate()
      router.replace(`/teams/${teamId}/plantillas`)
    },
  })

  useEffect(() => {
    if (!teams || teams.length === 0 || features.isLoading) return
    // Si el usuario entrena en algún equipo, lo primero que necesita ver es su "Hoy"
    const athleteTeam = teams.find((t) => t.role === "athlete")
    if (athleteTeam && !teams.some((t) => t.role === "coach")) {
      router.replace(`/teams/${athleteTeam.team.id}/mis-rutinas`)
    } else {
      // Portal único del coach: coach con `coach_dashboard` aterriza en su inicio
      const first = teams[0]
      const coachPortal = first.role === "coach" && features.has("coach_dashboard")
      router.replace(`/teams/${first.team.id}/${coachPortal ? "coach" : "plantillas"}`)
    }
  }, [teams, router, features.isLoading]) // eslint-disable-line react-hooks/exhaustive-deps

  // Usuario sin equipos: se le crea "Mi equipo" solo, sin pedir nombre, y entra al onboarding.
  // Si falla se reintenta una vez; después se ofrece un botón para reintentar.
  useEffect(() => {
    if (teams === undefined || teams.length > 0 || ensureCalled.current || sessionPending) return
    ensureCalled.current = true
    if (isAdmin) {
      router.replace("/admin")
      return
    }
    ensureDefault.mutate(undefined, { onError: () => ensureDefault.mutate() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teams, sessionPending])

  if (teams === undefined || sessionPending) return null
  if (teams.length === 0 && isAdmin) return null
  // Mientras se crea el equipo por defecto (o ya se creó y vamos a él) no se muestra el estado vacío
  if (teams.length === 0 && (ensureDefault.isPending || ensureDefault.isSuccess)) return null

  if (teams.length === 0) {
    return (
      <div className="flex items-center justify-center h-full px-6">
        <div className="text-center space-y-4 max-w-sm w-full">
          <p className="text-lg">No pudimos preparar tu equipo.</p>
          <button
            onClick={() => ensureDefault.mutate()}
            className="bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md font-medium cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      </div>
    )
  }

  return null
}
