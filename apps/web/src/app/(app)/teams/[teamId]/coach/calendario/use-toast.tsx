"use client"

// Aviso breve (éxito 4 s, error 7 s) con botón de cierre; usa los estilos `cal-toast` del calendario.

import { XIcon } from "lucide-react"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"

export function useToast(): { say: (text: string, error?: boolean) => void; node: ReactNode } {
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const say = useCallback((text: string, error = false) => {
    setToast({ text, error })
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(null), error ? 7000 : 4000)
  }, [])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const node = toast ? (
    <div className={`cal-toast${toast.error ? " cal-toast-error" : ""}`} role={toast.error ? "alert" : "status"}>
      {toast.text}<button type="button" className="cal-icon-btn" aria-label="Cerrar aviso" onClick={() => setToast(null)}><XIcon aria-hidden /></button>
    </div>
  ) : null
  return { say, node }
}
