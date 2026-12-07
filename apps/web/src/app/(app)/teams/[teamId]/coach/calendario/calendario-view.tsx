"use client"

// Calendario del equipo: atletas × 7 días. Vista compacta (cada sesión es una tira de color), foco por atletas y por día,
// asignar desde las celdas vacías, cajón de detalle y mover por arrastre. Estado compartible en la URL.
// Datos: `sessions.teamRange` (una consulta por semana, la vecina se precarga); mover y eliminar son optimistas.

import { Button, Card, Reveal, Skeleton, StatusMark } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { trpc } from "@/lib/trpc/client"
import { addDays } from "@/lib/week"
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CopyIcon, EyeIcon, MoveRightIcon, PlusIcon, Trash2Icon, UsersIcon, XIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AssignDrawer, type AssignTarget } from "./assign-drawer"
import { AthletePicker } from "./athlete-picker"
import {
  calQuery, canMove, cellSessions, DAY_LETTERS, DISCIPLINE_NAME, dayColumns, dayTitle, localToday, parseCalState, rowSize, sessionLabel, STATUS_TEXT, timeText, visibleAthletes, weekDays, weekLabel,
  type CalAthlete, type CalData, type CalSession, type CalState,
} from "./logic"
import { Dialog } from "./modal"
import { SessionDrawer } from "./session-drawer"
import { markOf } from "./session-bits"
import { useCalendarActions } from "./use-actions"
import "./calendario.css"

type Dlg = { kind: "move" | "duplicate" | "delete"; session: CalSession }
const MAX_CHIPS = 3
type Toast = { text: string; error: boolean }

