"use client"

import { CalendarIcon } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"

const iso = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const addDays = (s: string, n: number): string => {
  const d = new Date(`${s}T12:00:00`)
  d.setDate(d.getDate() + n)
  return iso(d)
}
const short = (s: string): string => new Date(`${s}T12:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short" }).replace(/\./g, "")

/** "28 nov – 26 dic"; con un solo extremo, "Desde 28 nov" / "Hasta 26 dic". */
export function formatRange(from: string, to: string): string {
  if (from && to) return `${short(from)} – ${short(to)}`
  if (from) return `Desde ${short(from)}`
  if (to) return `Hasta ${short(to)}`
  return "Todas las fechas"
}

/** Rangos rápidos a partir de hoy (lunes a domingo para "Esta semana"). */
export function rangePresets(today: string): { key: string; label: string; from: string; to: string }[] {
  const dow = (new Date(`${today}T12:00:00`).getDay() + 6) % 7
  const monday = addDays(today, -dow)
  return [
    { key: "week", label: "Esta semana", from: monday, to: addDays(monday, 6) },
    { key: "next2", label: "Próximas 2 semanas", from: today, to: addDays(today, 13) },
    { key: "last30", label: "Últimos 30 días", from: addDays(today, -29), to: today },
  ]
}

/** Un solo botón con el rango ("28 nov – 26 dic"); al abrirlo, atajos y dos campos de fecha. */
export function DateRangeField({ label = "Fechas", from, to, onChange, today, className }: {
  label?: string
  from: string
  to: string
  onChange: (range: { from: string; to: string }) => void
  /** YYYY-MM-DD local; por defecto, hoy del navegador. */
  today?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const base = today ?? iso(new Date())
  const presets = rangePresets(base)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); trigger.current?.focus() } }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey) }
  }, [open])

  return (
    <div className={`cu-fs cu-dr${className ? ` ${className}` : ""}`} ref={root}>
      <button ref={trigger} type="button" className="cu-fs-trigger" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} data-active={!!(from || to)} onClick={() => setOpen((o) => !o)}>
        <span className="cu-fs-label">{label}</span>
        <span className="cu-fs-value">{formatRange(from, to)}</span>
        <CalendarIcon aria-hidden />
      </button>
      {open && (
        <div id={id} className="cu-fs-pop cu-dr-pop" role="dialog" aria-label={label}>
          <div className="cu-dr-presets">
            {presets.map((p) => (
              <button key={p.key} type="button" className="cu-dr-preset" data-on={p.from === from && p.to === to} onClick={() => { onChange({ from: p.from, to: p.to }); setOpen(false); trigger.current?.focus() }}>{p.label}</button>
            ))}
          </div>
          <div className="cu-dr-inputs">
            <label>Desde<input type="date" value={from} max={to || undefined} onChange={(e) => onChange({ from: e.target.value, to })} /></label>
            <label>Hasta<input type="date" value={to} min={from || undefined} onChange={(e) => onChange({ from, to: e.target.value })} /></label>
          </div>
        </div>
      )}
    </div>
  )
}
