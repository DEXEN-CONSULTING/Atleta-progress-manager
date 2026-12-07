"use client"

// Nueva temporada (T4.4): crea una temporada activa para un atleta con `seasons.create`. Las fases y competencias
// se agregan después; para partir de una estructura completa está "Aplicar plantilla".

import { Button, useUnsavedGuard } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { useMemo, useState } from "react"
import { Dialog } from "./plantilla-dialogs"
import { addDays } from "./logic"
import { describeTemplateError } from "./plantilla-logic"
import "./plantilla.css"

const SEASON_WEEKS = 20

export function NuevaTemporadaButton({ teamId, variant = "primary" }: { teamId: string; variant?: "primary" | "secondary" }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>Nueva temporada</Button>
      {open && <NuevaTemporadaDialog teamId={teamId} onClose={() => setOpen(false)} />}
    </>
  )
}

function NuevaTemporadaDialog({ teamId, onClose }: { teamId: string; onClose: () => void }) {
  const membersQ = trpc.teams.members.useQuery({ teamId })
  const create = trpc.seasons.create.useMutation()
  const utils = trpc.useUtils()
  const athletes = useMemo(() => (membersQ.data ?? []).filter((m) => m.role === "athlete" || m.selfAthlete), [membersQ.data])
  const [athleteId, setAthleteId] = useState("")
  const [name, setName] = useState("")
  const [start, setStart] = useState(() => new Date().toISOString().slice(0, 10))
  const [end, setEnd] = useState(() => addDays(new Date().toISOString().slice(0, 10), SEASON_WEEKS * 7))
  const [error, setError] = useState<string | null>(null)
  const chosen = athleteId || athletes[0]?.userId || ""
  const valid = !!chosen && name.trim().length > 0 && !!start && !!end && end >= start

  const dirty = name.trim().length > 0
  const save = async (): Promise<boolean> => {
    setError(null)
    try {
      await create.mutateAsync({ teamId, athleteId: chosen, name: name.trim(), startDate: start, endDate: end, status: "active", phases: [] })
      await Promise.all([utils.seasons.list.invalidate(), utils.seasons.get.invalidate()])
      onClose()
      return true
    } catch (e) {
      setError(describeTemplateError(e))
      return false
    }
  }
  const { guard, node: guardNode } = useUnsavedGuard(dirty, { label: name.trim() || "la nueva temporada", onSave: save, canSave: valid })

  return (
    <Dialog label="Nueva temporada" onClose={() => guard(onClose)}
      footer={<><Button variant="secondary" onClick={() => guard(onClose)}>Cancelar</Button><Button disabled={!valid || create.isPending} onClick={() => void save()}>{create.isPending ? "Creando…" : "Crear temporada"}</Button></>}>
      {guardNode}
      <p className="apl-muted">Crea la temporada de un atleta. Después puedes agregar fases y competencias desde su vista.</p>
      <div className="tpl-field">
        <label className="apl-lbl" htmlFor="nt-athlete">Atleta</label>
        <select id="nt-athlete" className="tpl-input" value={chosen} onChange={(e) => setAthleteId(e.target.value)} disabled={membersQ.isLoading}>
          {athletes.map((m) => <option key={m.userId} value={m.userId}>{m.userName}</option>)}
        </select>
        {!membersQ.isLoading && athletes.length === 0 && <p className="apl-err" role="alert">Aún no hay atletas en el equipo.</p>}
      </div>
      <div className="tpl-field">
        <label className="apl-lbl" htmlFor="nt-name">Nombre</label>
        <input id="nt-name" className="tpl-input" value={name} maxLength={120} placeholder="Ej. Temporada 2027" onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="tpl-row">
        <div className="tpl-field">
          <label className="apl-lbl" htmlFor="nt-start">Inicio</label>
          <input id="nt-start" type="date" className="tpl-input" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div className="tpl-field">
          <label className="apl-lbl" htmlFor="nt-end">Fin</label>
          <input id="nt-end" type="date" className="tpl-input" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      {end < start && <p className="apl-err" role="alert">La temporada no puede terminar antes de empezar.</p>}
      {error && <p className="apl-err" role="alert">{error}</p>}
    </Dialog>
  )
}
