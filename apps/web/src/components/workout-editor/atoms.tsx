"use client"

// Piezas pequeñas del editor: campo numérico con texto local, tiempo editable en línea, segmentados y chips.

import { ClockIcon, PlusIcon } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { durationInput, parseDuration } from "./step-logic"

/**
 * Campo numérico con texto local: se puede vaciar o borrar el último dígito sin que se fuerce a 0. Confirma al
 * escribir si el valor es válido (entero o decimal dentro de min–max) y al salir vuelve al valor guardado.
 * `value` null = vacío; vaciar llama `onCommit(null)` solo si `allowEmpty`.
 */
export function NumInput({ value, onCommit, min = 0, max, allowEmpty, label, placeholder, className, disabled, width }: {
  value: number | null | undefined
  onCommit: (v: number | null) => void
  min?: number
  max?: number
  allowEmpty?: boolean
  label: string
  placeholder?: string
  className?: string
  disabled?: boolean
  width?: number
}) {
  const shown = value === null || value === undefined ? "" : String(value)
  const [text, setText] = useState(shown)
  useEffect(() => { setText(shown) }, [shown])
  const t = text.trim().replace(",", ".")
  const n = Number(t)
  const invalid = t !== "" && (!Number.isFinite(n) || n < min || (max !== undefined && n > max))
  return (
    <input
      type="text" inputMode="decimal" className={`we-input we-num${className ? ` ${className}` : ""}`} style={width ? { width } : undefined}
      aria-label={label} placeholder={placeholder} value={text} disabled={disabled} aria-invalid={invalid || undefined}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        setText(e.target.value)
        const v = e.target.value.trim().replace(",", ".")
        if (v === "") { if (allowEmpty) onCommit(null); return }
        const x = Number(v)
        if (!Number.isFinite(x) || x < min || (max !== undefined && x > max)) return
        onCommit(x)
      }}
      onBlur={() => setText(shown)}
    />
  )
}

/** Duración en segundos como texto ("90", "1:45"): confirma al escribir un valor válido. `unit` es lo que significa un número solo. */
export function DurationInput({ seconds, onCommit, label, unit = "s", allowEmpty, placeholder, disabled, width = 76 }: {
  seconds: number | null | undefined
  onCommit: (seconds: number | null) => void
  label: string
  unit?: "s" | "min"
  allowEmpty?: boolean
  placeholder?: string
  disabled?: boolean
  width?: number
}) {
  const shown = seconds ? (unit === "min" ? (seconds % 60 === 0 ? String(seconds / 60) : durationInput(seconds)) : durationInput(seconds)) : ""
  const [text, setText] = useState(shown)
  useEffect(() => { setText(shown) }, [shown])
  const parsed = parseDuration(text, unit)
  return (
    <input
      type="text" inputMode="text" className="we-input we-num" style={{ width }} aria-label={label} placeholder={placeholder} disabled={disabled}
      value={text} aria-invalid={text.trim() !== "" && parsed === null ? true : undefined}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        setText(e.target.value)
        if (e.target.value.trim() === "") { if (allowEmpty) onCommit(null); return }
        const p = parseDuration(e.target.value, unit)
        if (p !== null) onCommit(p)
      }}
      onBlur={() => setText(shown)}
    />
  )
}

/**
 * Tiempo editable en línea (descansos del flujo): un botón con el texto que, al pulsarlo, se vuelve campo.
 * Enter o salir confirman; Esc cancela; vaciar lo quita (si `onClear`).
 */
export function InlineSeconds({ seconds, format, onChange, onClear, label, icon, addLabel, disabled, className }: {
  seconds: number | undefined | null
  format: (seconds: number) => string
  onChange: (seconds: number) => void
  onClear?: () => void
  label: string
  icon?: ReactNode
  /** Texto del botón cuando no hay valor ("+ Descanso"). Sin él, no se muestra nada sin valor. */
  addLabel?: string
  disabled?: boolean
  className?: string
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState("")
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (editing) input.current?.select() }, [editing])
  const start = () => { setText(seconds ? durationInput(seconds) : ""); setEditing(true) }
  const commit = () => {
    setEditing(false)
    if (text.trim() === "") { if (seconds && onClear) onClear(); return }
    const p = parseDuration(text)
    if (p !== null) onChange(p)
  }
  if (editing) {
    return (
      <span className={`we-inline-edit${className ? ` ${className}` : ""}`}>
        {icon ?? <ClockIcon aria-hidden />}
        <input ref={input} type="text" className="we-input we-num" style={{ width: 70 }} aria-label={label} value={text} autoFocus
          onChange={(e) => setText(e.target.value)} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); commit() }
            else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setEditing(false) }
          }} />
        <span className="we-hint">s o m:ss</span>
      </span>
    )
  }
  if (!seconds) {
    return addLabel && !disabled
      ? <button type="button" className={`we-rest we-rest-add${className ? ` ${className}` : ""}`} onClick={start}><PlusIcon aria-hidden />{addLabel}</button>
      : null
  }
  return (
    <button type="button" className={`we-rest${className ? ` ${className}` : ""}`} disabled={disabled} aria-label={`${label}: ${format(seconds)}. Editar`} onClick={start}>
      {icon ?? <ClockIcon aria-hidden />}{format(seconds)}
    </button>
  )
}

/** Grupo segmentado (radio): una opción activa. */
export function Segmented<T extends string>({ value, options, onChange, label, disabled }: {
  value: T
  options: { key: T; label: string; disabled?: boolean; title?: string }[]
  onChange: (v: T) => void
  label: string
  disabled?: boolean
}) {
  return (
    <div className="we-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" role="radio" aria-checked={value === o.key} disabled={disabled || o.disabled} title={o.title} onClick={() => onChange(o.key)}>{o.label}</button>
      ))}
    </div>
  )
}
