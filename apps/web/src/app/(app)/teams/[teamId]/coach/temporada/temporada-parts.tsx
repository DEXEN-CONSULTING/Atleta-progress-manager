"use client"

// Piezas compartidas de la Línea de temporada (T4.4): leyenda, estados vacío/error/carga y marca de prioridad.

import { Button, Card, KpiSkeleton, Skeleton } from "@/components/coach-ui"
import { PHASE_LABEL, PHASE_ORDER, PHASE_VAR, PRIORITY_LABEL, phaseInkIsLight, type Priority } from "./logic"

/** Marca de prioridad por forma y letra (no solo color): A acento, B tinta, C hueca. */
export function PriorityMark({ priority }: { priority: Priority }) {
  return (
    <span className={`te-prio te-prio-${priority}`} role="img" aria-label={`Prioridad ${priority}, ${PRIORITY_LABEL[priority].toLowerCase()}`}>
      <span aria-hidden>{priority}</span>
    </span>
  )
}

export function Legend() {
  return (
    <ul className="te-legend" aria-label="Leyenda">
      {PHASE_ORDER.map((k) => (
        <li key={k}>
          <i className="te-sw" style={{ background: PHASE_VAR[k], borderColor: phaseInkIsLight(k) ? "transparent" : undefined }} aria-hidden />
          {PHASE_LABEL[k]}
        </li>
      ))}
      <li><PriorityMark priority="A" /> objetivo</li>
      <li><PriorityMark priority="B" /> importante</li>
      <li><PriorityMark priority="C" /> preparación</li>
      <li><i className="te-diamond" aria-hidden /> Test</li>
    </ul>
  )
}

export function StateCard({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Card className="te-state" aria-label={title}>
      <h2 className="te-h">{title}</h2>
      <p className="te-muted">{children}</p>
      {action && <div>{action}</div>}
    </Card>
  )
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <StateCard title="No se pudo cargar la temporada" action={<Button variant="secondary" onClick={onRetry}>Reintentar</Button>}>
      Revisa tu conexión e inténtalo de nuevo.
    </StateCard>
  )
}

export function SeasonSkeleton() {
  return (
    <div className="te-stack" aria-busy="true" aria-label="Cargando temporada">
      <Skeleton width={260} height={28} />
      <div className="te-kpis">{[0, 1, 2, 3].map((i) => <KpiSkeleton key={i} />)}</div>
      <Card className="te-board-card"><Skeleton height={220} /></Card>
    </div>
  )
}