export function CalendarioView({ teamId }: { teamId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const [today] = useState(() => localToday())
  const state = useMemo(() => parseCalState((k) => sp.get(k), today), [sp, today])
  const days = useMemo(() => weekDays(state.from), [state.from])
  const to = days[6]!
  const utils = trpc.useUtils()
  const actions = useCalendarActions({ teamId, from: state.from, today })

  const q = trpc.sessions.teamRange.useQuery({ teamId, from: state.from, to, localDate: today }, { staleTime: 30_000, placeholderData: (prev) => prev })
  const data = q.data as CalData | undefined

  // Precarga de la semana anterior y siguiente cuando llega la actual
  useEffect(() => {
    if (!q.isSuccess) return
    for (const w of [addDays(state.from, -7), addDays(state.from, 7)]) void utils.sessions.teamRange.prefetch({ teamId, from: w, to: addDays(w, 6), localDate: today }, { staleTime: 30_000 })
  }, [q.isSuccess, state.from, teamId, today, utils])
  const prefetch = (delta: number) => { const w = addDays(state.from, delta * 7); void utils.sessions.teamRange.prefetch({ teamId, from: w, to: addDays(w, 6), localDate: today }, { staleTime: 30_000 }) }

  const go = useCallback((patch: Partial<CalState>, mode: "push" | "replace" = "push") => {
    const next = { ...state, ...patch }
    if (patch.from && patch.day === undefined) next.day = null
    router[mode](`${pathname}${calQuery(next, today)}`, { scroll: false })
  }, [state, router, pathname, today])

  const [detail, setDetail] = useState<CalSession | null>(null)
  const [assign, setAssign] = useState<AssignTarget | null>(null)
  const [dlg, setDlg] = useState<Dlg | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [drag, setDrag] = useState<CalSession | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const say = useCallback((text: string, error = false) => {
    setToast({ text, error })
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), error ? 7000 : 4000)
  }, [])
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current) }, [])

  // Esc contrae el día enfocado (si no hay cajón ni diálogo, que cierran con su propio Esc)
  const modalOpen = detail !== null || assign !== null || dlg !== null
  useEffect(() => {
    if (!state.day || modalOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") go({ day: null }) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [state.day, modalOpen, go])

  const athletes: CalAthlete[] = data?.athletes ?? []
  const shown = visibleAthletes(athletes, state.athleteIds)
  const size = rowSize(shown.length)
  const nameOf = (id: string) => athletes.find((a) => a.athleteId === id)?.name ?? "Atleta"
  const liveDetail = detail ? data?.sessions.find((s) => s.id === detail.id && s.athleteId === detail.athleteId) ?? detail : null

  async function run(p: Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    const r = await p
    if (r.ok) say(done)
    else say(r.error, true)
    return r.ok
  }

  const moveTo = async (s: CalSession, date: string, time: string | null | undefined) => {
    const shared = s.athleteCount > 1 ? ` (${s.athleteCount} atletas)` : ""
    await run(actions.move(s, date, time), `Movida al ${dayTitle(date)}${shared}`)
  }

  const onDrop = (athleteId: string, date: string) => {
    const s = drag
    setDrag(null); setOver(null)
    if (s && s.athleteId === athleteId && s.date !== date && canMove(s)) void moveTo(s, date, undefined)
  }

  const stepper = (
    <div className="cal-bar">
      <div className="cal-step" role="group" aria-label="Semana">
        <Button variant="secondary" className="cu-btn-icon" aria-label="Semana anterior" onMouseEnter={() => prefetch(-1)} onFocus={() => prefetch(-1)} onClick={() => go({ from: addDays(state.from, -7) })}><ChevronLeftIcon aria-hidden /></Button>
        <span className="cal-range cu-num" aria-live="polite">{weekLabel(state.from)}</span>
        <Button variant="secondary" className="cu-btn-icon" aria-label="Semana siguiente" onMouseEnter={() => prefetch(1)} onFocus={() => prefetch(1)} onClick={() => go({ from: addDays(state.from, 7) })}><ChevronRightIcon aria-hidden /></Button>
      </div>
      <Button variant="ghost" disabled={state.from === parseCalState(() => null, today).from} onClick={() => go({ from: parseCalState(() => null, today).from })}>Hoy</Button>
      <AthletePicker athletes={athletes} selected={state.athleteIds} onChange={(ids) => go({ athleteIds: ids, day: state.day }, "replace")} />
    </div>
  )

  if (q.isLoading) return <div className="cal"><div className="cal-bar"><Skeleton width={230} height={38} /><Skeleton width={150} height={36} /></div><CalSkeleton /></div>

  return (
    <div className="cal">
      <Reveal index={0}>{stepper}</Reveal>
      {q.isError && (
        <Card className="cal-state">
          <p className="cal-muted" role="alert">No se pudo cargar el calendario.</p>
          <div><Button variant="secondary" onClick={() => void q.refetch()}>Reintentar</Button></div>
        </Card>
      )}
      {data && athletes.length === 0 && (
        <Card className="cal-state"><p><b>Aún no hay atletas</b></p><p className="cal-muted">Cuando el equipo tenga atletas, aquí verás y asignarás su semana.</p></Card>
      )}
      {data && athletes.length > 0 && (
        <div className="cal-wrap" aria-busy={q.isPlaceholderData}>
          <div className="cal-scroll">
            <div className="cal-grid" role="grid" aria-label="Calendario del equipo" aria-rowcount={shown.length + 1} data-size={size} data-focus={state.day ? "true" : "false"} data-fetching={q.isPlaceholderData}
              style={{ "--cal-cols": dayColumns(days, state.day) } as React.CSSProperties}>
              <div className="cal-row cal-head" role="row">
                <div className="cal-ath cal-corner" role="columnheader">Atleta</div>
                {days.map((d, i) => {
                  const focused = state.day === d
                  return (
                    <div key={d} role="columnheader" className="cal-dayh" data-today={d === today} data-focused={focused} aria-label={dayTitle(d)}>
                      <button type="button" className="cal-dayh-btn" aria-pressed={focused} aria-label={`${focused ? "Contraer" : "Enfocar"} ${dayTitle(d)}`} onClick={() => go({ day: focused ? null : d })}>
                        <span className="cal-dayh-l">{DAY_LETTERS[i]}</span><span className="cal-dayh-n cu-num">{Number(d.slice(8, 10))}</span>
                      </button>
                      <button type="button" className="cal-icon-btn cal-dayh-add" aria-label={`Asignar a varios el ${dayTitle(d)}`} title="Asignar a varios" onClick={() => setAssign({ date: d, athleteIds: shown.length === 1 ? [shown[0]!.athleteId] : [], multi: true })}><UsersIcon aria-hidden /></button>
                    </div>
                  )
                })}
              </div>
              {shown.map((a) => {
                const mine = (data.sessions).filter((s) => s.athleteId === a.athleteId)
                return (
                  <div key={a.athleteId} className="cal-row" role="row">
                    <div className="cal-ath" role="rowheader">
                      <Link href={`/teams/${teamId}/coach/temporada/atleta/${a.athleteId}`} className="cal-ath-link" aria-label={`Ver el calendario de ${a.name}`}>
                        <span className="cal-ath-text">
                          <span className="cal-ath-name cal-clip">{a.name}</span>
                          <span className="cal-ath-sub cal-muted">{mine.length === 0 ? "Sin sesiones" : `${mine.length} ${mine.length === 1 ? "sesión" : "sesiones"}`}</span>
                        </span>
                        <ChevronRightIcon className="cal-ath-arrow" aria-hidden />
                      </Link>
                    </div>
                    {days.map((d) => {
                      const list = cellSessions(data.sessions, a.athleteId, d)
                      const focused = state.day === d
                      const key = `${a.athleteId}|${d}`
                      const droppable = drag !== null && drag.athleteId === a.athleteId && drag.date !== d
                      return (
                        <div key={d} role="gridcell" className="cal-cell" data-today={d === today} data-focused={focused} data-empty={list.length === 0} data-over={droppable && over === key}
                          onDragOver={droppable ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== key) setOver(key) } : undefined}
                          onDragLeave={() => { if (over === key) setOver(null) }}
                          onDrop={droppable ? (e) => { e.preventDefault(); onDrop(a.athleteId, d) } : undefined}>
                          {(focused ? list : list.slice(0, MAX_CHIPS - (list.length > MAX_CHIPS ? 1 : 0))).map((s) => focused
                            ? <DayCard key={`${s.id}-${s.athleteId}`} s={s} onView={() => setDetail(s)} onMove={() => setDlg({ kind: "move", session: s })} onDuplicate={() => setDlg({ kind: "duplicate", session: s })} onDelete={() => setDlg({ kind: "delete", session: s })} onDrag={setDrag} dragging={drag?.id === s.id} />
                            : <Strip key={`${s.id}-${s.athleteId}`} s={s} name={a.name} size={size} onOpen={() => setDetail(s)} onDrag={setDrag} dragging={drag?.id === s.id} />)}
                          {!focused && list.length > MAX_CHIPS && (
                            <button type="button" className="cal-more" aria-label={`Ver las ${list.length} sesiones de ${a.name} el ${dayTitle(d)}`} onClick={() => go({ day: d })}>+{list.length - (MAX_CHIPS - 1)}</button>
                          )}
                          {list.length === 0 ? (
                            <button type="button" className="cal-add" aria-label={`Asignar a ${a.name} el ${dayTitle(d)}`} onClick={() => setAssign({ date: d, athleteIds: [a.athleteId], multi: false })}><PlusIcon aria-hidden /></button>
                          ) : focused ? (
                            <button type="button" className="cal-add-line" onClick={() => setAssign({ date: d, athleteIds: [a.athleteId], multi: false })}><PlusIcon aria-hidden />Añadir</button>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
              {shown.length === 0 && <p className="cal-muted cal-pad">Ningún atleta coincide con el foco. <button type="button" className="cal-link" onClick={() => go({ athleteIds: [] }, "replace")}>Ver todos</button></p>}
            </div>
          </div>
          <Legend sessions={data.sessions} />
        </div>
      )}

      {toast && <div className={`cal-toast${toast.error ? " cal-toast-error" : ""}`} role={toast.error ? "alert" : "status"}>{toast.text}<button type="button" className="cal-icon-btn" aria-label="Cerrar aviso" onClick={() => setToast(null)}><XIcon aria-hidden /></button></div>}

      {liveDetail && (
        <SessionDrawer teamId={teamId} session={liveDetail} athleteName={nameOf(liveDetail.athleteId)} onClose={() => setDetail(null)}
          onMove={() => setDlg({ kind: "move", session: liveDetail })} onDuplicate={() => setDlg({ kind: "duplicate", session: liveDetail })} onDelete={() => setDlg({ kind: "delete", session: liveDetail })} />
      )}
      {assign && (
        <AssignDrawer teamId={teamId} target={assign} athletes={athletes} onClose={() => setAssign(null)}
          onSubmit={async (p) => {
            const r = await actions.assign(p)
            if (!r.ok) return r.error
            setAssign(null)
            say(p.athleteIds.length > 1 ? `Asignada a ${p.athleteIds.length} atletas` : "Entrenamiento asignado")
            return null
          }} />
      )}
      {dlg && <ActionDialog dlg={dlg} athleteName={nameOf(dlg.session.athleteId)} onClose={() => setDlg(null)}
        onConfirm={async (date, time) => {
          const s = dlg.session
          setDlg(null)
          if (dlg.kind === "move") { await moveTo(s, date, time) }
          else if (dlg.kind === "duplicate") { await run(actions.duplicate(s, date, time), `Duplicada al ${dayTitle(date)}`) }
          else { setDetail(null); await run(actions.remove(s), "Sesión eliminada") }
        }} />}
    </div>
  )
}

function Strip({ s, name, size, onOpen, onDrag, dragging }: { s: CalSession; name: string; size: string; onOpen: () => void; onDrag: (s: CalSession | null) => void; dragging: boolean }) {
  const rich = true
  const draggable = canMove(s)
  return (
    <div role="button" tabIndex={0} className={`cal-strip cal-st-${s.status}`} style={{ "--d": DISCIPLINE_VAR[s.discipline] } as React.CSSProperties} aria-label={sessionLabel(s, name)} title={`${s.routineName ?? DISCIPLINE_NAME[s.discipline]} · ${STATUS_TEXT[s.status]}`}
      data-dragging={dragging} draggable={draggable} onDragStart={draggable ? (e) => { e.dataTransfer.setData("text/plain", s.id); e.dataTransfer.effectAllowed = "move"; onDrag(s) } : undefined} onDragEnd={() => onDrag(null)} onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen() } }}>
      {rich && (
        <span className="cal-strip-body">
          <span className="cal-strip-top"><span className="cal-clip">{s.routineName ?? DISCIPLINE_NAME[s.discipline]}</span><StatusGlyph status={s.status} /></span>
          {size === "xl" && s.scheduledTime && <span className="cal-strip-sub">{s.scheduledTime}</span>}
        </span>
      )}
    </div>
  )
}

function StatusGlyph({ status }: { status: CalSession["status"] }) {
  return status === "completed" ? <CheckIcon className="cal-glyph" aria-hidden /> : status === "missed" ? <XIcon className="cal-glyph" aria-hidden /> : null
}

function DayCard({ s, onView, onMove, onDuplicate, onDelete, onDrag, dragging }: { s: CalSession; onView: () => void; onMove: () => void; onDuplicate: () => void; onDelete: () => void; onDrag: (s: CalSession | null) => void; dragging: boolean }) {
  const movable = canMove(s)
  return (
    <article className={`cal-card cal-st-${s.status}`} style={{ "--d": DISCIPLINE_VAR[s.discipline] } as React.CSSProperties} data-dragging={dragging} draggable={movable}
      onDragStart={movable ? (e) => { e.dataTransfer.setData("text/plain", s.id); e.dataTransfer.effectAllowed = "move"; onDrag(s) } : undefined} onDragEnd={() => onDrag(null)}>
      <h3 className="cal-card-title cal-clip">{s.routineName ?? DISCIPLINE_NAME[s.discipline]}</h3>
      <p className="cal-card-meta">{[DISCIPLINE_NAME[s.discipline], timeText(s.scheduledTime)].filter(Boolean).join(" · ")}</p>
      <p className="cal-card-status"><StatusMark status={markOf(s.status)} size={14} />{STATUS_TEXT[s.status]}</p>
      <div className="cal-card-actions">
        <button type="button" className="cal-act" onClick={onView}><EyeIcon aria-hidden />Ver</button>
        <button type="button" className="cal-act" disabled={!movable} title={movable ? undefined : "Solo se mueven las pendientes"} onClick={onMove}><MoveRightIcon aria-hidden />Mover</button>
        <button type="button" className="cal-act" disabled={!s.routineId} onClick={onDuplicate}><CopyIcon aria-hidden />Duplicar</button>
        <button type="button" className="cal-act cal-act-danger" disabled={s.status === "completed"} title={s.status === "completed" ? "Una sesión hecha no se elimina" : undefined} onClick={onDelete}><Trash2Icon aria-hidden />Eliminar</button>
      </div>
    </article>
  )
}

function ActionDialog({ dlg, athleteName, onClose, onConfirm }: { dlg: Dlg; athleteName: string; onClose: () => void; onConfirm: (date: string, time: string | null) => Promise<void> }) {
  const s = dlg.session
  const [date, setDate] = useState(dlg.kind === "duplicate" ? addDays(s.date, 7) : s.date)
  const [time, setTime] = useState(s.scheduledTime ?? "")
  const [busy, setBusy] = useState(false)
  const name = s.routineName ?? DISCIPLINE_NAME[s.discipline]
  const shared = s.athleteCount > 1
  const submit = async () => { setBusy(true); await onConfirm(date, time || null) }
  const titles = { move: "Mover sesión", duplicate: "Duplicar sesión", delete: "Eliminar sesión" } as const

  return (
    <Dialog title={titles[dlg.kind]} onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          {dlg.kind === "delete"
            ? <Button className="cal-danger-solid" disabled={busy} onClick={() => void submit()}>Eliminar</Button>
            : <Button disabled={busy || !date || (dlg.kind === "move" && date === s.date && time === (s.scheduledTime ?? ""))} onClick={() => void submit()}>{dlg.kind === "move" ? "Mover" : "Duplicar"}</Button>}
        </>
      }>
      <p><b>{name}</b> · {athleteName} · {dayTitle(s.date)}</p>
      {dlg.kind === "delete" ? (
        <p className="cal-muted">{shared ? `Esta sesión también está asignada a ${s.athleteCount - 1} ${s.athleteCount === 2 ? "atleta más" : "atletas más"}: se eliminará para todos. ` : ""}Esta acción no se puede deshacer.</p>
      ) : (
        <>
          <label className="cal-field"><span className="cal-h3">{dlg.kind === "move" ? "Nueva fecha" : "Fecha de la copia"}</span><input data-autofocus type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="cal-field"><span className="cal-h3">Hora <span className="cal-muted">(opcional)</span></span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
          {dlg.kind === "move" && shared && <p className="cal-note">Se moverá también para los otros {s.athleteCount - 1} {s.athleteCount === 2 ? "atleta" : "atletas"} de la sesión.</p>}
          {dlg.kind === "duplicate" && <p className="cal-muted">La copia usa la rutina original, con su contenido actual, solo para {athleteName}.</p>}
        </>
      )}
    </Dialog>
  )
}

function Legend({ sessions }: { sessions: CalSession[] }) {
  const present = (["strength", "swim", "bike", "run"] as const).filter((d) => sessions.some((s) => s.discipline === d))
  return (
    <div className="cal-legend" aria-label="Leyenda">
      {present.map((d) => <span key={d} className="cal-legend-item"><i style={{ background: DISCIPLINE_VAR[d] }} aria-hidden />{DISCIPLINE_NAME[d]}</span>)}
      <span className="cal-legend-sep" aria-hidden />
      {(["completed", "pending", "missed", "skipped"] as const).map((st) => <span key={st} className="cal-legend-item"><i className={`cal-st-${st}`} style={{ "--d": "var(--cu-ink2)" } as React.CSSProperties} aria-hidden />{STATUS_TEXT[st]}</span>)}
    </div>
  )
}

function CalSkeleton() {
  return (
    <Card className="cal-skel" aria-busy="true" aria-label="Cargando el calendario">
      <Skeleton height={32} />
      {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} height={48} />)}
    </Card>
  )
}
