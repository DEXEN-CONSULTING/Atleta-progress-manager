"use client"

// Encabezado de página del coach (eyebrow + título). La navegación vive en el cascarón
// único (`app/(app)/coach-chrome.tsx`), que monta AppShell; aquí solo va el contenido.

import { trpc } from "@/lib/trpc/client"
import type { ReactNode } from "react"
import "./coach-ui.css"

export function CoachShell({ teamId, title = "Inicio", children }: { teamId: string; title?: string | null; children?: ReactNode }) {
  const { data: teams } = trpc.teams.list.useQuery()
  const teamName = teams?.find((t) => t.team.id === teamId)?.team.name
  return (
    <div className="cu-page">
      {title !== null && <p className="cu-eyebrow">{teamName ?? "Tu equipo"}</p>}
      {title !== null && <h1 className="cu-title">{title}</h1>}
      {children ?? <div className="cu-card">Aquí irá el resumen de tu equipo. Esta pantalla aún está en construcción.</div>}
    </div>
  )
}
