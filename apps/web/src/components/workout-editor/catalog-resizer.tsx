"use client"

// Tirador del borde derecho del catálogo: arrastrar (o flechas ←/→) cambia el ancho entre MIN y la mitad de la pantalla.
import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react"

const MIN = 240
const DEFAULT = 312
const KEY = "we-catalog-width"

const maxWidth = () => Math.max(MIN, Math.floor(window.innerWidth / 2))
const clamp = (w: number) => Math.min(maxWidth(), Math.max(MIN, Math.round(w)))

export function CatalogResizer() {
  const ref = useRef<HTMLDivElement>(null)
  const width = useRef(DEFAULT)

  const apply = useCallback((w: number, save = false) => {
    width.current = clamp(w)
    const root = ref.current?.closest<HTMLElement>(".we-root")
    root?.style.setProperty("--we-cat-w", `${width.current}px`)
    ref.current?.setAttribute("aria-valuenow", String(width.current))
    if (save) { try { localStorage.setItem(KEY, String(width.current)) } catch { /* sin almacenamiento */ } }
  }, [])

  useEffect(() => {
    let saved = DEFAULT
    try { saved = Number(localStorage.getItem(KEY)) || DEFAULT } catch { /* sin almacenamiento */ }
    apply(saved)
    const onResize = () => apply(width.current)
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [apply])

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const left = el.closest(".we-root")?.getBoundingClientRect().left ?? 0
    const root = el.closest<HTMLElement>(".we-root")
    root?.setAttribute("data-resizing", "")
    document.body.style.userSelect = "none"
    document.body.style.cursor = "col-resize"
    const move = (ev: PointerEvent) => apply(ev.clientX - left)
    const up = () => {
      el.removeEventListener("pointermove", move)
      el.removeEventListener("pointerup", up)
      el.removeEventListener("pointercancel", up)
      root?.removeAttribute("data-resizing")
      document.body.style.userSelect = ""
      document.body.style.cursor = ""
      apply(width.current, true)
    }
    el.addEventListener("pointermove", move)
    el.addEventListener("pointerup", up)
    el.addEventListener("pointercancel", up)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 48 : 16
    if (e.key === "ArrowLeft") { e.preventDefault(); apply(width.current - step, true) }
    else if (e.key === "ArrowRight") { e.preventDefault(); apply(width.current + step, true) }
    else if (e.key === "Home") { e.preventDefault(); apply(MIN, true) }
    else if (e.key === "End") { e.preventDefault(); apply(maxWidth(), true) }
    else if (e.key === "Enter") { e.preventDefault(); apply(DEFAULT, true) }
  }

  return (
    <div ref={ref} className="we-resizer" role="separator" aria-orientation="vertical" aria-label="Ancho del catálogo"
      aria-valuemin={MIN} aria-valuenow={DEFAULT} tabIndex={0} title="Arrastra para cambiar el ancho (doble clic: restablecer)"
      onPointerDown={onPointerDown} onKeyDown={onKeyDown} onDoubleClick={() => apply(DEFAULT, true)} />
  )
}
