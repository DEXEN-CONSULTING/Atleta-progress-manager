"use client"

// Historial de navegación dentro de la app (sin React en la lógica): cuenta cuántas veces cambió la ruta
// en el cliente desde la última carga. Con al menos un cambio, `router.back()` regresa a una pantalla de la
// app (Inicio, Calendario…); en una carga directa (enlace externo, recarga) no hay a dónde volver y se usa
// un destino de respaldo. Lo alimenta `useTrackInAppNavigation`, montado una vez en el cascarón de la app.

import { usePathname } from "next/navigation"
import { useEffect, useRef } from "react"

let inAppSteps = 0

/** true si se llegó a la pantalla actual navegando dentro de la app (hay una pantalla propia detrás). */
export function hasInAppHistory(): boolean {
  if (inAppSteps > 0) return true
  // Navigation API (Chromium, Safari 26+): sus entradas solo incluyen las del mismo origen en esta pestaña,
  // así que tras una recarga todavía sabe si detrás hay una pantalla de la app
  const nav = (globalThis as { navigation?: { canGoBack?: boolean } }).navigation
  return nav?.canGoBack === true
}

/** Monta en el cascarón: cada cambio de ruta en el cliente suma un paso. */
export function useTrackInAppNavigation() {
  const pathname = usePathname()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    inAppSteps += 1
  }, [pathname])
}
