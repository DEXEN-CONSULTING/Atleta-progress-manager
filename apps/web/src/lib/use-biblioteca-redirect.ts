"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { useCoachPortal } from "./coach-portal"

/** Pestañas de la Biblioteca que absorben las pantallas antiguas. */
export type BibliotecaTab = "entrenamientos" | "ejercicios" | "explorar"

/**
 * Coaches con el portal nuevo: redirige la pantalla antigua a su pestaña de la Biblioteca.
 * Devuelve true cuando hay que mostrar la pantalla antigua (otros roles o sin flag).
 */
export function useBibliotecaRedirect(teamId: string, tab: BibliotecaTab): boolean {
  const router = useRouter()
  const { loading, active } = useCoachPortal(teamId)
  useEffect(() => {
    if (active) router.replace(`/teams/${teamId}/coach/biblioteca?tab=${tab}`)
  }, [active, router, teamId, tab])
  return !loading && !active
}
