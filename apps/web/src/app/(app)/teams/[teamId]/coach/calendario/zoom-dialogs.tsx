"use client"

// Cajones y diálogos de la vista de un atleta: detalle (Ver), asignar, y mover / duplicar / eliminar. Son los mismos del
// calendario del equipo; aquí solo se conectan a las acciones con actualización optimista.

import { useRouter } from "next/navigation"
import type { Dispatch, SetStateAction } from "react"
import { ActionDialog, type Dlg } from "./action-dialog"
import { AssignDrawer, type AssignTarget } from "./assign-drawer"
import { dayTitle, type CalAthlete } from "./logic"
import { SessionDrawer } from "./session-drawer"
import type { useCalendarActions } from "./use-actions"
import { toCalSession, type ZoomSession } from "./zoom-logic"

export type ZoomUi = { detail: ZoomSession | null; assign: AssignTarget | null; dlg: Dlg | null }
export const NO_UI: ZoomUi = { detail: null, assign: null, dlg: null }

export function ZoomDialogs({ teamId, athleteId, athleteName, athletes, ui, setUi, actions, say, live }: {
  teamId: string
  athleteId: string
  athleteName: string
  athletes: CalAthlete[]
  ui: ZoomUi
  setUi: Dispatch<SetStateAction<ZoomUi>>
  actions: ReturnType<typeof useCalendarActions>
  say: (text: string, error?: boolean) => void
  /** Sesiones cargadas, para que el cajón de detalle refleje los cambios. */
  live: readonly ZoomSession[]
}) {
  const router = useRouter()
  const close = (k: keyof ZoomUi) => setUi((u) => ({ ...u, [k]: null }))
  const detail = ui.detail ? live.find((s) => s.id === ui.detail!.id) ?? ui.detail : null
  const asCal = (s: ZoomSession) => toCalSession(s, athleteId)

  async function run(p: Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    const r = await p
    if (r.ok) say(done)
    else say(r.error, true)
  }

  return (
    <>
      {detail && (
        <SessionDrawer teamId={teamId} session={asCal(detail)} athleteName={athleteName} onClose={() => close("detail")}
          onEdit={() => { if (detail.routineId) router.push(`/teams/${teamId}/plantillas/${detail.routineId}?sesion=${detail.id}`) }}
          onMove={() => setUi((u) => ({ ...u, dlg: { kind: "move", session: asCal(detail) } }))}
          onDuplicate={() => setUi((u) => ({ ...u, dlg: { kind: "duplicate", session: asCal(detail) } }))}
          onDelete={() => setUi((u) => ({ ...u, dlg: { kind: "delete", session: asCal(detail) } }))} />
      )}
      {ui.assign && (
        <AssignDrawer teamId={teamId} target={ui.assign} athletes={athletes} onClose={() => close("assign")}
          onSubmit={async (p) => {
            const r = await actions.assign(p)
            if (!r.ok) return r.error
            close("assign")
            say("Entrenamiento asignado")
            return null
          }} />
      )}
      {ui.dlg && (
        <ActionDialog dlg={ui.dlg} athleteName={athleteName} onClose={() => close("dlg")}
          onConfirm={async (date, time) => {
            const s = ui.dlg!.session
            const kind = ui.dlg!.kind
            close("dlg")
            if (kind === "move") {
              const shared = s.athleteCount > 1 ? ` (${s.athleteCount} atletas)` : ""
              await run(actions.move(s, date, time), `Movida al ${dayTitle(date)}${shared}`)
            } else if (kind === "duplicate") {
              await run(actions.duplicate(s, date, time), `Duplicada al ${dayTitle(date)}`)
            } else {
              close("detail")
              await run(actions.remove(s), "Sesión eliminada")
            }
          }} />
      )}
    </>
  )
}
