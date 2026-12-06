"use client"

// Cajón lateral y diálogo del calendario: foco atrapado, Esc cierra y el foco vuelve a quien lo abrió.
// Se pintan dentro de `.coach-ui` (fixed), así heredan los tokens `--cu-*`.

import { XIcon } from "lucide-react"
import { useEffect, useRef, type ReactNode } from "react"

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Pila de modales abiertos: solo el de arriba reacciona a Esc y Tab
const stack: object[] = []

function useModal(root: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const token = {}
    stack.push(token)
    const prev = document.activeElement as HTMLElement | null
    const el = root.current
    const first = el?.querySelector<HTMLElement>("[data-autofocus]") ?? el?.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== token) return
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close.current(); return }
      if (e.key !== "Tab" || !el) return
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null)
      if (items.length === 0) return
      const a = items[0]!, z = items[items.length - 1]!
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
    }
    document.addEventListener("keydown", onKey, true)
    return () => { stack.splice(stack.indexOf(token), 1); document.removeEventListener("keydown", onKey, true); if (prev && document.contains(prev)) prev.focus() }
  }, [root])
}

export function Drawer({ title, subtitle, onClose, children, footer }: { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  useModal(ref, onClose)
  return (
    <div className="cal-layer">
      <button type="button" className="cal-scrim" aria-label="Cerrar panel" tabIndex={-1} onClick={onClose} />
      <aside ref={ref} className="cal-drawer" role="dialog" aria-modal="true" aria-label={title}>
        <header className="cal-drawer-head">
          <div className="cal-drawer-titles">
            <h2 className="cal-drawer-title">{title}</h2>
            {subtitle && <p className="cal-drawer-sub">{subtitle}</p>}
          </div>
          <button type="button" className="cal-icon-btn" aria-label="Cerrar" onClick={onClose}><XIcon aria-hidden /></button>
        </header>
        <div className="cal-drawer-body">{children}</div>
        {footer && <footer className="cal-drawer-foot">{footer}</footer>}
      </aside>
    </div>
  )
}

export function Dialog({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useModal(ref, onClose)
  return (
    <div className="cal-layer cal-layer-dialog">
      <button type="button" className="cal-scrim" aria-label="Cerrar" tabIndex={-1} onClick={onClose} />
      <div ref={ref} className="cal-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h2 className="cal-dialog-title">{title}</h2>
        <div className="cal-dialog-body">{children}</div>
        <div className="cal-dialog-foot">{footer}</div>
      </div>
    </div>
  )
}
