"use client"

// Foco por atletas: botón con el resumen, lista con búsqueda y casillas. Sin selección = "Todos".

import { CheckIcon, ChevronDownIcon, SearchIcon, XIcon } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { filterAthletes, toggleId, type CalAthlete } from "./logic"

export function AthletePicker({ athletes, selected, onChange }: { athletes: CalAthlete[]; selected: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const known = new Set(athletes.map((a) => a.athleteId))
  const chosen = athletes.filter((a) => selected.includes(a.athleteId))
  const shown = filterAthletes(athletes, query)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); trigger.current?.focus() } }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey, true)
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey, true) }
  }, [open])

  const summary = chosen.length === 0 ? "Todos" : chosen.length === 1 ? chosen[0]!.name : `${chosen.length} atletas`
  return (
    <div className="cal-picker" ref={root}>
      <button ref={trigger} type="button" className="cal-fs" aria-haspopup="dialog" aria-expanded={open} aria-controls={id} data-active={chosen.length > 0} onClick={() => setOpen((o) => !o)}>
        <span className="cal-fs-label">Atletas</span><span className="cal-fs-value">{summary}</span><ChevronDownIcon aria-hidden />
      </button>
      {chosen.length > 0 && (
        <ul className="cal-chips" aria-label="Atletas en foco">
          {chosen.slice(0, 4).map((a) => (
            <li key={a.athleteId}>
              <button type="button" className="cal-chip" onClick={() => onChange(selected.filter((x) => x !== a.athleteId))} aria-label={`Quitar a ${a.name}`}>{a.name}<XIcon aria-hidden /></button>
            </li>
          ))}
          {chosen.length > 4 && <li className="cal-chip-more">+{chosen.length - 4}</li>}
          <li><button type="button" className="cal-link" onClick={() => onChange([])}>Ver todos</button></li>
        </ul>
      )}
      {open && (
        <div id={id} className="cal-pop" role="dialog" aria-label="Elegir atletas">
          <label className="cal-search">
            <SearchIcon aria-hidden />
            <input data-autofocus type="search" placeholder="Buscar atleta" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar atleta" />
          </label>
          <ul className="cal-pop-list">
            <li>
              <label className="cal-check">
                <input type="checkbox" checked={selected.filter((s) => known.has(s)).length === 0} onChange={() => onChange([])} />
                <span className="cal-check-box" aria-hidden><CheckIcon /></span>
                <span>Todos</span>
              </label>
            </li>
            {shown.map((a) => (
              <li key={a.athleteId}>
                <label className="cal-check">
                  <input type="checkbox" checked={selected.includes(a.athleteId)} onChange={() => onChange(toggleId(selected, a.athleteId))} />
                  <span className="cal-check-box" aria-hidden><CheckIcon /></span>
                  <span className="cal-clip">{a.name}</span>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="cal-muted cal-pad">Sin resultados</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
