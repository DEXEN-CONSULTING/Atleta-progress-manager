"use client"

// Sheet (panel lateral) y Modal (diálogo centrado) del área del coach.
//
//  - Se superponen al contenido con un scrim (position: fixed): nunca empujan el layout.
//  - Entrada y SALIDA animadas (deslizar + fundido del scrim). Los llamadores montan/desmontan el
//    componente (`{open && <Sheet …/>}`); al desmontarse queda un clon "fantasma" no interactivo
//    que reproduce la salida y se elimina solo (ver `useExitGhost`).
//  - Cierra con Esc, scrim, botón X y el gesto/botón Atrás del navegador (`useHistoryClose`):
//    abrir empuja una entrada de historial y cerrar la retira sin navegar dos veces.
//  - Foco atrapado; al cerrar el foco vuelve a quien abrió.
//  - Respeta prefers-reduced-motion (el CSS anula las animaciones).
//
// Se pintan dentro de `.coach-ui` (heredan tokens `--cu-*`); estilos en coach-ui.css (`cu-sh-*`).

import { XIcon } from "lucide-react"
import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react"

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
const EXIT_MS = 220

// ── Historial: Atrás cierra la capa en vez de navegar ─────────────────────────

// Tokens de las entradas de historial que hemos empujado (la última es la más reciente)
const entries: string[] = []
// Entradas cuyo dueño se desmontó y están pendientes de retirar (se difiere un tick: StrictMode
// y relevos Sheet → Sheet reutilizan la entrada en vez de empujar otra)
const pending: string[] = []
let flushTimer: number | undefined

function flushPending() {
  flushTimer = undefined
  // Solo se retira lo que está encima de la pila Y sigue siendo la entrada actual: si la app navegó
  // (p. ej. un enlace dentro del panel), no se toca el historial.
  const live = history.state?.__sheet === entries[entries.length - 1]
  let n = 0
  while (entries.length > 0 && pending.includes(entries[entries.length - 1]!)) { entries.pop(); n++ }
  pending.length = 0
  if (n > 0 && live) history.go(-n)
}

function useHistoryClose(onClose: () => void) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    let token = pending.pop()
    if (token !== undefined) {
      if (pending.length === 0 && flushTimer !== undefined) { window.clearTimeout(flushTimer); flushTimer = undefined }
    } else {
      token = Math.random().toString(36).slice(2)
      history.pushState({ __sheet: token }, "")
      entries.push(token)
    }
    const mine = token
    let popped = false
    const onPop = () => {
      // Salimos de nuestra entrada (Atrás): la capa se cierra sin tocar más el historial
      if (history.state?.__sheet === mine) return
      popped = true
      const i = entries.indexOf(mine)
      if (i >= 0) entries.splice(i)
      close.current()
    }
    window.addEventListener("popstate", onPop)
    return () => {
      window.removeEventListener("popstate", onPop)
      if (popped || !entries.includes(mine)) return
      pending.push(mine)
      if (flushTimer === undefined) flushTimer = window.setTimeout(flushPending, 0)
    }
  }, [])
}

// ── Salida animada: clon fantasma ─────────────────────────────────────────────

function useExitGhost(layer: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = layer.current
    const host = el?.closest<HTMLElement>(".coach-ui") ?? null
    return () => {
      if (!el || !host) return
      // En StrictMode (dev) el efecto se limpia y se vuelve a montar de inmediato: solo hay
      // desmontaje real si el nodo ya no está conectado tras ese ciclo.
      const body = el.querySelector<HTMLElement>(".cu-sh-body")
      const scrollTop = body?.scrollTop ?? 0
      window.setTimeout(() => {
        if (el.isConnected || !host.isConnected) return
        const ghost = el.cloneNode(true) as HTMLElement
        ghost.setAttribute("data-ghost", "")
        ghost.setAttribute("aria-hidden", "true")
        ghost.setAttribute("inert", "")
        ghost.querySelectorAll("[autofocus],[data-autofocus]").forEach((n) => n.removeAttribute("data-autofocus"))
        host.appendChild(ghost)
        const gb = ghost.querySelector<HTMLElement>(".cu-sh-body")
        if (gb) gb.scrollTop = scrollTop
        window.setTimeout(() => ghost.remove(), EXIT_MS)
      }, 0)
    }
  }, [layer])
}

// ── Foco atrapado + Esc ───────────────────────────────────────────────────────

