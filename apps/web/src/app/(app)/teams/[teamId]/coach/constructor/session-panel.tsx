"use client"

// Panel lateral (V20): editar una sesión del plan o agregar una. Resistencia se edita aquí (editor manual);
// fuerza se abre en su editor de siempre. Guardar usa `routines.updateContent` (con expectedUpdatedAt).

import { Button, Card } from "@/components/coach-ui"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import type { EnduranceContent } from "@atleta/db/schema"
import type { LoadModel } from "@atleta/endurance"
import { XIcon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { EnduranceEditor } from "./endurance-editor"
import { contentTotals, emptyContent, isEnduranceDiscipline, validateContent, type EnduranceDiscipline } from "./endurance-logic"
import {
  DISCIPLINE_NAMES, WEEKDAYS, describeError, formatLoad, formatMinutes, loadUnit, routineUses, sessionLoad, weekdayLong, type Discipline, type PlanWeek, type PlanWorkout,
} from "./logic"

export function SessionPanel({ teamId, schedule, weeks, at, model, zoneCount, busy, onClose, onMove, onRemove }: {
  teamId: string
  schedule: PlanWeek[]
  weeks: number
  at: { week: number; weekday: number; workout: PlanWorkout }
  model: LoadModel | null
  zoneCount: number
  busy: boolean
  onClose: () => void
  onMove: (to: { week: number; weekday: number }) => void
  onRemove: () => void
}) {
  const { workout } = at
  const routineId = workout.routineId
  const utils = trpc.useUtils()
  const routineQ = trpc.routines.get.useQuery({ id: routineId ?? "" }, { enabled: !!routineId })
  const save = trpc.routines.updateContent.useMutation()
  const r = routineQ.data
  const discipline = (r?.discipline ?? workout.discipline) as Discipline | null
  const endurance = r?.endurance ?? null

  const [name, setName] = useState("")
  const [draft, setDraft] = useState<EnduranceContent | null>(null)
  const [dest, setDest] = useState({ week: at.week, weekday: at.weekday })
  const [saved, setSaved] = useState(false)

  // Carga el borrador al llegar la rutina (o al cambiar de sesión / versión guardada)
  const version = r?.updatedAt ? String(r.updatedAt) : ""
  useEffect(() => {
    if (!r) return
    setName(r.name)
    setDraft(endurance ? structuredClone(endurance) : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r?.id, version])
  useEffect(() => { setDest({ week: at.week, weekday: at.weekday }); setSaved(false); save.reset() }, [at.week, at.weekday, workout.workoutId]) // eslint-disable-line react-hooks/exhaustive-deps

  const validation = useMemo(() => (draft ? validateContent(draft) : null), [draft])
  const dirty = !!r && (name !== r.name || (draft !== null && JSON.stringify(draft) !== JSON.stringify(endurance)))
  const uses = routineId ? routineUses(schedule, routineId) : 0
  const preview = useMemo(() => {
    if (!draft || !validation?.ok) return null
    const t = contentTotals(draft)
    const l = sessionLoad({ ...workout, estimate: t.estimate }, model)
    return { totals: t, load: l }
  }, [draft, validation, workout, model])

  const unit = loadUnit(model)
  const canSave = !!r && dirty && name.trim() !== "" && (!draft || validation?.ok === true) && !save.isPending

  const doSave = () => {
    if (!r || !canSave) return
    save.mutate(
      { id: r.id, name: name.trim(), content: draft && validation?.ok ? validation.content : (r.content as never), expectedUpdatedAt: String(r.updatedAt) },
      {
        onSuccess: () => {
          setSaved(true)
          void utils.routines.get.invalidate({ id: r.id })
          void utils.plans.get.invalidate()
          void utils.routines.list.invalidate({ teamId })
        },
      },
    )
  }

  return (
    <Card className="cons-panel" aria-label="Editar sesión">
      <div className="cons-panel-head">
        <div>
          <p className="cons-eyebrow">{discipline ? DISCIPLINE_NAMES[discipline] : "Sesión"} · Semana {at.week} · {weekdayLong(at.weekday)}</p>
          <h2 className="cons-panel-title">{workout.routineName ?? "Sin rutina"}</h2>
        </div>
        <button type="button" className="cons-ico" aria-label="Cerrar panel" onClick={onClose}><XIcon aria-hidden /></button>
      </div>

      {!routineId ? (
        <p className="cons-muted">La rutina de este hueco ya no existe. Quita el hueco o agrega otra sesión.</p>
      ) : routineQ.isLoading ? (
        <p className="cons-muted" role="status">Cargando sesión…</p>
      ) : routineQ.isError ? (
        <div role="alert" className="cons-err">
          No se pudo cargar la sesión. <Button variant="secondary" onClick={() => void routineQ.refetch()}>Reintentar</Button>
        </div>
      ) : (
        <>
          <label className="cons-field">
            <span>Nombre</span>
            <input type="text" value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setSaved(false) }} />
          </label>

          {draft && isEnduranceDiscipline(discipline) ? (
            <EnduranceEditor content={draft} onChange={(c) => { setDraft(c); setSaved(false) }} zoneCount={zoneCount} validation={validation!} disabled={save.isPending} />
          ) : (
            <div className="cons-box">
              <p className="cons-muted">Las sesiones de fuerza se editan en su editor completo (ejercicios, series y pesos).</p>
              {routineId && <Button variant="secondary" href={`/teams/${teamId}/plantillas/${routineId}`}>Abrir editor de fuerza</Button>}
            </div>
          )}

          {preview && (
            <p className="cons-load" aria-live="polite">
              Carga informativa:{" "}
              <b>
                {preview.load.kind === "eco" ? `${formatLoad(preview.load.value, "eco")}${preview.load.estimated ? " (aprox.)" : ""}` : formatMinutes(preview.totals.durationSeconds / 60)}
              </b>
              {unit === "min" && " · sin modelo de ECOs: se muestran minutos"}
            </p>
          )}

          {uses > 1 && (
            <p className="cons-note">Esta sesión aparece {uses} veces en el plan: el cambio aplica a todas. Lo ya asignado a atletas no cambia.</p>
          )}

          {save.isError && (
            <p className="cons-err" role="alert">
              {describeError(save.error).message}
              {describeError(save.error).code === "CONFLICT" && <> <Button variant="secondary" onClick={() => { void routineQ.refetch(); save.reset() }}>Recargar</Button></>}
            </p>
          )}
          <div className="cons-row">
            <Button disabled={!canSave} onClick={doSave}>{save.isPending ? "Guardando…" : "Guardar sesión"}</Button>
            {saved && !dirty && <span className="cons-ok" role="status">Guardado</span>}
          </div>
        </>
      )}

      <div className="cons-sep" />
      <h3 className="cons-h3">Ubicación en el plan</h3>
      <div className="cons-grid">
        <label className="cons-field">
          <span>Semana</span>
          <select value={dest.week} disabled={busy} onChange={(e) => setDest((d) => ({ ...d, week: Number(e.target.value) }))}>
            {Array.from({ length: weeks }, (_, i) => i + 1).map((w) => <option key={w} value={w}>Semana {w}</option>)}
          </select>
        </label>
        <label className="cons-field">
          <span>Día</span>
          <select value={dest.weekday} disabled={busy} onChange={(e) => setDest((d) => ({ ...d, weekday: Number(e.target.value) }))}>
            {WEEKDAYS.map((d) => <option key={d.n} value={d.n}>{d.long}</option>)}
          </select>
        </label>
      </div>
      <div className="cons-row">
        <Button variant="secondary" disabled={busy || !routineId || (dest.week === at.week && dest.weekday === at.weekday)} onClick={() => onMove(dest)}>Mover</Button>
        <Button variant="secondary" disabled={busy} onClick={onRemove}>Quitar del plan</Button>
      </div>
    </Card>
  )
}

