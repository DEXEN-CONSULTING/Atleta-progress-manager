"use client"

// Escenario con deslizamiento entre niveles/fechas: el contenido nuevo entra desde la derecha al acercar o avanzar y desde
// la izquierda al alejar o retroceder; el anterior sale al lado contrario. Solo `transform` y `opacity`, arranque en el
// segundo fotograma (doble rAF) y el desborde queda contenido. Con prefers-reduced-motion (CSS) el cambio es inmediato.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

type Phase = "idle" | "pre" | "run"
const DURATION_MS = 420

export function SlideStage({ viewKey, dir, children }: { viewKey: string; dir: 1 | -1; children: ReactNode }) {
  const last = useRef<{ key: string; node: ReactNode }>({ key: viewKey, node: children })
  const [leaving, setLeaving] = useState<ReactNode | null>(null)
  const [phase, setPhase] = useState<Phase>("idle")
  const [shownDir, setShownDir] = useState<1 | -1>(dir)
  const timers = useRef<{ raf: number[]; end: ReturnType<typeof setTimeout> | null }>({ raf: [], end: null })
  const incoming = useRef<HTMLDivElement>(null)
  const firstRun = useRef(true)

  // El cambio de clave se detecta antes de pintar: la capa saliente es lo último que se mostró con la clave anterior
  useLayoutEffect(() => {
    if (firstRun.current) { firstRun.current = false; return }
    if (last.current.key === viewKey) return
    const t = timers.current
    t.raf.forEach(cancelAnimationFrame)
    if (t.end) clearTimeout(t.end)
    setLeaving(last.current.node)
    setShownDir(dir)
    setPhase("pre")
    // Doble rAF: el estado inicial se pinta una vez antes de lanzar la transición
    t.raf = [requestAnimationFrame(() => { t.raf = [requestAnimationFrame(() => setPhase("run"))] })]
    t.end = setTimeout(() => { setLeaving(null); setPhase("idle") }, DURATION_MS + 60)
    // El foco vuelve al encabezado del nivel nuevo si estaba dentro del escenario
    const active = document.activeElement
    if (!active || active === document.body || incoming.current?.parentElement?.contains(active)) incoming.current?.querySelector<HTMLElement>("[data-zm-focus]")?.focus({ preventScroll: true })
  }, [viewKey, dir])

  useEffect(() => { last.current = { key: viewKey, node: children } })
  useEffect(() => () => { timers.current.raf.forEach(cancelAnimationFrame); if (timers.current.end) clearTimeout(timers.current.end) }, [])

  return (
    <div className="zm-stage" data-phase={phase} style={{ "--zm-dir": shownDir } as React.CSSProperties}>
      {leaving !== null && <div className="zm-layer zm-out" aria-hidden="true" inert>{leaving}</div>}
      <div className="zm-layer zm-in" ref={incoming}>{children}</div>
    </div>
  )
}
