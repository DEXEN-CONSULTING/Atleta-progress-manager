"use client"

// Calendario por atleta (`?atleta=`, se entra desde el nombre del atleta en la vista del equipo): cabecera fija con
// "← Equipo", el selector de atleta y la línea de tiempo (compacta al bajar por la página) y, debajo, tres niveles con
// deslizamiento: mesociclo → semana → día. Estado en la URL (?atleta=&nivel=&semana=&dia=): cambiar de atleta conserva
// nivel y fecha.
// Datos: `sessions.athleteRange` (una consulta por semana) y `sessions.athleteTimeline` (bloques de 26 semanas).
// Sin temporada la vista funciona igual: las semanas fuera de una temporada se ven sin fases.

import { routineEditHref } from "@/lib/workout-routes"
import { Button, Card, Skeleton } from "@/components/coach-ui"
import { addDays, mondayOf } from "@/lib/week"
import { ArrowLeftIcon, ArrowUpIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AthleteSelect } from "./zoom-athlete"
import { localToday, type CalAthlete } from "./logic"
import { useCalendarActions } from "./use-actions"
import { say } from "./say"
import { haloSig, useChangeHalo, useLiveCalendar } from "./use-live-calendar"
import { useTeamAthletes, usePrefetchWeeks, useTimeline, useWeekLoads } from "./zoom-data"
import { DayLevel } from "./zoom-day"
import { NO_UI, ZoomDialogs, type ZoomUi } from "./zoom-dialogs"
import { ZoomLegend } from "./zoom-legend"
import { MesoLevel } from "./zoom-meso"
import { SlideStage } from "./zoom-stage"
import { useCompactHeader } from "./zoom-sticky"
import { ZoomStrip } from "./zoom-strip"
import { WeekLevel } from "./zoom-week"
import {
  addWeeks, crumbs, effectiveAthlete, extendWindow, mesoBlock, parseZoomState, siblingAthlete, siblingDay, slideDir, stepStateIn, weekSeasonInfo, windowFor, windowWeeks, withLevel, zoomQuery,
  type ChunkWindow, type ZoomLevel, type ZoomSession, type ZoomState,
} from "./zoom-logic"
import "./calendario.css"
import "./zoom.css"

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))

