"use client"

// Raíz de las pantallas de entrenamiento en el diseño del coach. Trae sus propios estilos (`.coach-ui`) para
// verse igual dentro del cascarón del coach, en pantalla completa o en el cascarón clásico.

import type { ReactNode } from "react"
import "@/app/(app)/teams/[teamId]/coach/coach-ui.css"
import "./workout-ui.css"

export function WorkoutPage({ children, narrow = false, className }: { children: ReactNode; narrow?: boolean; className?: string }) {
  return (
    <div className="coach-ui wu-light wu-root">
      <div className={`wu-page${narrow ? " wu-page-narrow" : ""}${className ? ` ${className}` : ""}`}>{children}</div>
    </div>
  )
}

const STATUS_LABEL: Record<string, string> = {
  scheduled: "Programada",
  active: "En curso",
  completed: "Completada",
  cancelled: "Cancelada",
}

export function SessionStatus({ status }: { status: string }) {
  return <span className="wu-status" data-s={status}>{STATUS_LABEL[status] ?? status}</span>
}
