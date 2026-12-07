"use client"

// Selector de atleta (arriba a la derecha): botón con avatar y nombre que abre una lista con búsqueda sin acentos, más
// botones de atleta anterior/siguiente. Cambiar de atleta conserva nivel y fecha (lo decide el padre).

import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, SearchIcon } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { filterAthletes, type CalAthlete } from "./logic"
import { initials } from "./zoom-logic"

export function AthleteSelect({ athletes, value, onChange, onStep }: { athletes: CalAthlete[]; value: string | null; onChange: (id: string) => void; onStep: (dir: -1 | 1) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const current = athletes.find((a) => a.athleteId === value)
  const shown = filterAthletes(athletes, query)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); trigger.current?.focus() } }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey, true)
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey, true) }
  }, [open])

  const pick = (a: CalAthlete) => { onChange(a.athleteId); setOpen(false); setQuery(""); trigger.current?.focus() }
  const many = athletes.length > 1

  return (
    <div className="zm-ath" ref={root}>
      {many && <button type="button" className="zm-icon-btn zm-icon-btn-line" aria-label="Atleta anterior ([)" title="Atleta anterior ([)" onClick={() => onStep(-1)}><ChevronLeftIcon aria-hidden /></button>}
      <button ref={trigger} type="button" className="zm-ath-btn" aria-haspopup="dialog" aria-expanded={open} aria-controls={id} aria-label={`Atleta: ${current?.name ?? "ninguno"}. Cambiar`} onClick={() => setOpen((o) => !o)}>
        <span className="zm-avatar" aria-hidden>{initials(current?.name ?? "?")}</span>
        <b className="zm-ath-name">{current?.name ?? "Elegir atleta"}</b>
        <ChevronDownIcon aria-hidden />
      </button>
      {many && <button type="button" className="zm-icon-btn zm-icon-btn-line" aria-label="Atleta siguiente (])" title="Atleta siguiente (])" onClick={() => onStep(1)}><ChevronRightIcon aria-hidden /></button>}
      {open && (
        <div id={id} className="cal-pop zm-ath-pop" role="dialog" aria-label="Elegir atleta">
          <label className="cal-search">
            <SearchIcon aria-hidden />
            <input data-autofocus autoFocus type="search" placeholder="Buscar atleta" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar atleta"
              onKeyDown={(e) => { if (e.key === "Enter" && shown[0]) { e.preventDefault(); pick(shown[0]) } }} />
          </label>
          <ul className="cal-pop-list">
            {shown.map((a) => (
              <li key={a.athleteId}>
                <button type="button" className="zm-ath-opt" aria-current={a.athleteId === value ? "true" : undefined} onClick={() => pick(a)}>
                  <span className="zm-avatar" aria-hidden>{initials(a.name)}</span><span className="cal-clip">{a.name}</span>
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="cal-muted cal-pad">Sin resultados</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