export function ZoomView({ teamId, teamHref }: { teamId: string; /** URL de la vista del equipo (en esa semana si no hay otra guardada). */ teamHref: (week: string | null) => string }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const [today] = useState(() => localToday())
  const state = useMemo(() => parseZoomState((k) => sp.get(k), today), [sp, today])
  const { athletes, query: athletesQ } = useTeamAthletes(teamId, today)
  const athleteId = effectiveAthlete(athletes, state.athleteId)
  const athlete = athletes.find((a) => a.athleteId === athleteId)
  const [ui, setUi] = useState<ZoomUi>(NO_UI)

  // Línea de tiempo: ventana de bloques que sigue a la semana visible
  const [win, setWin] = useState<ChunkWindow>(() => windowFor(null, state.week))
  useEffect(() => { setWin((w) => windowFor(w, state.week)) }, [state.week])
  const weeks = useMemo(() => windowWeeks(win), [win])
  const timeline = useTimeline(teamId, athleteId, win, today)
  const loadingRef = useRef(false)
  loadingRef.current = timeline.loading
  const needMore = useCallback((dir: -1 | 1) => { if (!loadingRef.current) setWin((w) => extendWindow(w, dir)) }, [])

  const block = useMemo(() => mesoBlock(state.week, timeline.seasons), [state.week, timeline.seasons])
  const info = useMemo(() => weekSeasonInfo(state.week, timeline.seasons), [state.week, timeline.seasons])
  const flagsOf = useCallback((w: string) => weekSeasonInfo(w, timeline.seasons).flags, [timeline.seasons])

  const loadWeeks = state.level === "meso" ? block.weeks : [state.week]
  const { loads, stale, refetch } = useWeekLoads(teamId, athleteId, loadWeeks, today)
  const near = useMemo(() => (state.level === "meso" ? [] : [addWeeks(state.week, -1), addWeeks(state.week, 1)]), [state.level, state.week])
  usePrefetchWeeks(teamId, athleteId, near, today, loads.get(state.week)?.sessions !== undefined)
  const actions = useCalendarActions({ teamId, from: state.week, today, athleteId })
  const weekLoad = loads.get(state.week) ?? { sessions: undefined, loading: true, error: false }
  // Casi en vivo: sondeo de cambios externos + halo en lo nuevo (no en lo causado por una acción propia)
  useLiveCalendar(teamId, { from: loadWeeks[0]!, to: addDays(loadWeeks[loadWeeks.length - 1]!, 6) })
  const haloKey = loadWeeks.map((w) => { const ss = loads.get(w)?.sessions; return ss ? ss.map((s) => `${s.id}@${s.date}@${haloSig(s)}`).join(";") : "?" }).join("|")
  const haloItems = useMemo(() => {
    const out: { id: string; date: string; sig: string }[] = []
    for (const w of loadWeeks) { const ss = loads.get(w)?.sessions; if (!ss) return undefined; for (const s of ss) out.push({ id: s.id, date: s.date, sig: haloSig(s) }) }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [haloKey])
  useChangeHalo(`${teamId}|${athleteId}|${loadWeeks.join(",")}`, athleteId ? haloItems : undefined, say)

  // ---------- Navegación ----------
  const go = useCallback((patch: Partial<ZoomState>, mode: "push" | "replace" = "push") => {
    const next: ZoomState = { ...state, ...patch, athleteId: patch.athleteId ?? athleteId }
    router[mode](`${pathname}${zoomQuery(next, today)}`, { scroll: false })
  }, [state, athleteId, router, pathname, today])
  const goState = useCallback((s: ZoomState, mode: "push" | "replace" = "push") => go(s, mode), [go])
  const zoomTo = (level: ZoomLevel) => goState(withLevel(state, level, today))
  const step = useCallback((dir: -1 | 1) => goState(stepStateIn(state, dir, timeline.seasons)), [goState, state, timeline.seasons])
  const stepAthlete = useCallback((dir: -1 | 1) => { const id = siblingAthlete(athletes, athleteId, dir); if (id) go({ athleteId: id }, "replace") }, [athletes, athleteId, go])
  const openDay = (date: string) => goState({ ...state, level: "dia", week: mondayOf(date), day: date })
  const pickWeek = (week: string) => goState({ ...state, level: "semana", week, day: null })
  const goToday = () => goState(withLevel({ ...state, week: mondayOf(today) }, state.level, today))
  const zoomOut = useCallback(() => { if (state.level !== "meso") goState(withLevel(state, state.level === "dia" ? "semana" : "meso", today)) }, [state, goState, today])
  const addAt = (date: string) => { if (athleteId) setUi((u) => ({ ...u, assign: { date, athleteIds: [athleteId], multi: false } })) }

  const modalOpen = ui.detail !== null || ui.assign !== null || ui.dlg !== null
  useEffect(() => {
    if (modalOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || document.querySelector(".zm-ath-pop")) return
      if (e.key === "Escape") zoomOut()
      else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1) }
      else if (e.key === "ArrowRight") { e.preventDefault(); step(1) }
      else if (e.key === "[") stepAthlete(-1)
      else if (e.key === "]") stepAthlete(1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [modalOpen, zoomOut, step, stepAthlete])

  // Dirección del deslizamiento según el estado anterior
  const viewKey = state.level === "meso" ? `meso|${block.key}` : `${state.level}|${state.week}|${state.day ?? ""}`
  const prev = useRef<ZoomState | null>(null)
  const dir = useMemo(() => slideDir(prev.current, state), [viewKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { prev.current = state })

  // ---------- Contenido ----------
  const dayActions = {
    onView: (s: ZoomSession) => setUi((u) => ({ ...u, detail: s })),
    // Abre el editor sobre la copia de la sesión (la plantilla no se toca)
    onEdit: (s: ZoomSession) => { if (s.routineId) router.push(routineEditHref(teamId, s.routineId, s.id)) },
    onMove: (s: ZoomSession) => athleteId && setUi((u) => ({ ...u, dlg: { kind: "move", session: { ...s, athleteId } } })),
    onDuplicate: (s: ZoomSession) => athleteId && setUi((u) => ({ ...u, dlg: { kind: "duplicate", session: { ...s, athleteId } } })),
    onDelete: (s: ZoomSession) => athleteId && setUi((u) => ({ ...u, dlg: { kind: "delete", session: { ...s, athleteId } } })),
  }
  const name = athlete?.name ?? "Atleta"
  let level: ReactNode
  if (state.level === "meso") {
    level = <MesoLevel block={block} seasons={timeline.seasons} loads={loads} flagsOf={flagsOf} selectedWeek={state.week} today={today} onPickWeek={pickWeek} onOpenDay={openDay} onAddDay={addAt} onStep={step} onRetry={refetch} />
  } else if (state.level === "semana") {
    level = <WeekLevel week={state.week} block={block} phase={info.phase} flags={info.flags} load={weekLoad} today={today} onOpenDay={openDay} onAddDay={addAt} onStep={step} onRetry={refetch} />
  } else if (state.day) {
    level = <DayLevel day={state.day} block={block} flags={flagsOf(state.week)} load={weekLoad} today={today} athleteName={name} actions={dayActions} onAdd={addAt} onStep={(d) => goState({ ...state, ...siblingDay(state.day!, d) })} onRetry={refetch} />
  }

  const inWin = block.weeks.filter((w) => weeks.includes(w))
  const selected = state.level === "meso" ? inWin[0] ?? state.week : state.week
  const span = state.level === "meso" ? Math.max(1, inWin.length) : 1
  const path = crumbs(state, timeline.seasons)

  // Por ahora solo la vista minimalista (siempre compacta); useCompactHeader queda para volver a alternar al hacer scroll
  const { sentinels } = useCompactHeader()
  const compact = true
  const ready = !!athleteId && athletes.length > 0 && !athletesQ.isLoading && !athletesQ.isError
  const top = (
    <div className="zm-top">
      <Link href={teamHref(state.week === mondayOf(today) ? null : state.week)} className="zm-back" title="Volver al calendario del equipo">
        <ArrowLeftIcon aria-hidden />Equipo
      </Link>
      {ready && <>
        <button type="button" className="zm-icon-btn zm-icon-btn-line" aria-label="Alejar (Esc)" title="Alejar (Esc)" disabled={state.level === "meso"} onClick={zoomOut}><ArrowUpIcon aria-hidden /></button>
        <nav aria-label="Ruta">
          <ol className="zm-crumbs">
            {path.map((c, i) => (
              <li key={c.level}>
                {i > 0 && <span className="zm-csep" aria-hidden>›</span>}
                <button type="button" className="zm-crumb" aria-current={c.current ? "page" : undefined} onClick={() => !c.current && zoomTo(c.level)}>{c.label}</button>
              </li>
            ))}
          </ol>
        </nav>
      </>}
      <span className="zm-spacer" />
      {ready && <Button variant="secondary" onClick={goToday}>Hoy</Button>}
      {athletes.length > 0 && <AthleteSelect athletes={athletes} value={athleteId} onChange={(id) => go({ athleteId: id }, "replace")} onStep={stepAthlete} />}
    </div>
  )

  if (athletesQ.isLoading) return <div className="zm">{top}<Card className="zm-state" aria-busy="true"><Skeleton height={120} /><Skeleton height={260} /></Card></div>
  if (athletesQ.isError) return <div className="zm">{top}<Card className="zm-state"><p role="alert"><b>No se pudo cargar el equipo.</b></p><div><Button variant="secondary" onClick={() => void athletesQ.refetch()}>Reintentar</Button></div></Card></div>
  if (athletes.length === 0 || !athleteId) {
    return <div className="zm">{top}<Card className="zm-state"><p><b>Aún no hay atletas</b></p><p className="zm-muted">Cuando el equipo tenga atletas, aquí verás su calendario por semanas y días.</p></Card></div>
  }

  return (
    <div className="zm">
      {sentinels}
      <div className="zm-sticky" data-compact={compact}>
        {top}
        <ZoomStrip weeks={weeks} data={timeline.weeks} seasons={timeline.seasons} today={today} selected={selected} span={span} loadingEdge={timeline.loading} compact={compact} onPick={pickWeek} onNeedMore={needMore} />
      </div>
      {timeline.error && <p className="zm-muted" role="alert">No se pudo cargar la línea de tiempo. <button type="button" className="cal-link" onClick={timeline.refetch}>Reintentar</button></p>}
      <div className="zm-stage-wrap" aria-busy={stale} data-stale={stale}>
        <SlideStage viewKey={viewKey} dir={dir}>{level}</SlideStage>
      </div>
      <ZoomLegend />
      <ZoomDialogs teamId={teamId} athleteId={athleteId} athleteName={name} athletes={athletes as CalAthlete[]} ui={ui} setUi={setUi} actions={actions} say={say} live={weekLoad.sessions ?? []} />
    </div>
  )
}