// ---------- Agregar sesión ----------

export function AddPanel({ teamId, week, weekday, busy, onClose, onPick }: {
  teamId: string
  week: number
  weekday: number
  busy: boolean
  onClose: () => void
  /** `routineId` de una rutina existente. */
  onPick: (routineId: string) => void
}) {
  const endurance = useFeature("endurance")
  const routinesQ = trpc.routines.list.useQuery({ teamId, category: "training" })
  const create = trpc.routines.create.useMutation()
  const utils = trpc.useUtils()
  const [query, setQuery] = useState("")
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (routinesQ.data ?? []).filter((r) => !q || r.name.toLowerCase().includes(q))
  }, [routinesQ.data, query])

  const createBlank = (d: EnduranceDiscipline) =>
    create.mutate(
      { teamId, name: `Nueva sesión de ${DISCIPLINE_NAMES[d].toLowerCase()}`, category: "training", discipline: d, content: emptyContent(d) },
      { onSuccess: (r) => { void utils.routines.list.invalidate({ teamId }); onPick(r.id) } },
    )

  return (
    <Card className="cons-panel" aria-label="Agregar sesión">
      <div className="cons-panel-head">
        <div>
          <p className="cons-eyebrow">Semana {week} · {weekdayLong(weekday)}</p>
          <h2 className="cons-panel-title">Agregar sesión</h2>
        </div>
        <button type="button" className="cons-ico" aria-label="Cerrar panel" onClick={onClose}><XIcon aria-hidden /></button>
      </div>

      {endurance && (
        <div>
          <h3 className="cons-h3">Desde cero</h3>
          <div className="cons-row">
            {(["swim", "bike", "run"] as const).map((d) => (
              <Button variant="secondary" key={d} disabled={busy || create.isPending} onClick={() => createBlank(d)}>{DISCIPLINE_NAMES[d]}</Button>
            ))}
          </div>
          {create.isError && <p className="cons-err" role="alert">{describeError(create.error).message}</p>}
        </div>
      )}

      <h3 className="cons-h3">Desde una plantilla de sesión</h3>
      <input className="cons-search" type="search" placeholder="Buscar por nombre" aria-label="Buscar sesiones" value={query} onChange={(e) => setQuery(e.target.value)} />
      {routinesQ.isLoading ? (
        <p className="cons-muted" role="status">Cargando sesiones…</p>
      ) : routinesQ.isError ? (
        <div role="alert" className="cons-err">No se pudieron cargar las sesiones. <Button variant="secondary" onClick={() => void routinesQ.refetch()}>Reintentar</Button></div>
      ) : shown.length === 0 ? (
        <p className="cons-muted">{(routinesQ.data ?? []).length === 0 ? "Aún no hay sesiones guardadas. Crea una desde cero." : "Sin resultados."}</p>
      ) : (
        <ul className="cons-pick" aria-label="Sesiones disponibles">
          {shown.map((r) => {
            const minutes = r.estimate ? r.estimate.durationSeconds / 60 : null
            return (
              <li key={r.id}>
                <button type="button" disabled={busy} onClick={() => onPick(r.id)}>
                  <span className={`cons-dot cons-d-${r.discipline}`} aria-hidden />
                  <span className="cons-pick-main"><b>{r.name}</b><small>{DISCIPLINE_NAMES[r.discipline as Discipline]}{minutes ? ` · ${formatMinutes(minutes)}` : ""}</small></span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
