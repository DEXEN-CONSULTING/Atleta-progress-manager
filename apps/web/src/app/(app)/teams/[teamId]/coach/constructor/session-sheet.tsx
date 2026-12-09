"use client"

// Hoja de sesión del constructor (reglas-ui §9.7): una sola hoja superpuesta de 640 px con tres modos
// que se reemplazan dentro de la misma hoja (sin cerrar y abrir):
//  - edit: editar la sesión con el editor unificado en modo compacto (docs/diseno/editor-entrenamientos.md §7;
//    guardado explícito con routines.updateContent + expectedUpdatedAt). Los
//    cambios sin guardar pasan por useUnsavedGuard al cerrar (✕, Esc, scrim, Atrás) o al salir.
//  - add: agregar una sesión desde cero o desde tus entrenamientos; al elegir pasa a modo edit.
//  - weeks: elegir una plantilla de semana de la biblioteca para insertarla.

import { routineEditHref } from "@/lib/workout-routes"
import { Button, InlineTitle, Sheet, useUnsavedGuard } from "@/components/coach-ui"
import { zoneColorVar, type ZoneCount } from "@/components/coach-ui/logic"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import type { EnduranceContent } from "@atleta/db/schema"
import { ZONE_COUNTS, type LoadModel } from "@atleta/endurance"
import { CheckIcon, ExternalLinkIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react"
import Link from "next/link"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { EnduranceWorkspace } from "@/components/workout-editor/endurance-workspace"
import { contentTotals, emptyContent, isEnduranceDiscipline, validateContent, type EnduranceDiscipline } from "./endurance-logic"
import {
  DISCIPLINE_NAMES, WEEKDAYS, describeError, findWorkout, formatHM, formatLoad, routineUses, sessionLoad, weekdayLong,
  type Discipline, type PlanWeek,
} from "./logic"

export type SheetState =
  | { mode: "edit"; workoutId: string; selectName?: boolean }
  | { mode: "add"; week: number; weekday: number }
  | { mode: "weeks"; target: number; fill: boolean }
  | null

const zoneVar = (count: number, z: number) => zoneColorVar((ZONE_COUNTS.includes(count as ZoneCount) ? count : 5) as ZoneCount, Math.min(z, count))
const discVar = (d: Discipline) => `var(--cu-${d})`

type Props = {
  teamId: string
  planId: string
  state: NonNullable<SheetState>
  onState: (s: SheetState) => void
  onClose: () => void
  schedule: PlanWeek[]
  weeks: number
  isMeso: boolean
  model: LoadModel | null
  zoneCount: number
  readOnly: boolean
  busy: boolean
  /** Agrega la rutina al día y devuelve el id del hueco nuevo (o null si falló). */
  onPickRoutine: (week: number, weekday: number, routineId: string) => Promise<string | null>
  /** Mueve el hueco; devuelve el id del hueco en su nuevo lugar (o null). */
  onMove: (workoutId: string, to: { week: number; weekday: number }) => Promise<string | null>
  /** Pide confirmación y quita el hueco; true si se quitó. */
  onRemove: (workoutId: string) => Promise<boolean>
  /** Inserta la plantilla de semana; true si se insertó. */
  onPickWeek: (templatePlanId: string) => Promise<boolean>
}

export function SessionSheet(p: Props) {
  const { state } = p
  const found = state.mode === "edit" ? findWorkout(p.schedule, state.workoutId) : null
  const routineId = found?.workout.routineId ?? null
  const utils = trpc.useUtils()
  const routineQ = trpc.routines.get.useQuery({ id: routineId ?? "" }, { enabled: !!routineId })
  const save = trpc.routines.updateContent.useMutation()
  const r = routineId ? routineQ.data : undefined
  const endurance = r?.endurance ?? null

  // Borrador (modo edit)
  const [name, setName] = useState("")
  const [draft, setDraft] = useState<EnduranceContent | null>(null)
  const [saved, setSaved] = useState(false)
  const version = r?.updatedAt ? String(r.updatedAt) : ""
  useEffect(() => {
    if (!r) return
    setName(r.name)
    setDraft(endurance ? structuredClone(endurance) : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r?.id, version])

  const validation = useMemo(() => (draft ? validateContent(draft) : null), [draft])
  const dirty = !!r && !p.readOnly && (name !== r.name || (draft !== null && JSON.stringify(draft) !== JSON.stringify(endurance)))
  const valid = name.trim() !== "" && (!draft || validation?.ok === true)
  const canSave = !!r && dirty && valid && !save.isPending

  const doSave = async (): Promise<boolean> => {
    if (!r || !dirty || !valid) return false
    try {
      await save.mutateAsync({ id: r.id, name: name.trim(), content: draft && validation?.ok ? validation.content : (r.content as never), expectedUpdatedAt: String(r.updatedAt) })
      setSaved(true)
      await Promise.all([utils.routines.get.invalidate({ id: r.id }), utils.plans.get.invalidate(), utils.routines.list.invalidate({ teamId: p.teamId })])
      return true
    } catch {
      return false
    }
  }

  const { guard, node } = useUnsavedGuard(dirty, { label: r?.name ?? name, onSave: doSave, canSave: valid })

  // Ctrl/⌘+S guarda
  useEffect(() => {
    if (state.mode !== "edit") return
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (canSave) void doSave() }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const close = () => guard(p.onClose)

  // ── Cabecera, cuerpo y pie según el modo ──
  let title: string
  let heading: ReactNode
  let body: ReactNode
  let footer: ReactNode

  if (state.mode === "edit") {
    const discipline = (r?.discipline ?? found?.workout.discipline ?? null) as Discipline | null
    title = r?.name ?? found?.workout.routineName ?? "Sesión"
    heading = (
      <>
        <p className="cons-eyebrow">
          {discipline && <span className="cons-dot" style={{ background: discVar(discipline) }} aria-hidden />}
          {discipline ? DISCIPLINE_NAMES[discipline] : "Sesión"}
          {found && <> · {p.isMeso ? `Semana ${found.week} · ` : ""}{weekdayLong(found.weekday)}</>}
        </p>
        {r ? (
          <InlineTitle key={`${r.id}-${version}`} value={name} label="Nombre de la sesión" small autoSelect={state.selectName}
            disabled={p.readOnly || save.isPending} onSave={(v) => { setName(v); setSaved(false) }} />
        ) : (
          <h2 className="cu-sh-title">{title}</h2>
        )}
      </>
    )
    body = !found ? (
      <p className="cons-muted">Esta sesión ya no está en el plan.</p>
    ) : !routineId ? (
      <p className="cons-muted">El entrenamiento de este hueco ya no existe o no tienes acceso. Quítalo del plan o agrega otro.</p>
    ) : routineQ.isLoading ? (
      <p className="cons-muted" role="status">Cargando sesión…</p>
    ) : routineQ.isError || !r ? (
      <div role="alert" className="cons-err">No se pudo cargar la sesión. <Button variant="secondary" className="cu-btn-sm" onClick={() => void routineQ.refetch()}>Reintentar</Button></div>
    ) : (
      <EditBody {...p} at={found} teamId={p.teamId} routineId={routineId} discipline={discipline} draft={draft}
        validation={validation} disabled={p.readOnly || save.isPending}
        onDraft={(c) => { setDraft(c); setSaved(false) }}
        saveError={save.isError ? describeError(save.error) : null}
        onReload={() => { void routineQ.refetch(); save.reset() }} />
    )
    footer = (
      <div className="cons-sh-foot">
        {!p.readOnly && found && (
          <Button variant="danger-ghost" className="cu-btn-sm" disabled={p.busy}
            onClick={() => void p.onRemove(found.workout.workoutId).then((ok) => { if (ok) p.onClose() })}>
            <Trash2Icon aria-hidden />Quitar del plan
          </Button>
        )}
        {routineId && r && (
          <Link className="cons-full" href={routineEditHref(p.teamId, routineId)}>Abrir en el editor completo<ExternalLinkIcon aria-hidden /></Link>
        )}
        <span className="cons-spacer" />
        {!p.readOnly && r && (
          <span className="cons-saved" aria-live="polite">
            {dirty ? <><span className="cons-ddot" aria-hidden />Sin guardar</> : saved ? <><CheckIcon aria-hidden />Guardado</> : null}
          </span>
        )}
        <Button variant="secondary" className="cu-btn-sm" onClick={close}>Cerrar</Button>
        {!p.readOnly && r && <Button className="cu-btn-sm" disabled={!canSave} onClick={() => void doSave()}>{save.isPending ? "Guardando…" : "Guardar"}</Button>}
      </div>
    )
  } else if (state.mode === "add") {
    title = "Agregar sesión"
    heading = (
      <>
        <p className="cons-eyebrow">{p.isMeso ? `Semana ${state.week} · ` : ""}{weekdayLong(state.weekday)}</p>
        <h2 className="cu-sh-title cons-sh-title">Agregar sesión</h2>
      </>
    )
    body = (
      <AddBody teamId={p.teamId} busy={p.busy}
        onPick={async (routineId, fresh) => {
          const id = await p.onPickRoutine(state.week, state.weekday, routineId)
          if (id) p.onState({ mode: "edit", workoutId: id, selectName: fresh })
        }} />
    )
    footer = <div className="cons-sh-foot"><span className="cons-spacer" /><Button variant="secondary" className="cu-btn-sm" onClick={close}>Cerrar</Button></div>
  } else {
    title = "Insertar semana desde la biblioteca"
    heading = (
      <>
        <p className="cons-eyebrow">{state.fill ? `Se usará en la semana ${state.target} (está vacía)` : `Se insertará como semana ${state.target}`}</p>
        <h2 className="cu-sh-title cons-sh-title">Plantillas de semana</h2>
      </>
    )
    body = <WeekLibraryBody teamId={p.teamId} planId={p.planId} busy={p.busy} onPick={(id) => void p.onPickWeek(id).then((ok) => { if (ok) p.onClose() })} />
    footer = <div className="cons-sh-foot"><span className="cons-spacer" /><Button variant="secondary" className="cu-btn-sm" onClick={close}>Cerrar</Button></div>
  }

  return (
    <>
      <Sheet title={title} heading={heading} width={640} onClose={close} footer={footer}>
        {body}
      </Sheet>
      {node}
    </>
  )
}

// ── Modo edit ────────────────────────────────────────────────────────────────

function EditBody({ teamId, schedule, weeks, isMeso, model, zoneCount, readOnly, busy, at, routineId, discipline, draft, validation, disabled, onDraft, onMove, onState, saveError, onReload }: Props & {
  at: NonNullable<ReturnType<typeof findWorkout>>
  routineId: string
  discipline: Discipline | null
  draft: EnduranceContent | null
  validation: ReturnType<typeof validateContent> | null
  disabled: boolean
  onDraft: (c: EnduranceContent) => void
  saveError: { code: string; message: string } | null
  onReload: () => void
}) {
  const [dest, setDest] = useState({ week: at.week, weekday: at.weekday })
  useEffect(() => { setDest({ week: at.week, weekday: at.weekday }) }, [at.week, at.weekday, at.workout.workoutId])
  const uses = routineUses(schedule, routineId)
  const preview = useMemo(() => {
    if (!draft || !validation?.ok) return null
    const t = contentTotals(draft)
    return { totals: t, load: sessionLoad({ ...at.workout, estimate: t.estimate }, model) }
  }, [draft, validation, at.workout, model])
  const zoneTotal = preview ? Object.values(preview.totals.estimate.byZone).reduce((a, z) => a + (z?.seconds ?? 0), 0) : 0

  return (
    <>
      {uses > 1 && (
        <p className="cons-note-box">Este entrenamiento aparece <b>{uses} veces</b> en el plan: el cambio aplica a todas.</p>
      )}

      <section className="cons-sh-sec">
        <h3 className="cons-sec-h">Pasos</h3>
        <p className="cons-edit-note">Lo ya aplicado a atletas no cambia.</p>
        {draft && isEnduranceDiscipline(discipline) && validation ? (
          <div className="we-scope" data-disc={discipline}>
            <EnduranceWorkspace compact teamId={teamId} content={draft} onChange={onDraft} zoneCount={zoneCount} readOnly={disabled} issues={validation.ok ? [] : validation.issues} />
          </div>
        ) : (
          <div className="cons-note-box cons-strength">
            <span>Las sesiones de fuerza se editan en su editor completo (ejercicios, series y pesos).</span>
            <Button variant="secondary" className="cu-btn-sm" href={routineEditHref(teamId, routineId)}>Abrir editor de fuerza<ExternalLinkIcon aria-hidden /></Button>
          </div>
        )}
      </section>

      {preview && (
        <section className="cons-sh-sec">
          <h3 className="cons-sec-h">Carga estimada</h3>
          <div className="cons-load" aria-live="polite">
            <span>
              {formatHM(preview.totals.durationSeconds / 60)}
              {preview.load.kind === "eco" && <> · <b>{formatLoad(preview.load.value, "eco")}</b>{preview.load.estimated ? " (aprox.)" : ""}</>}
              {preview.load.kind === "minutes" && preview.load.estimated ? " (aprox.)" : ""}
            </span>
            {zoneTotal > 0 && (
              <span className="cons-zbar is-mini" aria-hidden>
                {Object.entries(preview.totals.estimate.byZone).filter(([, z]) => (z?.seconds ?? 0) > 0).map(([zone, z]) => (
                  <span key={zone} style={{ flex: `${z!.seconds} 1 0`, background: zoneVar(zoneCount, Number(zone)) }} />
                ))}
              </span>
            )}
          </div>
        </section>
      )}

      {saveError && (
        <p className="cons-err" role="alert">
          {saveError.code === "CONFLICT" ? "La sesión cambió desde que la abriste." : saveError.message}
          {saveError.code === "CONFLICT" && <Button variant="secondary" className="cu-btn-sm" onClick={onReload}>Recargar</Button>}
        </p>
      )}

      {!readOnly && (
        <section className="cons-sh-sec">
          <h3 className="cons-sec-h">Ubicación</h3>
          <div className="cons-move">
            {isMeso && (
              <label className="cons-field">
                <span>Semana</span>
                <select value={dest.week} disabled={busy} onChange={(e) => setDest((d) => ({ ...d, week: Number(e.target.value) }))}>
                  {Array.from({ length: weeks }, (_, i) => i + 1).map((w) => <option key={w} value={w}>Semana {w}</option>)}
                </select>
              </label>
            )}
            <label className="cons-field">
              <span>Día</span>
              <select value={dest.weekday} disabled={busy} onChange={(e) => setDest((d) => ({ ...d, weekday: Number(e.target.value) }))}>
                {WEEKDAYS.map((d) => <option key={d.n} value={d.n}>{d.long}</option>)}
              </select>
            </label>
            <Button variant="secondary" className="cu-btn-sm" disabled={busy || (dest.week === at.week && dest.weekday === at.weekday)}
              onClick={() => void onMove(at.workout.workoutId, dest).then((id) => { if (id) onState({ mode: "edit", workoutId: id }) })}>
              Mover aquí
            </Button>
          </div>
        </section>
      )}
    </>
  )
}

// ── Modo add ─────────────────────────────────────────────────────────────────

function AddBody({ teamId, busy, onPick }: { teamId: string; busy: boolean; onPick: (routineId: string, fresh: boolean) => Promise<void> }) {
  const endurance = useFeature("endurance")
  const routinesQ = trpc.routines.list.useQuery({ teamId, category: "training" })
  const create = trpc.routines.create.useMutation()
  const utils = trpc.useUtils()
  const [query, setQuery] = useState("")
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (routinesQ.data ?? []).filter((r) => !q || r.name.toLowerCase().includes(q))
  }, [routinesQ.data, query])

  const createBlank = (d: Discipline) =>
    create.mutate(
      d === "strength"
        ? { teamId, name: "Nueva sesión de fuerza", category: "training", discipline: "strength" }
        : { teamId, name: `Nueva sesión de ${DISCIPLINE_NAMES[d].toLowerCase()}`, category: "training", discipline: d, content: emptyContent(d as EnduranceDiscipline) },
      { onSuccess: (r) => { void utils.routines.list.invalidate({ teamId }); void onPick(r.id, true) } },
    )
  const blanks: Discipline[] = endurance ? ["swim", "bike", "run", "strength"] : ["strength"]

  return (
    <>
      <section className="cons-sh-sec">
        <h3 className="cons-sec-h">Desde cero</h3>
        <div className="cons-disc-grid">
          {blanks.map((d) => (
            <button key={d} type="button" className="cons-disc-btn" disabled={busy || create.isPending} onClick={() => createBlank(d)}>
              <span className="cons-dot" style={{ background: discVar(d) }} aria-hidden />{DISCIPLINE_NAMES[d]}
            </button>
          ))}
        </div>
        {create.isError && <p className="cons-err" role="alert">{describeError(create.error).message}</p>}
      </section>

      <section className="cons-sh-sec">
        <h3 className="cons-sec-h">Desde tus entrenamientos</h3>
        <label className="cu-search">
          <SearchIcon aria-hidden />
          <input type="search" data-autofocus placeholder="Buscar por nombre" aria-label="Buscar entrenamientos" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {routinesQ.isLoading ? (
          <p className="cons-muted" role="status">Cargando entrenamientos…</p>
        ) : routinesQ.isError ? (
          <div role="alert" className="cons-err">No se pudieron cargar los entrenamientos. <Button variant="secondary" className="cu-btn-sm" onClick={() => void routinesQ.refetch()}>Reintentar</Button></div>
        ) : shown.length === 0 ? (
          <p className="cons-muted">{(routinesQ.data ?? []).length === 0 ? "Aún no hay entrenamientos guardados. Crea uno desde cero." : "Sin resultados."}</p>
        ) : (
          <ul className="cons-pick" aria-label="Entrenamientos disponibles">
            {shown.map((r) => {
              const minutes = r.estimate ? r.estimate.durationSeconds / 60 : null
              const d = r.discipline as Discipline
              return (
                <li key={r.id}>
                  <button type="button" disabled={busy} onClick={() => void onPick(r.id, false)}>
                    <span className="cons-dot" style={{ background: discVar(d) }} aria-hidden />
                    <span className="cons-pick-main"><b>{r.name}</b><small>{DISCIPLINE_NAMES[d]}{minutes ? ` · ${formatHM(minutes)}` : ""}</small></span>
                    <PlusIcon className="cons-pick-plus" aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}

// ── Modo weeks: plantillas de semana ─────────────────────────────────────────

function WeekLibraryBody({ teamId, planId, busy, onPick }: { teamId: string; planId: string; busy: boolean; onPick: (id: string) => void }) {
  const libQ = trpc.plans.library.useQuery({ teamId, kind: "week" })
  const list = (libQ.data?.plans ?? []).filter((x) => x.planId !== planId && x.workoutCount > 0)
  if (libQ.isLoading) return <p className="cons-muted" role="status">Cargando plantillas…</p>
  if (libQ.isError) return <div role="alert" className="cons-err">No se pudieron cargar las plantillas. <Button variant="secondary" className="cu-btn-sm" onClick={() => void libQ.refetch()}>Reintentar</Button></div>
  if (list.length === 0) {
    return <p className="cons-muted">Aún no tienes plantillas de semana con sesiones. Crea una desde el menú ⋯ de una semana › Guardar como plantilla de semana.</p>
  }
  return (
    <ul className="cons-pick cons-pick-weeks" aria-label="Plantillas de semana">
      {list.map((x) => (
        <li key={x.planId}>
          <button type="button" disabled={busy} onClick={() => onPick(x.planId)}>
            <span className="cons-pick-main">
              <b>{x.name}</b>
              <small>
                {x.workoutCount} {x.workoutCount === 1 ? "sesión" : "sesiones"}
                {(x.disciplines ?? []).length > 0 && <> · {(x.disciplines ?? []).map((d) => DISCIPLINE_NAMES[d as Discipline]).join(", ")}</>}
              </small>
            </span>
            <PlusIcon className="cons-pick-plus" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}
