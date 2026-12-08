"use client"

// Calendario "casi en vivo": sondea `sessions.teamVersion` (barato) cada 4 s solo con la pestaña visible; si el token cambia
// (cambios hechos desde otro lado, p. ej. MCP) invalida los datos del calendario. `useChangeHalo` compara los datos nuevos con
// los anteriores y resalta (halo 2.5 s) lo nuevo o cambiado, salvo lo causado por una mutación propia reciente.

import { trpc } from "@/lib/trpc/client"
import { useIsMutating, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"

const POLL_MS = 4000
const OWN_QUIET_MS = 3000
const HALO_MS = 2600

/** Marca de la última mutación propia (cualquier evento del caché de mutaciones). */
let lastOwnMutation = 0

function useOwnMutationClock() {
  const qc = useQueryClient()
  useEffect(() => qc.getMutationCache().subscribe(() => { lastOwnMutation = Date.now() }), [qc])
}

function useTabVisible() {
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible")
  useEffect(() => {
    const on = () => setVisible(document.visibilityState === "visible")
    document.addEventListener("visibilitychange", on)
    return () => document.removeEventListener("visibilitychange", on)
  }, [])
  return visible
}

export function useLiveCalendar(teamId: string, range: { from: string; to: string }) {
  useOwnMutationClock()
  const utils = trpc.useUtils()
  const visible = useTabVisible()
  const mutating = useIsMutating()
  const q = trpc.sessions.teamVersion.useQuery(
    { teamId, from: range.from, to: range.to },
    { refetchInterval: visible ? POLL_MS : false, refetchIntervalInBackground: false, refetchOnWindowFocus: true, staleTime: 0, retry: false },
  )
  const seen = useRef<{ key: string; version: string } | null>(null)
  const version = q.data?.version
  const key = `${teamId}|${range.from}|${range.to}`
  useEffect(() => {
    if (version === undefined) return
    const prev = seen.current
    if (!prev || prev.key !== key) { seen.current = { key, version }; return }
    if (prev.version === version) return
    // No pisar cambios optimistas: se espera a que terminen las mutaciones propias
    if (mutating > 0) return
    seen.current = { key, version }
    void utils.sessions.teamRange.invalidate({ teamId })
    void utils.sessions.athleteRange.invalidate({ teamId })
    void utils.sessions.athleteTimeline.invalidate({ teamId })
  }, [version, key, mutating, teamId, utils])
}

export type HaloItem = { id: string; date: string; sig: string }

/** `scope` identifica lo que se ve (equipo+semana, atleta+semanas): al cambiarlo solo se fija la base. `items` undefined = aún cargando. */
export function useChangeHalo(scope: string, items: HaloItem[] | undefined, say: (text: string) => void) {
  const prev = useRef<{ scope: string; map: Map<string, string> } | null>(null)
  const sayRef = useRef(say)
  sayRef.current = say
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  useEffect(() => {
    if (!items) return
    const map = new Map(items.map((i) => [i.id, i.sig]))
    const before = prev.current
    prev.current = { scope, map }
    if (!before || before.scope !== scope) return
    if (Date.now() - lastOwnMutation < OWN_QUIET_MS) return
    const changed = items.filter((i) => before.map.get(i.id) !== i.sig)
    let removed = 0
    for (const id of before.map.keys()) if (!map.has(id)) removed++
    const total = changed.length + removed
    if (total === 0) return
    sayRef.current(total === 1 ? "1 cambio nuevo en el calendario" : `${total} cambios nuevos en el calendario`)
    const marked: Element[] = []
    for (const c of changed) {
      for (const el of document.querySelectorAll(`[data-sid="${CSS.escape(c.id)}"], [data-halo-day="${CSS.escape(c.date)}"]`)) { el.setAttribute("data-fresh", "true"); marked.push(el) }
    }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { for (const el of marked) el.removeAttribute("data-fresh") }, HALO_MS)
  }, [scope, items])
}

export const haloSig = (s: { date: string; scheduledTime: string | null; status: string; position: number; routineName: string | null; athleteCount?: number }) =>
  `${s.date}|${s.scheduledTime ?? ""}|${s.status}|${s.position}|${s.routineName ?? ""}|${s.athleteCount ?? ""}`
