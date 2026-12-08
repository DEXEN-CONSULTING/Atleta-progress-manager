"use client"

// Nivel `semana`: 7 celdas grandes (un botón por día) con encabezado de cumplimiento, minutos hechos y RPE.

import { weekLabel } from "./logic"
import { DayCell, weekDates } from "./zoom-day-cell"
import { Kpi, LevelError, LevelHead, StepButtons, WeekSkeleton } from "./zoom-parts"
import { complianceTone, formatMinutes, PHASE_LABEL, sessionStats, type MesoBlock, type WeekFlag, type ZoomSession } from "./zoom-logic"
import type { PhaseKind } from "./zoom-logic"

export type WeekLoad = { sessions: ZoomSession[] | undefined; loading: boolean; error: boolean }

export function WeekLevel({ week, block, phase, flags, load, today, onOpenDay, onAddDay, onStep, onRetry }: {
  week: string
  block: MesoBlock
  phase: PhaseKind | null
  flags: readonly WeekFlag[]
  load: WeekLoad
  today: string
  onOpenDay: (date: string) => void
  onAddDay: (date: string) => void
  onStep: (dir: -1 | 1) => void
  onRetry: () => void
}) {
  const sessions = load.sessions
  const st = sessions ? sessionStats(sessions, today) : null
  const n = block.weeks.indexOf(week) + 1
  const title = block.loose ? weekLabel(week) : <>Semana {n} <span className="zm-title-sub">· {weekLabel(week)}</span></>
  return (
    <div className="zm-view">
      <LevelHead eyebrow={<>{block.label}{phase && block.label !== PHASE_LABEL[phase] ? ` · ${PHASE_LABEL[phase]}` : ""}</>} title={title}
        sub={flags.length > 0 ? flags.map((f) => `${f.priority} · ${f.name}`).join("  ·  ") : undefined} steps={<StepButtons label="Semana" onStep={onStep} />}>
        {st && (
          <div className="zm-kpis">
            <Kpi label="Cumplimiento" value={st.pct === null ? "—" : `${st.pct} %`} tone={complianceTone(st.pct)} />
            {st.plannedMinutes > 0 && <Kpi label="Tiempo hecho" value={`${formatMinutes(st.doneMinutes) || "0 min"} / ${formatMinutes(st.plannedMinutes)}`} />}
            <Kpi label="RPE medio" value={st.rpe === null ? "—" : String(st.rpe).replace(".", ",")} />
          </div>
        )}
      </LevelHead>
      {load.error && !sessions ? <LevelError onRetry={onRetry} /> : !sessions ? <WeekSkeleton /> : (
        <div className="zm-wkgrid" role="group" aria-label={`Días de la semana del ${weekLabel(week)}`}>
          {weekDates(week).map((d, i) => (
            <DayCell key={d} date={d} index={i} sessions={sessions} today={today} size="lg" flag={flags.find((f) => f.date === d)} onOpen={onOpenDay} onAdd={onAddDay} />
          ))}
        </div>
      )}
    </div>
  )
}

