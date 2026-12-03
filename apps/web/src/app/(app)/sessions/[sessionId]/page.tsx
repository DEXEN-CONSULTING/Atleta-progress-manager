"use client"

import { trpc } from "@/lib/trpc/client"
import { useRouter } from "next/navigation"
import { use, useEffect } from "react"

// Ruta legacy (ya nadie la enlaza): la sesión vive en /teams/[teamId]/sesiones/[sessionId], que ya
// maneja fuerza y resistencia. Aquí solo se resuelve el equipo y se redirige.
export default function SessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = use(params)
  const router = useRouter()
  const { data, isError } = trpc.sessions.get.useQuery({ id: sessionId }, { retry: false })
  useEffect(() => {
    if (data) router.replace(`/teams/${data.teamId}/sesiones/${sessionId}`)
    else if (isError) router.replace("/dashboard")
  }, [data, isError, router, sessionId])
  return <div className="p-6 text-sm text-muted-foreground" role="status">Cargando…</div>
}
