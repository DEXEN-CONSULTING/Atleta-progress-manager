"use client"

// Piezas compartidas por los niveles del zoom: encabezado con navegación, indicadores, estados de carga y error.

import { Button, Card, Skeleton } from "@/components/coach-ui"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import type { ReactNode } from "react"

export function StepButtons({ label, onStep }: { label: string; onStep: (dir: -1 | 1) => void }) {
  return (
    <span className="zm-steps" role="group" aria-label={label}>
      <button type="button" className="zm-icon-btn zm-icon-btn-line" aria-label={`${label} anterior`} onClick={() => onStep(-1)}><ChevronLeftIcon aria-hidden /></button>
      <button type="button" className="zm-icon-btn zm-icon-btn-line" aria-label={`${label} siguiente`} onClick={() => onStep(1)}><ChevronRightIcon aria-hidden /></button>
    </span>
  )
}

export function LevelHead({ eyebrow, title, sub, steps, children }: { eyebrow: ReactNode; title: ReactNode; sub?: ReactNode; steps: ReactNode; children?: ReactNode }) {
  return (
    <header className="zm-head">
      <div className="zm-head-main">
        <p className="zm-eyebrow">{eyebrow}</p>
        <h2 className="zm-title" tabIndex={-1} data-zm-focus>{title}</h2>
        {sub ? <p className="zm-sub">{sub}</p> : null}
      </div>
      {children}
      {steps}
    </header>
  )
}

export function Kpi({ label, value, tone }: { label: string; value: string; tone?: "good" | "mid" | "low" | "none" }) {
  return <div className="zm-kpi"><small>{label}</small><b data-tone={tone ?? "none"}>{value}</b></div>
}

export function LevelError({ onRetry, what = "la semana" }: { onRetry: () => void; what?: string }) {
  return (
    <Card className="zm-state">
      <p role="alert"><b>No se pudo cargar {what}.</b></p>
      <div><Button variant="secondary" onClick={onRetry}>Reintentar</Button></div>
    </Card>
  )
}

export function WeekSkeleton({ cells = 7 }: { cells?: number }) {
  return (
    <div className="zm-skel" aria-busy="true" aria-label="Cargando">
      <Skeleton height={44} />
      <div className="zm-skel-grid">{Array.from({ length: cells }, (_, i) => <Skeleton key={i} height={170} />)}</div>
    </div>
  )
}
