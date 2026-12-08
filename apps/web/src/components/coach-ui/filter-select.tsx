"use client"

import { CheckIcon, ChevronDownIcon } from "lucide-react"
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"

export type FilterOption = { value: string; label: string }

/** Selector de filtro de opción única: botón con etiqueta + valor y lista emergente accesible (↑ ↓ Inicio Fin Enter Esc). */
export function FilterSelect({ label, value, options, onChange, allLabel = "Todos", className }: {
  label: string
  /** null = sin filtro (opción "Todos"). */
  value: string | null
  options: FilterOption[]
  onChange: (value: string | null) => void
  allLabel?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const id = useId()
  const items: FilterOption[] = [{ value: "", label: allLabel }, ...options]
  const selected = Math.max(0, items.findIndex((o) => o.value === (value ?? "")))
  const current = items[selected]!

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [open])
  useEffect(() => { if (open) list.current?.focus() }, [open])

  const openList = () => { setActive(selected); setOpen(true) }
  const pick = (i: number) => {
    onChange(items[i]!.value || null)
    setOpen(false)
    trigger.current?.focus()
  }
  const onTriggerKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); openList() }
  }
  const onListKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(items.length - 1, i + 1)) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
    else if (e.key === "Home") { e.preventDefault(); setActive(0) }
    else if (e.key === "End") { e.preventDefault(); setActive(items.length - 1) }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(active) }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); trigger.current?.focus() }
    else if (e.key === "Tab") setOpen(false)
  }

  return (
    <div className={`cu-fs${className ? ` ${className}` : ""}`} ref={root}>
      <button
        ref={trigger}
        type="button"
        className="cu-fs-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-active={value !== null}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onTriggerKey}
      >
        <span className="cu-fs-label">{label}</span>
        <span className="cu-fs-value">{current.label}</span>
        <ChevronDownIcon aria-hidden />
      </button>
      {open && (
        <ul ref={list} id={id} className="cu-fs-pop cu-fs-list" role="listbox" aria-label={label} tabIndex={-1} aria-activedescendant={`${id}-${active}`} onKeyDown={onListKey}>
          {items.map((o, i) => (
            <li
              key={o.value || "__all"}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === selected}
              data-active={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(i)}
            >
              <span>{o.label}</span>
              {i === selected && <CheckIcon aria-hidden />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
