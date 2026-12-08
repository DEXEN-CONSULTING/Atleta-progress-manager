"use client"

// Aviso breve abajo al centro (reglas-ui §4.2 y §8). Uno a la vez: uno nuevo reemplaza al anterior.
//
//   toast("Semana 3 eliminada", { action: { label: "Deshacer", onClick: undo } })   // 6 s con acción
//   toast("Copia creada")                                                             // 4 s
//   toast("No se pudo guardar", { tone: "error" })                                    // 7 s, role="alert"
//
// El estado vive en un módulo (no en un componente), así que el aviso sobrevive a la navegación:
// `<ToastHost />` está montado una sola vez en el cascarón del coach (coach-chrome.tsx).

import { XIcon } from "lucide-react"
import { useEffect, useState, useSyncExternalStore } from "react"
import "./overlays.css"

export type ToastOptions = {
  /** Botón de acción (p. ej. "Deshacer" o "Abrir"). Al pulsarlo el aviso se cierra. */
  action?: { label: string; onClick: () => void }
  tone?: "default" | "error"
  /** Duración en ms (por defecto 6 s con acción, 7 s si es error, 4 s en otro caso). */
  duration?: number
}

type Toast = { id: number; text: string } & ToastOptions

let current: Toast | null = null
let seq = 0
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Muestra un aviso (reemplaza al que hubiera). */
export function toast(text: string, opts: ToastOptions = {}): void {
  if (timer) clearTimeout(timer)
  current = { id: ++seq, text, ...opts }
  const ms = opts.duration ?? (opts.action ? 6000 : opts.tone === "error" ? 7000 : 4000)
  timer = setTimeout(dismissToast, ms)
  emit()
}

/** Cierra el aviso visible, si lo hay. */
export function dismissToast(): void {
  if (timer) clearTimeout(timer)
  timer = undefined
  if (!current) return
  current = null
  emit()
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const snapshot = () => current
const serverSnapshot = () => null

/** Pinta el aviso vigente con animación de entrada y salida. Montar una sola vez dentro de `.coach-ui`. */
export function ToastHost() {
  const live = useSyncExternalStore(subscribe, snapshot, serverSnapshot)
  // Conserva el último aviso durante la animación de salida (150 ms)
  const [shown, setShown] = useState<Toast | null>(live)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (live) { setShown(live); setLeaving(false); return }
    if (!shown) return
    setLeaving(true)
    const t = setTimeout(() => { setShown(null); setLeaving(false) }, 150)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live])

  if (!shown) return null
  const error = shown.tone === "error"
  return (
    <div key={shown.id} className={`cu-toast${error ? " is-error" : ""}`} role={error ? "alert" : "status"} data-leaving={leaving ? "" : undefined}>
      <span className="cu-toast-text">{shown.text}</span>
      {shown.action && (
        <button type="button" onClick={() => { const run = shown.action!.onClick; dismissToast(); run() }}>{shown.action.label}</button>
      )}
      <button type="button" className="cu-toast-x" aria-label="Cerrar aviso" onClick={dismissToast}><XIcon aria-hidden /></button>
    </div>
  )
}
