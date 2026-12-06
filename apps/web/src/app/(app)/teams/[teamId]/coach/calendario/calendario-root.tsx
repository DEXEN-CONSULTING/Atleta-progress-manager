"use client"

// Calendario del coach: interruptor "Atleta | Equipo". "Atleta" (por defecto) es el zoom por niveles de un atleta;
// "Equipo" es la semana de todos (`?vista=equipo`). Cada modo recuerda su propio estado de URL al alternar.

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useRef } from "react"
import { CalendarioView } from "./calendario-view"
import { ModeSwitch, type CalMode } from "./mode-switch"
import { ZoomView } from "./zoom-view"
import "./zoom.css"

export function CalendarioRoot({ teamId }: { teamId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const mode: CalMode = sp.get("vista") === "equipo" ? "equipo" : "atleta"
  const saved = useRef<Record<CalMode, string>>({ atleta: "", equipo: "?vista=equipo" })
  const search = sp.toString()
  saved.current[mode] = search ? `?${search}` : ""

  const change = (next: CalMode) => router.push(`${pathname}${saved.current[next] || (next === "equipo" ? "?vista=equipo" : "")}`, { scroll: false })
  const modeSwitch = <ModeSwitch mode={mode} onChange={change} />

  if (mode === "atleta") return <ZoomView teamId={teamId} modeSwitch={modeSwitch} />
  return (
    <div className="zm-root">
      <div className="zm-top">{modeSwitch}</div>
      <CalendarioView teamId={teamId} />
    </div>
  )
}
