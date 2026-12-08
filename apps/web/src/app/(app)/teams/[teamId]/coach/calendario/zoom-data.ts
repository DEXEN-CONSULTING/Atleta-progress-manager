"use client"

// Datos de la vista de un atleta: lista de atletas del equipo, sesiones por semana (`athleteRange`, una consulta por
// semana: se comparten entre los niveles y con las acciones optimistas) y línea de tiempo por bloques de 26 semanas.

import { trpc } from "@/lib/trpc/client"
import { addDays } from "@/lib/week"
import { useEffect, useMemo } from "react"
import type { CalAthlete } from "./logic"
import { chunkRange, mergeSeasons, windowChunks, type ChunkWindow, type TimelineWeek, type ZoomSeason, type ZoomSession } from "./zoom-logic"
import type { WeekLoad } from "./zoom-week"

/** Atletas del equipo: `teamRange` de un solo día (devuelve la lista completa sin traer la semana). */
export function useTeamAthletes(teamId: string, today: string) {
  const q = trpc.sessions.teamRange.useQuery({ teamId, from: today, to: today, localDate: today }, { staleTime: 60_000 })
  return { athletes: (q.data?.athletes ?? []) as CalAthlete[], query: q }
}

/** Sesiones de un atleta por semana (lunes). El resultado anterior se conserva atenuado mientras llega el nuevo atleta. */
export function useWeekLoads(teamId: string, athleteId: string | null, weeks: readonly string[], today: string) {
  const qs = trpc.useQueries((t) =>
    weeks.map((w) => t.sessions.athleteRange(
      { teamId, athleteId: athleteId ?? "", from: w, to: addDays(w, 6), localDate: today },
      {
        enabled: athleteId !== null, staleTime: 30_000,
        // Mismo rango de otro atleta: se muestra mientras carga (no se mezcla con otras semanas)
        placeholderData: (prev, prevQuery) => ((prevQuery?.queryKey?.[1] as { input?: { from?: string } } | undefined)?.input?.from === w ? prev : undefined),
      },
    )),
  )
  const loads = new Map<string, WeekLoad>()
  let stale = false
  let fetching = false
  weeks.forEach((w, i) => {
    const q = qs[i]
    loads.set(w, { sessions: q?.data?.sessions as ZoomSession[] | undefined, loading: !q || q.isLoading, error: !!q?.isError })
    if (q?.isPlaceholderData) stale = true
    if (q?.isFetching) fetching = true
  })
  const refetch = () => { for (const q of qs) if (q.isError) void q.refetch() }
  return { loads, stale, fetching, refetch }
}

/** Precarga las semanas vecinas de la visible. */
export function usePrefetchWeeks(teamId: string, athleteId: string | null, weeks: readonly string[], today: string, ready: boolean) {
  const utils = trpc.useUtils()
  const key = weeks.join(",")
  useEffect(() => {
    if (!ready || !athleteId) return
    for (const w of weeks) void utils.sessions.athleteRange.prefetch({ teamId, athleteId, from: w, to: addDays(w, 6), localDate: today }, { staleTime: 30_000 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, athleteId, key, teamId, today, utils])
}

/** Línea de tiempo del atleta: un bloque por consulta (≤ 54 semanas); semanas y temporadas ya combinadas. */
export function useTimeline(teamId: string, athleteId: string | null, win: ChunkWindow, today: string) {
  const chunks = windowChunks(win)
  const qs = trpc.useQueries((t) =>
    chunks.map((c) => {
      const r = chunkRange(c)
      return t.sessions.athleteTimeline({ teamId, athleteId: athleteId ?? "", from: r.from, to: r.to, localDate: today }, { enabled: athleteId !== null, staleTime: 60_000, placeholderData: (prev) => prev })
    }),
  )
  const data = qs.map((q) => q.data)
  const dataKey = qs.map((q) => q.dataUpdatedAt).join(",")
  const merged = useMemo(() => {
    const weeks = new Map<string, TimelineWeek>()
    for (const d of data) for (const w of (d?.weeks ?? []) as TimelineWeek[]) weeks.set(w.weekStart, w)
    const seasons = mergeSeasons(data.map((d) => (d?.seasons ?? []) as ZoomSeason[]))
    return { weeks, seasons }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, athleteId])
  return { ...merged, loading: qs.some((q) => q.isFetching), error: qs.length > 0 && qs.every((q) => q.isError), refetch: () => qs.forEach((q) => void q.refetch()) }
}
