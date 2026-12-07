"use client"

// Diálogo de mover, duplicar o eliminar una sesión (fecha y hora de destino, aviso de sesión compartida). Lo usan el
// calendario del equipo y la vista de un atleta.

import { Button, ConfirmDialog } from "@/components/coach-ui"
import { addDays } from "@/lib/week"
import { useState } from "react"
import { DISCIPLINE_NAME, dayTitle, type CalSession } from "./logic"
import { Dialog } from "./modal"

export type Dlg = { kind: "move" | "duplicate" | "delete"; session: CalSession }

export function ActionDialog({ dlg, athleteName, onClose, onConfirm }: { dlg: Dlg; athleteName: string; onClose: () => void; onConfirm: (date: string, time: string | null) => Promise<void> }) {
  const s = dlg.session
  const [date, setDate] = useState(dlg.kind === "duplicate" ? addDays(s.date, 7) : s.date)
  const [time, setTime] = useState(s.scheduledTime ?? "")
  const [busy, setBusy] = useState(false)
  const name = s.routineName ?? DISCIPLINE_NAME[s.discipline]
  const shared = s.athleteCount > 1
  const submit = async () => { setBusy(true); await onConfirm(date, time || null) }
  if (dlg.kind === "delete") {
    return (
      <ConfirmDialog title={`¿Eliminar «${name}» del ${dayTitle(s.date)}?`} busy={busy} confirmLabel="Eliminar sesión" onCancel={onClose} onConfirm={() => void submit()}
        body={`Se quita la sesión del calendario de ${athleteName}.${shared ? ` También está asignada a ${s.athleteCount - 1} ${s.athleteCount === 2 ? "atleta más" : "atletas más"}: se eliminará para todos.` : ""}`}
        note="El entrenamiento sigue en tu biblioteca. Esta acción no se puede deshacer." />
    )
  }
  const titles = { move: "Mover sesión", duplicate: "Duplicar sesión" } as const

  return (
    <Dialog title={titles[dlg.kind]} onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={busy || !date || (dlg.kind === "move" && date === s.date && time === (s.scheduledTime ?? ""))} onClick={() => void submit()}>{dlg.kind === "move" ? "Mover" : "Duplicar"}</Button>
        </>
      }>
      <p><b>{name}</b> · {athleteName} · {dayTitle(s.date)}</p>
      <>
          <label className="cal-field"><span className="cal-h3">{dlg.kind === "move" ? "Nueva fecha" : "Fecha de la copia"}</span><input data-autofocus type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="cal-field"><span className="cal-h3">Hora <span className="cal-muted">(opcional)</span></span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
          {dlg.kind === "move" && shared && <p className="cal-note">Se moverá también para los otros {s.athleteCount - 1} {s.athleteCount === 2 ? "atleta" : "atletas"} de la sesión.</p>}
          {dlg.kind === "duplicate" && <p className="cal-muted">La copia lleva el contenido de esta sesión (con sus cambios), solo para {athleteName}.</p>}
      </>
    </Dialog>
  )
}
