"use client"

// Aviso de cambios sin guardar (reglas-ui §5.2). Mientras `dirty` sea true intercepta cualquier salida:
//  - cerrar la pestaña o recargar: `beforeunload` nativo (sin texto propio);
//  - Atrás del navegador o gesto: escucha `popstate` en captura (antes que Next y que la hoja), devuelve
//    la entrada con `history.go(1)` y muestra el diálogo;
//  - clic en enlaces internos (riel, ruta, enlaces dentro de la hoja): captura `a[href]` en el documento;
//  - salidas programáticas (✕/Esc/scrim de una hoja, pasar a otro elemento, router.push): envuélvelas
//    con `guard(accion)`.
//
//   const { guard, node } = useUnsavedGuard(dirty, { label: routine.name, onSave: save, canSave: valid })
//   <Sheet onClose={() => guard(close)} …>…</Sheet>
//   {node}
//
// Diálogo: [Descartar] (izquierda) · [Seguir editando] (foco inicial) · [Guardar y cerrar] (si hay onSave).
// `onSave` devuelve true si guardó; entonces se ejecuta la salida pendiente.

import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Button } from "./button"
import { Modal, waitForLayerExit } from "./sheet"
import "./overlays.css"

export type UnsavedGuardOptions = {
  /** Nombre de lo que se edita, para el cuerpo: Hay cambios sin guardar en «label». */
  label?: string
  /** Guarda el borrador; true si se guardó. Sin onSave no aparece "Guardar y cerrar". */
  onSave?: () => Promise<boolean> | boolean
  /** false deshabilita "Guardar y cerrar" con el aviso "Corrige los errores para guardar". */
  canSave?: boolean
}

type Pending = { kind: "back" } | { kind: "href"; href: string } | { kind: "fn"; fn: () => void }

const layerToken = () => (history.state as { __sheet?: string } | null)?.__sheet

export function useUnsavedGuard(dirty: boolean, opts: UnsavedGuardOptions = {}): { guard: (action: () => void) => void; node: ReactNode } {
  const router = useRouter()
  const [pending, setPending] = useState<Pending | null>(null)
  const [saving, setSaving] = useState(false)
  const live = useRef({ dirty, open: false, bypass: false })
  live.current.dirty = dirty
  live.current.open = pending !== null
  const optsRef = useRef(opts)
  optsRef.current = opts

  // Al volver a estar limpio se rearma (deja de saltarse la intercepción)
  useEffect(() => { if (!dirty) live.current.bypass = false }, [dirty])

  useEffect(() => {
    if (!dirty) return
    const active = () => live.current.dirty && !live.current.bypass
    // Entrada base: donde estábamos al ensuciarse (la hoja o la página). Volver a ella no es salir.
    const base = { sheet: layerToken(), href: location.href }
    let restoring = false
    let restoreTimer: number | undefined

    const onBeforeUnload = (e: BeforeUnloadEvent) => { if (active()) { e.preventDefault(); e.returnValue = "" } }

    const onPop = (e: PopStateEvent) => {
      if (restoring) {
        // Llegamos de vuelta a la entrada que dejamos: ahora sí, el diálogo
        e.stopImmediatePropagation()
        restoring = false
        window.clearTimeout(restoreTimer)
        setPending({ kind: "back" })
        return
      }
      if (!active() || live.current.open) return
      if (layerToken() === base.sheet && location.href === base.href) return // se cerró una capa encima: no es salir
      e.stopImmediatePropagation()
      restoring = true
      history.go(1)
      restoreTimer = window.setTimeout(() => { if (restoring) { restoring = false; setPending({ kind: "back" }) } }, 400)
    }

    const onClick = (e: MouseEvent) => {
      if (!active() || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return
      const url = new URL(a.href, location.href)
      if (url.origin !== location.origin) return
      if (url.pathname === location.pathname && url.search === location.search) return
      e.preventDefault()
      e.stopPropagation()
      setPending({ kind: "href", href: url.pathname + url.search + url.hash })
    }

    window.addEventListener("beforeunload", onBeforeUnload)
    window.addEventListener("popstate", onPop, true)
    document.addEventListener("click", onClick, true)
    return () => {
      window.clearTimeout(restoreTimer)
      window.removeEventListener("beforeunload", onBeforeUnload)
      window.removeEventListener("popstate", onPop, true)
      document.removeEventListener("click", onClick, true)
    }
  }, [dirty])

  const guard = useCallback((action: () => void) => {
    if (live.current.dirty && !live.current.bypass) setPending({ kind: "fn", fn: action })
    else action()
  }, [])

  const leave = async (p: Pending) => {
    const settled = waitForLayerExit()
    setPending(null)
    await settled
    live.current.bypass = true
    if (p.kind === "back") history.back()
    else if (p.kind === "href") router.push(p.href)
    else p.fn()
  }

  const saveAndLeave = async (p: Pending) => {
    const save = optsRef.current.onSave
    if (!save) return
    setSaving(true)
    try {
      if (await save()) await leave(p)
    } finally {
      setSaving(false)
    }
  }

  const canSave = opts.canSave !== false
  const node = pending ? (
    <Modal title="¿Descartar los cambios?" role="alertdialog" className="cu-confirm" onClose={() => setPending(null)}
      footer={
        <>
          <Button variant="danger-ghost" className="cu-confirm-left" onClick={() => void leave(pending)}>Descartar</Button>
          <Button variant="secondary" data-autofocus onClick={() => setPending(null)}>Seguir editando</Button>
          {opts.onSave && (
            <Button disabled={!canSave || saving} onClick={() => void saveAndLeave(pending)}>{saving ? "Guardando…" : "Guardar y cerrar"}</Button>
          )}
          {opts.onSave && !canSave && <p className="cu-confirm-hint">Corrige los errores para guardar</p>}
        </>
      }>
      <p>{opts.label ? <>Hay cambios sin guardar en «{opts.label}».</> : "Hay cambios sin guardar."}</p>
    </Modal>
  ) : null

  return { guard, node }
}
