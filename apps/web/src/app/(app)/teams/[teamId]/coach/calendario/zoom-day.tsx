"use client"

// Nivel `dia`: los entrenamientos del día en orden (calentamiento → principal → recuperación) como tarjetas con nombre,
// disciplina, hora, estado, RPE, indicador de comentario y las acciones Ver / Mover / Duplicar / Eliminar.

import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { Button } from "@/components/coach-ui"
import { CopyIcon, EyeIcon, MessageSquareIcon, MoveRightIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { Fragment } from "react"
import { canEdit, canMove, DISCIPLINE_NAME, dayTitle } from "./logic"
import { LevelError, LevelHead, StepButtons, WeekSkeleton } from "./zoom-parts"
import { SegmentRing } from "./zoom-rings"
import { daySessions, daySummary, formatMinutes, KIND_LABEL, orderDaySessions, SEGMENT_STATUS_TEXT, segmentFill, zoomSessionLabel, type MesoBlock, type WeekFlag, type ZoomSession } from "./zoom-logic"
import type { WeekLoad } from "./zoom-week"

export type DayActions = {
  onView: (s: ZoomSession) => void
  onEdit: (s: ZoomSession) => void
  onMove: (s: ZoomSession) => void
  onDuplicate: (s: ZoomSession) => void
  onDelete: (s: ZoomSession) => void
}

const groupOf = (s: ZoomSession): string => (s.kind ? KIND_LABEL[s.kind] ?? "Entrenamiento" : s.category === "evaluation" ? "Evaluación" : KIND_LABEL.main!)

export function DayLevel({ day, block, flags, load, today, athleteName, actions, onAdd, onStep, onRetry }: {
  day: string
  block: MesoBlock
  flags: readonly WeekFlag[]
  load: WeekLoad
  today: string
  athleteName: string
  actions: DayActions
  onAdd: (date: string) => void
  onStep: (dir: -1 | 1) => void
  onRetry: () => void
}) {
  const all = load.sessions
  const list = all ? orderDaySessions(daySessions(all, day)) : []
  const sum = all ? daySummary(all, day, today) : null
  const past = day < today
  const flag = flags.find((f) => f.date === day)
  const sub = sum
    ? sum.count === 0 ? "Sin entrenamientos" : `${sum.count} ${sum.count === 1 ? "entrenamiento" : "entrenamientos"}${sum.minutes > 0 ? ` · ${formatMinutes(sum.minutes)}` : ""} · ${sum.done} de ${sum.count} ${sum.done === 1 ? "hecho" : "hechos"}${sum.rpe ? ` · RPE máx. ${sum.rpe}` : ""}`
    : undefined
  return (
    <div className="zm-view zm-dayview">
      <LevelHead eyebrow={block.label} title={<>{dayTitle(day)}{day === today && <span className="zm-pill">Hoy</span>}</>} sub={sub} steps={<StepButtons label="Día" onStep={onStep} />}>
        {all && list.length > 0 && <span className="zm-dayring"><SegmentRing sessions={list} size={72} stroke={9} /></span>}
      </LevelHead>
      {flag && <div className="zm-banner"><span className={`zm-flag zm-flag-${flag.priority}`}>{flag.priority}</span><b>{flag.name}</b><span className="zm-muted">Competencia prioridad {flag.priority}</span></div>}
      {load.error && !all ? <LevelError onRetry={onRetry} what="el día" /> : !all ? <WeekSkeleton cells={3} /> : list.length === 0 ? (
        <div className="zm-empty">
          <p><b>Día sin entrenamientos</b></p>
          <p className="zm-muted">{past ? "No hubo entrenamiento programado." : `Descanso por ahora. Puedes asignar un entrenamiento a ${athleteName}.`}</p>
          <Button onClick={() => onAdd(day)}><PlusIcon aria-hidden />Agregar rutina</Button>
        </div>
      ) : (
        <ol className="zm-rl" aria-label={`Entrenamientos de ${athleteName}`}>
          {list.map((s, i) => {
            const g = groupOf(s)
            return (
              <Fragment key={`${s.id}`}>
                {(i === 0 || groupOf(list[i - 1]!) !== g) && <li className="zm-rg" aria-hidden>{g}</li>}
                <RoutineCard s={s} index={i} athleteName={athleteName} actions={actions} />
              </Fragment>
            )
          })}
          <li><button type="button" className="zm-add-big" onClick={() => onAdd(day)}><PlusIcon aria-hidden />Agregar rutina</button></li>
        </ol>
      )}
    </div>
  )
}

function RoutineCard({ s, index, athleteName, actions }: { s: ZoomSession; index: number; athleteName: string; actions: DayActions }) {
  const fill = segmentFill(s)
  const movable = canMove(s)
  const name = s.routineName ?? DISCIPLINE_NAME[s.discipline]
  return (
    <li className="zm-rc" data-sid={s.id} style={{ "--d": DISCIPLINE_VAR[s.discipline] } as React.CSSProperties} data-fill={fill} aria-label={zoomSessionLabel(s, athleteName)}>
      <span className="zm-rc-bar" aria-hidden />
      <div className="zm-rc-main">
        <div className="zm-rc-top">
          <span className="zm-rc-ord" aria-hidden>{index + 1}</span>
          <h3 className="zm-rc-t">{name}</h3>
          <span className="zm-st" data-fill={fill}><i className="zm-sw" data-fill={fill} aria-hidden />{SEGMENT_STATUS_TEXT[fill]}</span>
        </div>
        <p className="zm-rc-meta">
          <span className="zm-tag"><i aria-hidden />{DISCIPLINE_NAME[s.discipline]}</span>
          {s.scheduledTime && <span>a las {s.scheduledTime}</span>}
          {s.durationMinutes ? <span>{formatMinutes(s.durationMinutes)}</span> : null}
          {s.rpe ? <span className="zm-rpe">RPE <b>{s.rpe}</b></span> : null}
          {s.hasComment && <span className="zm-cmt"><MessageSquareIcon aria-hidden />Con comentario</span>}
          {s.athleteCount > 1 && <span>Compartida con {s.athleteCount - 1} {s.athleteCount === 2 ? "atleta" : "atletas"}</span>}
        </p>
      </div>
      <div className="zm-rc-acts">
        <button type="button" className="zm-act" onClick={() => actions.onView(s)}><EyeIcon aria-hidden />Ver</button>
        <button type="button" className="zm-act" disabled={!canEdit(s)} title={canEdit(s) ? "Edita solo esta copia; la plantilla no cambia" : "Solo se editan entrenamientos de fuerza planeados"} onClick={() => actions.onEdit(s)}><PencilIcon aria-hidden />Editar</button>
        <button type="button" className="zm-act" disabled={!movable} title={movable ? undefined : "Solo se mueven las pendientes"} onClick={() => actions.onMove(s)}><MoveRightIcon aria-hidden />Mover</button>
        <button type="button" className="zm-act" disabled={!s.routineId} onClick={() => actions.onDuplicate(s)}><CopyIcon aria-hidden />Duplicar</button>
        <button type="button" className="zm-act zm-act-danger" disabled={s.status === "completed"} title={s.status === "completed" ? "Una sesión hecha no se elimina" : undefined} onClick={() => actions.onDelete(s)}><Trash2Icon aria-hidden />Eliminar</button>
      </div>
    </li>
  )
}
