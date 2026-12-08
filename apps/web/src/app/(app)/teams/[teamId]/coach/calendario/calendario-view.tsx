"use client"

// Calendario del equipo: atletas × 7 días. Vista compacta (cada sesión es una tira de color), foco por atletas y por día,
// asignar desde las celdas vacías, cajón de detalle y mover por arrastre. Estado compartible en la URL.
// Datos: `sessions.teamRange` (una consulta por semana, la vecina se precarga); mover y eliminar son optimistas.

import { routineEditHref } from "@/lib/workout-routes"
import { Button, Card, Reveal, Skeleton } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { coversDay, eventColor, dateRangeLabel } from "@/lib/events"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { addDays } from "@/lib/week"
import { CheckIcon, ChevronLeftIcon, HistoryIcon, ChevronRightIcon, PlusIcon, TrophyIcon, XIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AssignDrawer, type AssignTarget } from "./assign-drawer"
import { AthletePicker } from "./athlete-picker"
import {
  calQuery, canMove, cellSessions, DAY_LETTERS, DISCIPLINE_NAME, dayTitle, localToday, parseCalState, rowSize, sessionLabel, STATUS_TEXT, visibleAthletes, weekDays, weekLabel,
  type CalAthlete, type CalData, type CalSession, type CalState,
} from "./logic"
import { ActionDialog, type Dlg } from "./action-dialog"
import { say } from "./say"
import { SessionDrawer } from "./session-drawer"
import { EventDetailSheet } from "../eventos/event-detail-sheet"
import { athleteCalendarHref } from "./zoom-logic"
import { useCalendarActions } from "./use-actions"
import { haloSig, useChangeHalo, useLiveCalendar } from "./use-live-calendar"
import "./calendario.css"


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

  // Eventos en los que están inscritos los atletas del equipo (flag `events`): una marca por día que cubren
  const eventsOn = useFeature("events")
  const eventsQ = trpc.globalEvents.teamRange.useQuery({ teamId, from: state.from, to }, { enabled: eventsOn, staleTime: 30_000, placeholderData: (prev) => prev })
  const enrollments = useMemo(() => eventsQ.data ?? [], [eventsQ.data])

  // Precarga de la semana anterior y siguiente cuando llega la actual
  useEffect(() => {
    if (!q.isSuccess) return
    for (const w of [addDays(state.from, -7), addDays(state.from, 7)]) void utils.sessions.teamRange.prefetch({ teamId, from: w, to: addDays(w, 6), localDate: today }, { staleTime: 30_000 })
  }, [q.isSuccess, state.from, teamId, today, utils])
  const prefetch = (delta: number) => { const w = addDays(state.from, delta * 7); void utils.sessions.teamRange.prefetch({ teamId, from: w, to: addDays(w, 6), localDate: today }, { staleTime: 30_000 }) }

  const go = useCallback((patch: Partial<CalState>, mode: "push" | "replace" = "push") => {
    const next = { ...state, ...patch }
    router[mode](`${pathname}${calQuery(next, today)}`, { scroll: false })
  }, [state, router, pathname, today])

  const [detail, setDetail] = useState<CalSession | null>(null)
  const [assign, setAssign] = useState<AssignTarget | null>(null)
  const [dlg, setDlg] = useState<Dlg | null>(null)
  const [drag, setDrag] = useState<CalSession | null>(null)
  const [openEvent, setOpenEvent] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)

  // Casi en vivo: sondeo de cambios externos + halo en lo nuevo (no en lo causado por una acción propia)
  useLiveCalendar(teamId, { from: state.from, to })
  const haloItems = useMemo(() => (data && !q.isPlaceholderData ? data.sessions.map((s) => ({ id: s.id, date: s.date, sig: haloSig(s) })) : undefined), [data, q.isPlaceholderData])
  useChangeHalo(`${teamId}|${state.from}`, haloItems, say)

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
    await run(actions.move(s, date, time), `Movida al ${dayTitle(date)}`)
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
      <AthletePicker athletes={athletes} selected={state.athleteIds} onChange={(ids) => go({ athleteIds: ids }, "replace")} />
      <Button variant="ghost" href={`/teams/${teamId}/rutinas`} className="cal-bar-end"><HistoryIcon aria-hidden />Historial</Button>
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
            <div className="cal-grid" role="grid" aria-label="Calendario del equipo" aria-rowcount={shown.length + 1} data-size={size} data-fetching={q.isPlaceholderData}>
              <div className="cal-row cal-head" role="row">
                <div className="cal-ath cal-corner" role="columnheader">Atleta</div>
                {days.map((d, i) => {
                  return (
                    <div key={d} role="columnheader" className="cal-dayh" data-today={d === today} aria-label={dayTitle(d)}>
                      <span className="cal-dayh-txt">
                        <span className="cal-dayh-l">{DAY_LETTERS[i]}</span><span className="cal-dayh-n cu-num">{Number(d.slice(8, 10))}</span>
                      </span>
                    </div>
                  )
                })}
              </div>
              {shown.map((a) => {
                const mine = (data.sessions).filter((s) => s.athleteId === a.athleteId)
                return (
                  <div key={a.athleteId} className="cal-row" role="row">
                    <div className="cal-ath" role="rowheader">
                      <Link href={athleteCalendarHref(teamId, a.athleteId, state.from, today)} className="cal-ath-link" aria-label={`Ver el calendario de ${a.name}`}>
                        <span className="cal-ath-text">
                          <span className="cal-ath-name cal-clip">{a.name}</span>
                          <span className="cal-ath-sub cal-muted">{mine.length === 0 ? "Sin sesiones" : `${mine.length} ${mine.length === 1 ? "sesión" : "sesiones"}`}</span>
                        </span>
                        <ChevronRightIcon className="cal-ath-arrow" aria-hidden />
                      </Link>
                    </div>
                    {days.map((d) => {
                      const list = cellSessions(data.sessions, a.athleteId, d)
                      const evs = enrollments.filter((e) => e.athleteId === a.athleteId && coversDay(e, d))
                      const key = `${a.athleteId}|${d}`
                      const droppable = drag !== null && drag.athleteId === a.athleteId && drag.date !== d
                      return (
                        <div key={d} role="gridcell" className="cal-cell" data-today={d === today} data-empty={list.length === 0} data-events={evs.length > 0} data-over={droppable && over === key}
                          onDragOver={droppable ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== key) setOver(key) } : undefined}
                          onDragLeave={() => { if (over === key) setOver(null) }}
                          onDrop={droppable ? (e) => { e.preventDefault(); onDrop(a.athleteId, d) } : undefined}>
                          {evs.map((e) => <EventMark key={e.eventId} e={e} today={today} onOpen={setOpenEvent} />)}
                          {list.map((s) => <Strip key={`${s.id}-${s.athleteId}`} s={s} name={a.name} size={size} onOpen={() => setDetail(s)} onDrag={setDrag} dragging={drag?.id === s.id} />)}
                          {list.length === 0 ? (
                            <button type="button" className="cal-add" aria-label={`Asignar a ${a.name} el ${dayTitle(d)}`} onClick={() => setAssign({ date: d, athleteIds: [a.athleteId], multi: false })}><PlusIcon aria-hidden /></button>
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
          <Legend sessions={data.sessions} hasEvents={enrollments.length > 0} />
        </div>
      )}

      {openEvent && (
        <EventDetailSheet teamId={teamId} eventId={openEvent} today={today} onClose={() => setOpenEvent(null)}
          onEdit={() => router.push(`/teams/${teamId}/coach/eventos?evento=${openEvent}`)}
          onDeleted={() => setOpenEvent(null)} />
      )}
      {liveDetail && (
        <SessionDrawer teamId={teamId} session={liveDetail} athleteName={nameOf(liveDetail.athleteId)} onClose={() => setDetail(null)}
          onEdit={() => { if (liveDetail.routineId) router.push(routineEditHref(teamId, liveDetail.routineId, liveDetail.id)) }}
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
    <div role="button" tabIndex={0} data-sid={s.id} className={`cal-strip cal-st-${s.status}`} style={{ "--d": DISCIPLINE_VAR[s.discipline] } as React.CSSProperties} aria-label={sessionLabel(s, name)} title={`${s.routineName ?? DISCIPLINE_NAME[s.discipline]} · ${STATUS_TEXT[s.status]}`}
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

type Enrollment = { eventId: string; name: string; startDate: string; endDate: string; tags: string[] }

/** Marca de un evento en el día: abre su detalle en un panel lateral, sin salir del calendario. */
function EventMark({ e, today, onOpen }: { e: Enrollment; today: string; onOpen: (id: string) => void }) {
  const when = dateRangeLabel(e.startDate, e.endDate, today)
  return (
    <button type="button" onClick={() => onOpen(e.eventId)} className="cal-event" style={{ "--ev": eventColor(e.tags) } as React.CSSProperties} aria-label={`Evento ${e.name}, ${when}`} title={`${e.name} · ${when}`}>
      <TrophyIcon aria-hidden /><span className="cal-clip">{e.name}</span>
    </button>
  )
}

function StatusGlyph({ status }: { status: CalSession["status"] }) {
  return status === "completed" ? <CheckIcon className="cal-glyph" aria-hidden /> : status === "missed" ? <XIcon className="cal-glyph" aria-hidden /> : null
}

function Legend({ sessions, hasEvents }: { sessions: CalSession[]; hasEvents: boolean }) {
  const present = (["strength", "swim", "bike", "run"] as const).filter((d) => sessions.some((s) => s.discipline === d))
  return (
    <div className="cal-legend" aria-label="Leyenda">
      {present.map((d) => <span key={d} className="cal-legend-item"><i style={{ background: DISCIPLINE_VAR[d] }} aria-hidden />{DISCIPLINE_NAME[d]}</span>)}
      {hasEvents && <span className="cal-legend-item"><TrophyIcon className="cal-legend-trophy" aria-hidden />Evento</span>}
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
