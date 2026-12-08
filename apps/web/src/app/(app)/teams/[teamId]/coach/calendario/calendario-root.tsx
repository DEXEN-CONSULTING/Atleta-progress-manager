"use client"

// Calendario del coach: por defecto, la semana del equipo (CalendarioView). Con `?atleta=<id>` (clic en el nombre del
// atleta en la fila del equipo) se abre el zoom por niveles de ese atleta, con "← Equipo" para volver; el botón atrás
// del navegador también vuelve porque entrar es un `push`. Los enlaces viejos con `?vista=equipo` se limpian.

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef } from "react"
import { CalendarioView } from "./calendario-view"
import { ZoomView } from "./zoom-view"
import "./zoom.css"

export function CalendarioRoot({ teamId }: { teamId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const athleteMode = !!sp.get("atleta")?.trim()
  // Última URL de la vista del equipo, para que "← Equipo" vuelva a la misma semana y foco
  const teamSearch = useRef("")
  if (!athleteMode) teamSearch.current = sp.toString() ? `?${sp.toString()}` : ""

  const legacy = sp.has("vista")
  useEffect(() => {
    if (!legacy) return
    const q = new URLSearchParams(sp.toString())
    q.delete("vista")
    const qs = q.toString()
    router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false })
  }, [legacy, sp, router, pathname])

  if (athleteMode) {
    return <ZoomView teamId={teamId} teamHref={(week) => `${pathname}${teamSearch.current || (week ? `?semana=${week}` : "")}`} />
  }
  return <CalendarioView teamId={teamId} />
}
