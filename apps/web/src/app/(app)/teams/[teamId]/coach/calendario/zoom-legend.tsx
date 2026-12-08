"use client"

// Leyenda compacta y plegable: regla de los anillos (color = disciplina, relleno = estado), fondo del día y anillo de la semana.

import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { MessageSquareIcon } from "lucide-react"
import { DISCIPLINE_NAME } from "./logic"
import { SegmentRing, WeekRing } from "./zoom-rings"
import { SEGMENT_STATUS_HINT, SEGMENT_STATUS_TEXT, type SegmentFill, type ZoomSession } from "./zoom-logic"

const FILLS: SegmentFill[] = ["done", "partial", "pending", "skipped", "missed"]
const sample = (fill: SegmentFill): ZoomSession => ({
  id: `legend-${fill}`, date: "2000-01-01", scheduledTime: null, discipline: "run", routineId: null, routineName: null, category: "training", kind: "main", position: 0,
  status: fill === "done" ? "completed" : fill === "partial" ? "pending" : fill, athleteCount: 1, rpe: null, partial: fill === "partial", hasComment: false, durationMinutes: null,
})

export function ZoomLegend() {
  return (
    <details className="zm-legend">
      <summary>Cómo leer los anillos</summary>
      <div className="zm-legend-body">
        <div className="zm-lg">
          <b>Día: un arco por entrenamiento</b>
          <span>Desde las 12 en punto, en orden. El color es la disciplina y el relleno, el estado.</span>
          <div className="zm-lg-row">
            {FILLS.map((f) => <span key={f} className="zm-lg-i" title={SEGMENT_STATUS_HINT[f]}><SegmentRing sessions={[sample(f)]} size={24} stroke={4.5} />{SEGMENT_STATUS_TEXT[f]}</span>)}
          </div>
          <span className="zm-lg-note">
            <b>Saltada</b>: {SEGMENT_STATUS_HINT.skipped.toLowerCase()} (lo avisó). <b>No hecha</b>: {SEGMENT_STATUS_HINT.missed.toLowerCase()} (no hay noticia; conviene preguntar). Las dos cuentan igual en el cumplimiento.
          </span>
          <div className="zm-lg-row">
            {(["strength", "swim", "bike", "run"] as const).map((d) => <span key={d} className="zm-lg-i"><i className="zm-dot" style={{ background: DISCIPLINE_VAR[d] }} aria-hidden />{DISCIPLINE_NAME[d]}</span>)}
          </div>
        </div>
        <div className="zm-lg">
          <b>Fondo del día</b>
          <div className="zm-lg-row">
            <span className="zm-lg-i"><i className="zm-bg" aria-hidden />Neutro o por venir</span>
            <span className="zm-lg-i"><i className="zm-bg" data-tone="done" aria-hidden />Todo hecho</span>
            <span className="zm-lg-i"><i className="zm-bg" data-tone="warn" aria-hidden />Algo sin hacer</span>
            <span className="zm-lg-i"><i className="zm-bg" data-tone="today" aria-hidden />Hoy</span>
            <span className="zm-lg-i"><i className="zm-bg" data-tone="empty" aria-hidden />Vacío (+ para asignar)</span>
          </div>
          <div className="zm-lg-row">
            <span className="zm-lg-i"><MessageSquareIcon className="zm-dc-cmt" aria-hidden />Comentario del atleta</span>
            <span className="zm-lg-i"><span className="zm-dc-rpe" aria-hidden>7</span>RPE más alto del día</span>
            <span className="zm-lg-i"><span className="zm-flag zm-flag-A" aria-hidden>A</span><span className="zm-flag zm-flag-B" aria-hidden>B</span><span className="zm-flag zm-flag-C" aria-hidden>C</span>Competencia</span>
            <span className="zm-lg-i"><span className="zm-lg-pin" aria-hidden>A</span>Competencia en la línea de tiempo compacta</span>
          </div>
        </div>
        <div className="zm-lg">
          <b>Semana: doble anillo</b>
          <div className="zm-lg-row">
            <span className="zm-lg-i"><WeekRing outer={0.75} inner={0} size={24} />Exterior: cumplimiento</span>
            <span className="zm-lg-i"><WeekRing outer={0} inner={0.6} size={24} />Interior: tiempo hecho / planeado</span>
          </div>
        </div>
      </div>
    </details>
  )
}
