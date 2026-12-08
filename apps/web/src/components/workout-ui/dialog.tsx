"use client"

// Diálogo modal del diseño del coach: velo, entra deslizándose (abajo en móvil, centrado en escritorio),
// se cierra con Esc y con el velo. El foco va al diálogo y vuelve al cerrar.

import { useEffect, useRef, type ReactNode } from "react"

export function Dialog({ open, onClose, title, children, actions, tone = "default", labelledBy }: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children?: ReactNode
  actions: ReactNode
  tone?: "default" | "danger"
  labelledBy?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })

  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); closeRef.current() } }
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("keydown", onKey)
      prev?.focus?.()
    }
  }, [open])

  if (!open) return null
  const id = labelledBy ?? "wu-dialog-title"
  return (
    <div className="coach-ui wu-light wu-dialog-wrap">
      <button type="button" className="wu-scrim" aria-label="Cerrar" tabIndex={-1} onClick={onClose} />
      <div ref={ref} className="wu-dialog" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} data-tone={tone}>
        <h2 id={id} className="wu-dialog-title">{title}</h2>
        {children && <div className="wu-dialog-body">{children}</div>}
        <div className="wu-dialog-actions">{actions}</div>
      </div>
    </div>
  )
}
