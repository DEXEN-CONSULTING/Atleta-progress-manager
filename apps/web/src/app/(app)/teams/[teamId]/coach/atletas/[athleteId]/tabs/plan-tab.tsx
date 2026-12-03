"use client"

// Expediente del atleta · pestaña Plan (T1.4): plan activo, semana N de M, tira de semanas con carga
// programada vs hecha (ECO con modelo vigente, si no minutos) y sesiones de la semana en curso.

import { Card, Pill, StatusMark } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { trpc } from "@/lib/trpc/client"
import type { LoadModel } from "@atleta/endurance"
import type { DashboardHome } from "../../../inicio/inicio-logic"
import { shortDate } from "../../../inicio/inicio-logic"
import { type AthleteWeek, DISC_LABEL, STATUS_TEXT, distanceText, durationText, markOf, rangeLabel } from "../atleta-logic"
import {
  type PlanScheduleWeek, headline, loadText, phaseOf, planWeeks, stripBars, templateHref, unifyUnit, unitLabel, weekLoadOf, weekSessionList,
} from "./plan-logic"
import "./plan.css"

export function PlanTab({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const homeQ = trpc.dashboard.home.useQuery({ teamId })
  const home = homeQ.data as DashboardHome | undefined
  const meso = home?.athletes.find((a) => a.athleteId === athleteId)?.mesocycle ?? null

  if (homeQ.isLoading) return <Skeleton />
  if (homeQ.isError || !home) return <ErrorCard onRetry={() => homeQ.refetch()} />
  if (!meso) {
    return (
      <Card className="pl-state" aria-label="Sin plan activo">
        <h2 className="pl-h">Sin plan activo</h2>
        <p className="pl-muted">Este atleta no tiene un plan en curso esta semana.</p>
        <div><Pill href={`/teams/${teamId}/coach/constructor`}>Ir al constructor</Pill></div>
      </Card>
    )
  }
  return <PlanBody teamId={teamId} athleteId={athleteId} home={home} meso={meso} />
}

function PlanBody({ teamId, athleteId, home, meso }: {
  teamId: string
  athleteId: string
  home: DashboardHome
  meso: NonNullable<DashboardHome["athletes"][number]["mesocycle"]>
}) {
  const planQ = trpc.plans.get.useQuery({ planId: meso.planId })
  const modelQ = trpc.loadModel.get.useQuery({ teamId })
  const refs = planWeeks(home.week.from, meso.week, meso.totalWeeks)
  const weekQs = trpc.useQueries((t) => refs.map((r) => t.insights.athleteWeek({ teamId, athleteId, from: r.from, to: r.to })))

  if (planQ.isLoading || modelQ.isLoading || weekQs.every((q) => q.isLoading)) return <Skeleton />
  const current = weekQs[meso.week - 1]
  if (planQ.isError || modelQ.isError || !current || current.isError || !current.data) {
    return <ErrorCard onRetry={() => { planQ.refetch(); modelQ.refetch(); weekQs.forEach((q) => q.refetch()) }} />
  }

  const model = (modelQ.data?.method === "eco" ? modelQ.data.model : null) as LoadModel | null
  const loads = weekQs.map((q) => (q.data ? weekLoadOf(q.data as AthleteWeek, model) : null))
  const unit = unifyUnit(loads)
  const bars = stripBars(refs, loads, unit)
  const schedule = (planQ.data?.schedule ?? []) as PlanScheduleWeek[]
  const phase = phaseOf(schedule, meso.week)
  const sessions = weekSessionList((current.data as AthleteWeek).sessions)
  const href = templateHref(teamId, meso.planId)
  const anyEstimated = loads.some((l) => l?.estimated)

  return (
    <div className="pl-stack">
      <Card className="pl-head" aria-label="Plan activo">
        <div>
          <h2 className="pl-title">{meso.planName}</h2>
          <p className="pl-muted">{headline(meso.planName, meso.week, meso.totalWeeks)}{phase ? ` · ${phase}` : ""}</p>
        </div>
        <div className="pl-grow" />
        {href && <Pill href={href}>Editar plantilla</Pill>}
      </Card>

      <Card aria-labelledby="pl-semanas">
        <h2 id="pl-semanas" className="pl-h">Semanas del mesociclo</h2>
        <ol className="pl-strip">
          {bars.map((b) => (
            <li
              key={b.n}
              className={`pl-wk${b.state === "current" ? " pl-wk-cur" : ""}`}
              aria-current={b.state === "current" ? "step" : undefined}
              aria-label={`Semana ${b.n}${b.state === "current" ? " (actual)" : ""}: ${b.ready ? loadText(b, unit) : "sin datos"}`}
            >
              <div className="pl-bars" aria-hidden>
                <span className="pl-bar pl-bar-plan" style={{ height: `${b.plannedPct}%` }} />
                <span className="pl-bar pl-bar-done" style={{ height: `${b.donePct}%` }} />
              </div>
              <span className="pl-wk-n cu-num">S{b.n}</span>
              <span className="pl-wk-v">{b.ready ? `${Math.round(b.done)} / ${Math.round(b.planned)}` : "—"}</span>
            </li>
          ))}
        </ol>
        <div className="pl-legend">
          <span><i style={{ background: "var(--cu-phase-1)" }} />Programado</span>
          <span><i style={{ background: "var(--cu-ink)" }} />Hecho</span>
          <span>Unidad: {unitLabel(unit)}{unit === "eco" && anyEstimated ? " (estimado)" : ""}</span>
        </div>
      </Card>

      <Card aria-labelledby="pl-sesiones">
        <h2 id="pl-sesiones" className="pl-h">Esta semana · {rangeLabel(refs[meso.week - 1]!.from, refs[meso.week - 1]!.to)}</h2>
        {sessions.length === 0 ? (
          <p className="pl-muted">Sin sesiones programadas esta semana.</p>
        ) : (
          <ul className="pl-list">
            {sessions.map((s) => {
              const mark = markOf(s.status)!
              const meta = [DISC_LABEL[s.discipline], durationText(s.estimate?.durationSeconds), distanceText(s.estimate?.distanceMeters)].filter(Boolean).join(" · ")
              return (
                <li key={s.id} className="pl-ses" style={{ borderLeftColor: DISCIPLINE_VAR[s.discipline] }}>
                  <span className="pl-ses-date">{shortDate(s.date)}</span>
                  <span className="pl-ses-name">
                    {s.name ?? DISC_LABEL[s.discipline]}
                    <span className="pl-muted" style={{ display: "block", marginTop: 0 }}>{meta}</span>
                  </span>
                  <StatusMark status={mark} size={16} label={STATUS_TEXT[s.status]} />
                  <span>{STATUS_TEXT[s.status]}</span>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}

function Skeleton() {
  return (
    <div className="pl-stack" aria-busy="true" aria-label="Cargando plan">
      <div className="pl-skel" />
      <div className="pl-skel" />
    </div>
  )
}

function ErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <Card className="pl-state" aria-label="Error al cargar el plan">
      <h2 className="pl-h">No pudimos cargar el plan</h2>
      <p className="pl-muted">Revisa tu conexión e inténtalo de nuevo.</p>
      <div><Pill onClick={onRetry}>Reintentar</Pill></div>
    </Card>
  )
}
