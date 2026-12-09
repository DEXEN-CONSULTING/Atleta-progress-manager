"use client"

// Diálogos de las piezas del equipo: guardar un paso o bloque como pieza y renombrar una pieza.

import { Button } from "@/components/coach-ui/button"
import { Modal } from "@/components/coach-ui/sheet"
import { useState } from "react"
import { PIECE_GROUPS, type PieceGroup } from "./step-logic"

const NAME_MAX = 80
const GROUPS = PIECE_GROUPS.filter((g): g is { key: PieceGroup; label: string } => g.key !== "all")

export function PieceNameDialog({ title, initialName, initialGroup, busy, confirmLabel, onSubmit, onClose }: {
  title: string
  initialName: string
  /** Si se pasa, también se elige el grupo (al guardar); al renombrar no. */
  initialGroup?: PieceGroup
  busy: boolean
  confirmLabel: string
  onSubmit: (name: string, group: PieceGroup) => void
  onClose: () => void
}) {
  const [name, setName] = useState(initialName)
  const [group, setGroup] = useState<PieceGroup>(initialGroup ?? "main")
  const valid = name.trim().length > 0
  const submit = () => { if (valid && !busy) onSubmit(name.trim(), group) }
  return (
    <Modal title={title} className="we-piece-dlg" onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button disabled={!valid || busy} onClick={submit}>{busy ? "Guardando…" : confirmLabel}</Button></>}>
      <label className="we-field">
        <span>Nombre</span>
        <input value={name} maxLength={NAME_MAX} data-autofocus placeholder="Ej. 6 × 400 m umbral" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit() }} />
      </label>
      {initialGroup && (
        <div className="we-field">
          <span id="we-piece-group">Dónde aparece</span>
          <div className="we-chips" role="group" aria-labelledby="we-piece-group">
            {GROUPS.map((g) => <button key={g.key} type="button" className="we-chip" aria-pressed={group === g.key} onClick={() => setGroup(g.key)}>{g.label}</button>)}
          </div>
        </div>
      )}
      <p className="we-piece-note">La pieza es una copia: la verán todos los coaches del equipo y cambiarla después no modifica los entrenamientos donde ya la usaste.</p>
    </Modal>
  )
}