// Pila de capas abiertas: solo la de arriba reacciona a Esc y Tab
const stack: object[] = []

function useModal(root: RefObject<HTMLElement | null>, onClose: () => void) {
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

function useLayer(layer: RefObject<HTMLElement | null>, panel: RefObject<HTMLElement | null>, onClose: () => void) {
  useModal(panel, onClose)
  useHistoryClose(onClose)
  useExitGhost(layer)
}

// ── Componentes ───────────────────────────────────────────────────────────────

export type SheetProps = {
  title: string
  subtitle?: ReactNode
  /** Se llama al pedir cierre (X, Esc, scrim, Atrás). El llamador debe desmontar el Sheet. */
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  /** Lado del que entra (por defecto derecha). */
  side?: "right" | "left"
  /** Ancho máximo en px (por defecto 460). En móvil ocupa todo el ancho. */
  width?: number
  /** Permite controlar la visibilidad sin condicional en el llamador (por defecto true). */
  open?: boolean
  /** Cabecera propia (p. ej. eyebrow + título editable) en lugar de título + subtítulo; `title` sigue siendo la etiqueta accesible. */
  heading?: ReactNode
}

export function Sheet({ open = true, ...rest }: SheetProps) {
  return open ? <SheetInner {...rest} /> : null
}

function SheetInner({ title, subtitle, onClose, children, footer, side = "right", width, heading }: Omit<SheetProps, "open">) {
  const layer = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  useLayer(layer, panel, onClose)
  return (
    <div ref={layer} className="cu-sh-layer" data-side={side}>
      <button type="button" className="cu-sh-scrim" aria-label="Cerrar panel" tabIndex={-1} onClick={onClose} />
      <aside ref={panel} className="cu-sh-panel" role="dialog" aria-modal="true" aria-label={title} style={width ? ({ "--cu-sh-w": `${width}px` } as CSSProperties) : undefined}>
        <header className="cu-sh-head">
          <div className="cu-sh-titles">
            {heading ?? (
              <>
                <h2 className="cu-sh-title">{title}</h2>
                {subtitle && <p className="cu-sh-sub">{subtitle}</p>}
              </>
            )}
          </div>
          <button type="button" className="cu-icon-btn" aria-label="Cerrar" onClick={onClose}><XIcon aria-hidden /></button>
        </header>
        <div className="cu-sh-body">{children}</div>
        {footer && <footer className="cu-sh-foot">{footer}</footer>}
      </aside>
    </div>
  )
}

export type ModalProps = {
  title: string
  onClose: () => void
  children: ReactNode
  footer: ReactNode
  /** `alertdialog` para confirmaciones (§4.2 de reglas-ui). */
  role?: "dialog" | "alertdialog"
  className?: string
}

/** Diálogo centrado con scrim, mismas reglas de cierre y salida que Sheet. */
export function Modal({ title, onClose, children, footer, role = "dialog", className }: ModalProps) {
  const layer = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useLayer(layer, panel, onClose)
  return (
    <div ref={layer} className="cu-sh-layer cu-sh-center">
      <button type="button" className="cu-sh-scrim" aria-label="Cerrar" tabIndex={-1} onClick={onClose} />
      <div ref={panel} className={`cu-sh-dialog${className ? ` ${className}` : ""}`} role={role} aria-modal="true" aria-label={title}>
        <h2 className="cu-sh-dialog-title">{title}</h2>
        <div className="cu-sh-dialog-body">{children}</div>
        <div className="cu-sh-dialog-foot">{footer}</div>
      </div>
    </div>
  )
}

/**
 * Promesa que se resuelve cuando la capa de arriba (Sheet/Modal) terminó de retirar su entrada del
 * historial. Llámala ANTES de desmontar la capa y espera la promesa antes de navegar o de hacer
 * `history.back()`: así no se cruzan dos recorridos del historial. Sin capa abierta se resuelve ya.
 */
export function waitForLayerExit(timeoutMs = 400): Promise<void> {
  const token = typeof history !== "undefined" ? (history.state as { __sheet?: string } | null)?.__sheet : undefined
  if (!token) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => { window.removeEventListener("popstate", onPop); window.clearTimeout(timer); resolve() }
    const onPop = () => { if ((history.state as { __sheet?: string } | null)?.__sheet !== token) done() }
    const timer = window.setTimeout(done, timeoutMs)
    window.addEventListener("popstate", onPop)
  })
}
