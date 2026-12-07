"use client"

// Acciones del calendario sobre sesiones: mover y eliminar con actualización optimista (y reversión si falla),
// duplicar y asignar con recarga. Los datos viven en el caché de `sessions.teamRange` por semana y, en la vista de un
// atleta (`athleteId`), también en `sessions.athleteRange` (una consulta por semana) y `sessions.athleteTimeline`.

import { trpc } from "@/lib/trpc/client"
import { addDays } from "@/lib/week"
import { applyMove, applyRemove, weeksToPatch, type CalData, type CalSession } from "./logic"
import { rangeMove, rangeRemove, type RangeData, type ZoomSession } from "./zoom-logic"

const messageOf = (e: unknown): string => (e instanceof Error && e.message ? e.message : "No se pudo completar la acción")

export type ActionResult = { ok: true } | { ok: false; error: string }

export function useCalendarActions({ teamId, from, today, athleteId }: { teamId: string; from: string; today: string; athleteId?: string | null }) {
  const utils = trpc.useUtils()
  const reschedule = trpc.sessions.reschedule.useMutation()
  const cancel = trpc.sessions.cancel.useMutation()
  const createMany = trpc.sessions.createMany.useMutation()
  const duplicateSession = trpc.sessions.duplicate.useMutation()

  const input = (week: string) => ({ teamId, from: week, to: addDays(week, 6), localDate: today })
  const read = (weeks: string[]) => weeks.map((w) => [w, utils.sessions.teamRange.getData(input(w))] as const)
  const restore = (snap: ReturnType<typeof read>) => { for (const [w, d] of snap) if (d) utils.sessions.teamRange.setData(input(w), d) }
  const refresh = () => Promise.all([utils.sessions.teamRange.invalidate({ teamId }), utils.sessions.athleteRange.invalidate({ teamId }), utils.sessions.athleteTimeline.invalidate({ teamId })])

  // Vista de un atleta: el mismo parche optimista sobre las semanas en caché de `athleteRange`
  const rangeInput = (week: string) => ({ teamId, athleteId: athleteId ?? "", from: week, to: addDays(week, 6), localDate: today })
  const readRange = (weeks: string[]) => (athleteId ? weeks.map((w) => [w, utils.sessions.athleteRange.getData(rangeInput(w)) as RangeData | undefined] as const) : [])
  const restoreRange = (snap: ReturnType<typeof readRange>) => { for (const [w, d] of snap) if (d) utils.sessions.athleteRange.setData(rangeInput(w), d) }

  async function move(s: CalSession, date: string, time: string | null | undefined): Promise<ActionResult> {
    if (date === s.date && (time === undefined || time === s.scheduledTime)) return { ok: true }
    await Promise.all([utils.sessions.teamRange.cancel(), utils.sessions.athleteRange.cancel()])
    const snap = read(weeksToPatch(from, date))
    const rsnap = readRange(weeksToPatch(from, date))
    const rsource = rsnap.flatMap(([, d]) => d?.sessions.filter((x) => x.id === s.id) ?? []) as ZoomSession[]
    for (const [w, d] of rsnap) if (d) utils.sessions.athleteRange.setData(rangeInput(w), rangeMove(d, rsource, s.id, date, time))
    const source = snap.flatMap(([, d]) => (d as CalData | undefined)?.sessions.filter((x) => x.id === s.id) ?? []) as CalSession[]
    for (const [w, d] of snap) {
      if (d) utils.sessions.teamRange.setData(input(w), applyMove(d as CalData, source, s.id, date, time, { from: w, to: addDays(w, 6) }, today) as typeof d)
    }
    try {
      await reschedule.mutateAsync({ sessionId: s.id, date, scheduledTime: time, localDate: today })
      return { ok: true }
    } catch (e) {
      restore(snap)
      restoreRange(rsnap)
      return { ok: false, error: messageOf(e) }
    } finally {
      void refresh()
    }
  }

  async function remove(s: CalSession): Promise<ActionResult> {
    await Promise.all([utils.sessions.teamRange.cancel(), utils.sessions.athleteRange.cancel()])
    const snap = read(weeksToPatch(from, null))
    for (const [w, d] of snap) if (d) utils.sessions.teamRange.setData(input(w), applyRemove(d as CalData, s.id) as typeof d)
    const rsnap = readRange(weeksToPatch(from, null))
    for (const [w, d] of rsnap) if (d) utils.sessions.athleteRange.setData(rangeInput(w), rangeRemove(d, s.id))
    try {
      await cancel.mutateAsync({ id: s.id })
      return { ok: true }
    } catch (e) {
      restore(snap)
      restoreRange(rsnap)
      return { ok: false, error: messageOf(e) }
    } finally {
      void refresh()
    }
  }

  async function assign(p: { routineId: string; athleteIds: string[]; date: string; time?: string | null }): Promise<ActionResult> {
    try {
      await createMany.mutateAsync({ routineId: p.routineId, teamId, athleteIds: p.athleteIds, dates: [p.date], localDate: today, ...(p.time ? { scheduledTime: p.time } : {}) })
      return { ok: true }
    } catch (e) {
      return { ok: false, error: messageOf(e) }
    } finally {
      void refresh()
    }
  }

  async function duplicate(s: CalSession, date: string, time: string | null): Promise<ActionResult> {
    if (!s.routineId) return { ok: false, error: "La rutina original ya no existe" }
    // Copia el contenido de la sesión (con sus ediciones), no el de la plantilla
    try {
      await duplicateSession.mutateAsync({ id: s.id, athleteId: s.athleteId, date, localDate: today, ...(time ? { scheduledTime: time } : {}) })
      return { ok: true }
    } catch (e) {
      return { ok: false, error: messageOf(e) }
    } finally {
      void refresh()
    }
  }

  return { move, remove, assign, duplicate }
}
