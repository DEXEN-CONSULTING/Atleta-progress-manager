"use client"

// Encabezado de vistas de detalle (reglas-ui §2): ruta (el último segmento es el "atrás"), título
// editable en línea al estilo Notion, 1–3 etiquetas y, a la derecha, estado de guardado → una
// acción primaria → menú ⋯. Sin párrafos de ayuda. Con `CoachShell title={null}`.
//
//   <DetailHeader
//     crumbs={[{ label: teamName }, { label: "Planes", href: "/teams/x/coach/biblioteca?tab=planes" }]}
//     title={<InlineTitle value={plan.name} label="Nombre del plan" onSave={rename} />}
//     tags={<KindTag … />}
//     status={<SaveStatus state="saved" />}
//     actions={<><Button>Aplicar a atletas</Button><MenuButton label="Más acciones" items={…} /></>}
//   />

import { CheckIcon, CircleAlertIcon } from "lucide-react"
import Link from "next/link"
import { Fragment, useEffect, useRef, useState, type ReactNode, type Ref } from "react"
import { toast } from "./toast"
import "./overlays.css"

export type Crumb = { label: string; href?: string }

export function DetailHeader({ crumbs, title, tags, status, actions }: {
  crumbs: Crumb[]
  title: ReactNode
  tags?: ReactNode
  status?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="cu-dh">
      <nav aria-label="Ruta">
        <p className="cu-crumbs">
          {crumbs.map((c, i) => (
            <Fragment key={i}>
              {c.href ? <Link href={c.href}>{c.label}</Link> : <span>{c.label}</span>}
              <span className="cu-crumb-sep" aria-hidden>/</span>
            </Fragment>
          ))}
        </p>
      </nav>
      <div className="cu-dh-row">
        <h1 style={{ margin: 0, display: "contents" }}>{title}</h1>
        {tags && <div className="cu-dh-tags">{tags}</div>}
        {(status || actions) && <div className="cu-dh-actions">{status}{actions}</div>}
      </div>
    </header>
  )
}

/**
 * Título editable en línea. Enter o blur guardan; Esc restaura y quita el foco; vacío se restaura con
 * el aviso "El nombre no puede quedar vacío". `autoSelect` lo enfoca con el texto seleccionado (objeto nuevo).
 * Para "Renombrar" desde un menú: pasa `inputRef` y llama `ref.current.focus(); ref.current.select()`.
 */
export function InlineTitle({ value, label, onSave, disabled, autoSelect, small, inputRef, maxLength = 120 }: {
  value: string
  label: string
  onSave: (value: string) => void
  disabled?: boolean
  autoSelect?: boolean
  small?: boolean
  inputRef?: Ref<HTMLInputElement>
  maxLength?: number
}) {
  const [text, setText] = useState(value)
  const own = useRef<HTMLInputElement | null>(null)
  const skip = useRef(false)
  // Mientras la persona no haya escrito, el texto sigue al valor (aunque el campo tenga el foco)
  const edited = useRef(false)
  useEffect(() => { if (!edited.current || document.activeElement !== own.current) setText(value) }, [value])
  useEffect(() => {
    if (autoSelect && own.current) { own.current.focus(); own.current.select() }
  }, [autoSelect])

  const commit = () => {
    const wasEdited = edited.current
    edited.current = false
    if (skip.current) { skip.current = false; return }
    if (!wasEdited) { setText(value); return }
    const t = text.trim()
    if (!t) { setText(value); toast("El nombre no puede quedar vacío"); return }
    if (t !== value) onSave(t)
    else setText(value)
  }
  const setRefs = (el: HTMLInputElement | null) => {
    own.current = el
    if (typeof inputRef === "function") inputRef(el)
    else if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = el
  }
  return (
    <input ref={setRefs} className={`cu-inline-title${small ? " is-sm" : ""}`} aria-label={label} value={text} maxLength={maxLength}
      disabled={disabled} size={Math.max(4, text.length + 1)} spellCheck={false}
      onChange={(e) => { edited.current = true; setText(e.target.value) }} onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur() }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); skip.current = true; setText(value); e.currentTarget.blur() }
      }} />
  )
}

export type SaveState = "idle" | "saving" | "saved" | "error"

/** Estado de guardado del encabezado (aria-live). En error ofrece Reintentar. */
export function SaveStatus({ state, onRetry }: { state: SaveState; onRetry?: () => void }) {
  return (
    <span className={`cu-save${state === "error" ? " is-err" : ""}`} aria-live="polite">
      {state === "saving" && <><span className="cu-spin" aria-hidden />Guardando…</>}
      {state === "saved" && <><CheckIcon aria-hidden />Guardado</>}
      {state === "error" && <><CircleAlertIcon aria-hidden />No se pudo guardar{onRetry && <button type="button" onClick={onRetry}>Reintentar</button>}</>}
    </span>
  )
}
