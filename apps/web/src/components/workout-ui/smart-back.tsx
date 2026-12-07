"use client"

// "Volver" que regresa a donde estaba la persona (Inicio → sesión → atrás = Inicio), no a una lista fija.
// Orden: historial de la app (router.back) → `?from=/ruta` → destino de respaldo.

import { ChevronLeftIcon } from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import { useCallback, type MouseEvent } from "react"
import { hasInAppHistory } from "./nav-history"
import { safeInternalPath } from "./workout-logic"

export function useSmartBack(fallback: string) {
  const router = useRouter()
  const sp = useSearchParams()
  const from = safeInternalPath(sp.get("from"))
  const href = from ?? fallback
  const goBack = useCallback(() => {
    if (hasInAppHistory()) router.back()
    else router.replace(href)
  }, [router, href])
  return { href, goBack }
}

/** Botón "Volver": es un enlace real (abrir en otra pestaña funciona) que, con un clic normal, regresa en el historial. */
export function BackLink({ fallback, label = "Volver", onBack, tour }: {
  fallback: string
  label?: string
  /** Sustituye la navegación (p. ej. para pedir confirmación si hay cambios sin guardar). */
  onBack?: (goBack: () => void) => void
  tour?: string
}) {
  const { href, goBack } = useSmartBack(fallback)
  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    if (onBack) onBack(goBack)
    else goBack()
  }
  return (
    <a href={href} onClick={onClick} className="wu-back" data-tour={tour}>
      <ChevronLeftIcon aria-hidden />
      <span>{label}</span>
    </a>
  )
}
