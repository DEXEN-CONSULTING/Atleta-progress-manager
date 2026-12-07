"use client"

// Nivel `meso`: el mesociclo (o un bloque de ~4 semanas "Sin temporada") con sus semanas en filas: encabezado de la
// semana, 7 anillos pequeños por día (un botón cada uno) y el anillo doble de la semana. Si las semanas cruzan de un
// mesociclo o fase a otro, cada fila lleva un borde izquierdo con el gris de su fase y, donde empieza el tramo nuevo, una
// línea fina con su nombre.

import { ArrowRightIcon } from "lucide-react"
import { weekLabel } from "./logic"
import { DayCell, weekDates } from "./zoom-day-cell"
import { LevelHead, StepButtons } from "./zoom-parts"
import { WeekRing } from "./zoom-rings"
import { PHASE_VAR } from "../temporada/logic"
import { blockRange, blockSegments, formatMinutes, PHASE_LABEL, ringFractions, sessionStats, shortDate, weekdayShort, type MesoBlock, type WeekFlag, type ZoomSeason } from "./zoom-logic"
import { Fragment, useMemo, type CSSProperties } from "react"
import type { WeekLoad } from "./zoom-week"

export function MesoLevel({ block, seasons, loads, flagsOf, selectedWeek, today, onPickWeek, onOpenDay, onAddDay, onStep, onRetry }: {
  block: MesoBlock
  seasons: readonly ZoomSeason[]
  loads: ReadonlyMap<string, WeekLoad>
  flagsOf: (week: string) => readonly WeekFlag[]
  selectedWeek: string
  today: string
  onPickWeek: (week: string) => void
  onOpenDay: (date: string) => void
  onAddDay: (date: string) => void
  onStep: (dir: -1 | 1) => void
  onRetry: () => void
}) {
  const segs = useMemo(() => blockSegments(block.weeks, seasons), [block.weeks, seasons])
  const split = segs.some((x) => x.starts)
  const failed = block.weeks.some((w) => loads.get(w)?.error && !loads.get(w)?.sessions)
  return (
    <div className="zm-view">
      <LevelHead eyebrow={block.phase ? PHASE_LABEL[block.phase] : block.loose ? "Bloque de semanas" : "Mesociclo"} title={block.label}
        sub={`${block.weeks.length} ${block.weeks.length === 1 ? "semana" : "semanas"} · ${blockRange(block.weeks)}`}
        steps={<StepButtons label={block.loose ? "Bloque" : "Mesociclo"} onStep={onStep} />} />
      {failed && <p className="zm-muted" role="alert">Algunas semanas no se pudieron cargar. <button type="button" className="cal-link" onClick={onRetry}>Reintentar</button></p>}
      <div className="zm-mg">
        <div className="zm-mg-head" aria-hidden>{[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i}>{weekdayShort(i)}</span>)}</div>
        {block.weeks.map((w, j) => {
          const load = loads.get(w)
          const sessions = load?.sessions
          const st = sessions ? sessionStats(sessions, today) : null
          const f = st && sessions ? ringFractions({ pct: st.pct, plannedMinutes: st.plannedMinutes || null, doneMinutes: st.doneMinutes, planned: st.planned, completed: sessions.filter((s) => s.status === "completed").length }) : { outer: 0, inner: 0 }
          const flags = flagsOf(w)
          const seg = segs[j]!
          const edge = split ? ({ "--zm-seg": seg.phase ? PHASE_VAR[seg.phase] : "var(--cu-line)" } as CSSProperties) : undefined
          return (
            <Fragment key={w}>
            {seg.starts && <div className="zm-seg-sep" role="separator" aria-label={`Desde el ${shortDate(w)}: ${seg.label}`}><span className="zm-seg-chip">{seg.label}</span></div>}
            <section className="zm-mrow" data-cur={w === selectedWeek} data-loading={!sessions} data-seg={split || undefined} style={edge} aria-label={`${block.loose ? weekLabel(w) : `Semana ${j + 1}`}${split ? ` · ${seg.label}` : ""}`}>
              <button type="button" className="zm-mrow-l" onClick={() => onPickWeek(w)} aria-label={`Abrir la semana del ${weekLabel(w)}`}>
                <span className="zm-wring"><WeekRing outer={f.outer} inner={f.inner} size={52} />{st?.pct != null && <span className="zm-wring-n">{st.pct}</span>}</span>
                <span className="zm-mrow-t">
                  <b>{block.loose ? weekLabel(w) : `Semana ${j + 1}`}</b>
                  <small>{block.loose ? (st?.plannedMinutes ? formatMinutes(st.plannedMinutes) : "") : weekLabel(w)}{!block.loose && st?.plannedMinutes ? ` · ${formatMinutes(st.plannedMinutes)}` : ""}</small>
                  {flags.length > 0 && <span className="zm-flag-row">{flags.map((fl) => <span key={fl.date + fl.name} className={`zm-flag zm-flag-${fl.priority}`} title={fl.name}>{fl.priority}</span>)}</span>}
                </span>
                <ArrowRightIcon className="zm-mrow-go" aria-hidden />
              </button>
              <div className="zm-mrow-days">
                {sessions
                  ? weekDates(w).map((d, i) => <DayCell key={d} date={d} index={i} sessions={sessions} today={today} size="md" flag={flags.find((x) => x.date === d)} onOpen={onOpenDay} onAdd={onAddDay} />)
                  : weekDates(w).map((d) => <span key={d} className="zm-dc-ph" aria-hidden />)}
              </div>
            </section>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}
