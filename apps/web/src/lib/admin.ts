"use client"

// Rol global de administrador (panel /admin). Distinto del rol de coach/atleta de cada equipo:
// viene en la sesión (`user.isAdmin`) y la API lo vuelve a comprobar en cada procedimiento `admin.*`.

import { useSession } from "./auth"
import { trpc } from "./trpc/client"

export function useIsAdmin(): boolean {
  const { data } = useSession()
  return data?.user.isAdmin === true
}

/** Cuentas por revisar, para el aviso del menú. Se consulta cada 30 s mientras la pestaña esté visible. */
export function usePendingCount(): number {
  const isAdmin = useIsAdmin()
  const { data } = trpc.admin.pendingCount.useQuery(undefined, { enabled: isAdmin, refetchInterval: 30_000, staleTime: 10_000 })
  return data ?? 0
}
