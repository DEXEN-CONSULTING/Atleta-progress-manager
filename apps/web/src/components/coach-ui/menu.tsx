"use client"

// Menús y popovers anclados a un botón (reglas-ui §3.4).
//
//  - Se pintan en portal dentro de `.coach-ui` (heredan tokens) con position: fixed y z-index de menú,
//    así funcionan dentro de hojas y diálogos. Se alinean a la derecha si no caben y se voltean hacia
//    arriba si no hay espacio abajo.
//  - Teclado: ↑/↓/Inicio/Fin recorren las opciones, Enter activa, Esc cierra y devuelve el foco al
//    botón, Tab cierra. Escuchan en `window` en fase de captura para ganarle a la hoja de abajo
//    (Esc cierra primero el menú, luego el diálogo, luego la hoja).
//
//   <MenuButton label="Más acciones" items={[
//     { label: "Duplicar", icon: <CopyIcon />, onSelect: dup },
//     "sep",
//     { label: "Eliminar", icon: <Trash2Icon />, danger: true, onSelect: askDelete },
//   ]} />
//   <PopoverButton label="Qué es un mesociclo" content={<p>…</p>}>…</PopoverButton>

import { EllipsisIcon } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react"
import { createPortal } from "react-dom"
import "./overlays.css"

export type MenuEntry =
  | { label: string; icon?: ReactNode; hint?: string; danger?: boolean; disabled?: boolean; checked?: boolean; onSelect: () => void }
  | { header: string }
  | "sep"
  | null
  | false
  | undefined

type PopoverProps = {
  anchor: RefObject<HTMLElement | null>
  onClose: (opts?: { restoreFocus?: boolean }) => void
  children: ReactNode
  role?: "menu" | "dialog"
  label: string
  className?: string
}

/** Capa anclada (portal). La monta el llamador mientras esté abierta. */
export function Popover({ anchor, onClose, children, role = "dialog", label, className }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties | null>(null)
  const close = useRef(onClose)
  close.current = onClose
  const host = anchor.current?.closest<HTMLElement>(".coach-ui") ?? (typeof document !== "undefined" ? document.body : null)

  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current, el = ref.current
      if (!a || !el) return
      const r = a.getBoundingClientRect()
      const w = el.offsetWidth, h = el.offsetHeight
      const vw = window.innerWidth, vh = window.innerHeight
      let left = r.left
      if (left + w > vw - 8) left = Math.max(8, r.right - w)
      let top = r.bottom + 6
      if (top + h > vh - 8 && r.top - h - 6 >= 8) top = r.top - h - 6
      setPos({ left, top })
    }
    place()
    window.addEventListener("resize", place)
    window.addEventListener("scroll", place, true)
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true) }
  }, [anchor])

  useEffect(() => {
    const el = ref.current
    // Foco inicial: primera opción habilitada (menú) o el propio popover
    const first = el?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled), [data-autofocus]')
    ;(first ?? el)?.focus({ preventScroll: true })
    const items = () => [...(el?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)') ?? [])]
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close.current({ restoreFocus: true }); return }
      if (e.key === "Tab") { e.preventDefault(); e.stopImmediatePropagation(); close.current({ restoreFocus: true }); return }
      if (role !== "menu" || !el?.contains(document.activeElement)) return
      const list = items()
      const i = list.indexOf(document.activeElement as HTMLElement)
      const go = (n: number) => { e.preventDefault(); list[(n + list.length) % list.length]?.focus() }
      if (e.key === "ArrowDown") go(i + 1)
      else if (e.key === "ArrowUp") go(i < 0 ? list.length - 1 : i - 1)
      else if (e.key === "Home") go(0)
      else if (e.key === "End") go(list.length - 1)
    }
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (el?.contains(t) || anchor.current?.contains(t)) return
      close.current()
    }
    window.addEventListener("keydown", onKey, true)
    document.addEventListener("pointerdown", onDown, true)
    return () => { window.removeEventListener("keydown", onKey, true); document.removeEventListener("pointerdown", onDown, true) }
  }, [anchor, role])

  if (!host) return null
  return createPortal(
    <div ref={ref} className={`cu-pop${className ? ` ${className}` : ""}`} role={role} aria-label={label} tabIndex={-1}
      style={pos ?? { left: 0, top: 0 }} data-measuring={pos ? undefined : ""}>
      {children}
    </div>,
    host,
  )
}

/** Lista de opciones de menú (dentro de un Popover con role="menu"). */
export function MenuItems({ items, onDone }: { items: MenuEntry[]; onDone: () => void }) {
  return (
    <>
      {items.map((it, i) => {
        if (!it) return null
        if (it === "sep") return <hr key={i} className="cu-menu-sep" />
        if ("header" in it) return <p key={i} className="cu-menu-head" role="presentation">{it.header}</p>
        return (
          <button key={i} type="button" role={it.checked !== undefined ? "menuitemradio" : "menuitem"} aria-checked={it.checked}
            className={`cu-menu-item${it.danger ? " is-danger" : ""}`} disabled={it.disabled}
            onClick={() => { onDone(); it.onSelect() }}>
            {it.icon}
            <span>{it.label}</span>
            {it.hint && <span className="cu-menu-hint">{it.hint}</span>}
          </button>
        )
      })}
    </>
  )
}

type TriggerProps = {
  /** Etiqueta accesible del botón y del menú. */
  label: string
  /** Contenido del botón (por defecto, icono ⋯). */
  children?: ReactNode
  className?: string
  disabled?: boolean
}

/** Botón que abre un menú de acciones. Las destructivas van al final, tras un "sep", con `danger`. */
export function MenuButton({ label, items, children, className = "cu-icon-btn", disabled }: TriggerProps & { items: MenuEntry[] }) {
  const btn = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const close = (o?: { restoreFocus?: boolean }) => { setOpen(false); if (o?.restoreFocus) btn.current?.focus() }
  return (
    <>
      <button ref={btn} type="button" className={className} aria-label={children ? undefined : label} title={children ? undefined : label}
        aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen((v) => !v)}>
        {children ?? <EllipsisIcon aria-hidden />}
      </button>
      {open && (
        <Popover anchor={btn} onClose={close} role="menu" label={label}>
          <MenuItems items={items} onDone={() => setOpen(false)} />
        </Popover>
      )}
    </>
  )
}

/** Botón que abre un popover informativo (p. ej. el ⓘ de una etiqueta). */
export function PopoverButton({ label, content, children, className }: TriggerProps & { content: ReactNode }) {
  const btn = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const close = (o?: { restoreFocus?: boolean }) => { setOpen(false); if (o?.restoreFocus) btn.current?.focus() }
  return (
    <>
      <button ref={btn} type="button" className={className} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {children}
      </button>
      {open && <Popover anchor={btn} onClose={close} label={label} className="is-info">{content}</Popover>}
    </>
  )
}
