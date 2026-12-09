"use client"

// Expediente del atleta · pestaña Historial (T1.7, V42): opción A (línea de semanas: barras programado/hecho y
// línea de cumplimiento) con el detalle de B al abrir una semana (cifras por disciplina y sesiones por día).

import { Button, Card, KpiCard, KpiSkeleton, LineChart, Pill, PlannedDoneBars, Reveal, Skeleton, StatusMark, Table } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { trpc } from "@/lib/trpc/client"
import { useState } from "react"
import { DISC_LABEL, STATUS_TEXT, distanceText, durationText, markOf } from "../atleta-logic"
import {
  DEFAULT_RANGE, RANGES, chartBars, complianceSeries, detailPeriods, hasEstimated, historyRange, isEmptyHistory, loadMetric, loadText,
  minutesOf, periodLabel, periodTitle, summarize, zonesText, type AthleteHistory, type HistoryPeriod, type RangeKey,
} from "./historial-logic"
import "./historial.css"

export type HistorialTabProps = { teamId: string; athleteId: string }

export function HistorialTab({ teamId, athleteId }: HistorialTabProps) {
  const [rangeKey, setRangeKey] = useState<RangeKey>(DEFAULT_RANGE)
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const range = historyRange(today, rangeKey)
  const q = trpc.insights.athleteHistory.useQuery({ teamId, athleteId, from: range.from, to: range.to })

  return (
    <div className="hi-stack">
      <div className="hi-ranges" role="group" aria-label="Rango del historial">
        {RANGES.map((r) => (
          <Pill key={r.key} variant={r.key === rangeKey ? "active" : "neutral"} onClick={() => setRangeKey(r.key)}>{r.label}</Pill>
        ))}
      </div>
      {q.isLoading ? (
        <div className="hi-stack" aria-busy="true" aria-label="Cargando historial">
          <div className="hi-heroes"><KpiSkeleton /><KpiSkeleton /><KpiSkeleton /></div>
          <Skeleton height={260} radius={24} />
          <Skeleton height={180} radius={24} />
        </div>
      ) : q.isError || !q.data ? (
        <Card className="hi-state" aria-label="Error">
          <h2 className="hi-h">No se pudo cargar el historial</h2>
          <p className="hi-muted">Revisa tu conexión e inténtalo de nuevo.</p>
          <div><Button variant="secondary" onClick={() => q.refetch()}>Reintentar</Button></div>
        </Card>
      ) : isEmptyHistory(q.data as AthleteHistory) ? (
        <Card className="hi-state" aria-label="Sin historial">
          <h2 className="hi-h">Sin sesiones en este rango</h2>
          <p className="hi-muted">Cuando el atleta tenga entrenamientos programados o hechos aparecerán aquí. Prueba con un rango más amplio.</p>
        </Card>
      ) : (
        <HistoryBody history={q.data as AthleteHistory} />
      )}
    </div>
  )
}

function HistoryBody({ history }: { history: AthleteHistory }) {
  const s = summarize(history)
  const metric = loadMetric(history.periods)
  const unit = metric === "eco" ? "ECOs" : "min"
  const periods = detailPeriods(history)
  const [open, setOpen] = useState<string | null>(null)
  const labels = history.periods.map((p) => periodLabel(p, history.granularity))
  const per = history.granularity === "week" ? "semana" : "mes"

  return (
    <>
      <Reveal index={0} className="hi-heroes">
        <div className="hi-kpi-wrap">
          <KpiCard label="Cumplimiento" value={s.compliance} unit="%" emptyHint="Sin sesiones exigibles en este rango." />
          <p className="hi-kpi-note">{s.completed} de {s.planned} sesiones</p>
        </div>
        <KpiCard label="RPE medio" value={s.rpe} decimals={1} emptyHint="Sin RPE registrado en este rango." />
        <KpiCard label="Minutos hechos" value={s.minutes} emptyHint="Sin minutos hechos en este rango." />
      </Reveal>

      <Reveal index={1}><Card aria-labelledby="hi-carga">
        <h2 id="hi-carga" className="hi-h">Carga por {per}</h2>
        <div className="hi-scroll">
          <div className="hi-chart">
            <PlannedDoneBars data={chartBars(history, metric)} title={`Carga programada y hecha por ${per}`} unit={unit} width={760} height={200} />
          </div>
        </div>
        <p className="hi-legend">
          <span><span className="hi-swatch" style={{ background: "var(--cu-phase-1)" }} aria-hidden />Programado ({unit})</span>
          <span><span className="hi-swatch" style={{ background: "var(--cu-ink)" }} aria-hidden />Hecho ({unit})</span>
          <span><span className="hi-swatch" style={{ background: "var(--cu-accent)" }} aria-hidden />{per === "semana" ? "Semana" : "Mes"} actual</span>
        </p>
        {metric === "minutes" && <p className="hi-muted">Sin modelo de carga ECO en todo el rango: las barras muestran minutos y el detalle usa sRPE.</p>}
      </Card></Reveal>

      <Reveal index={2}><Card aria-labelledby="hi-cumpl">
        <h2 id="hi-cumpl" className="hi-h">Cumplimiento por {per}</h2>
        <div className="hi-scroll">
          <div className="hi-chart">
            <LineChart values={complianceSeries(history)} labels={labels} title={`Cumplimiento por ${per}`} unit="%" width={760} height={120} />
          </div>
        </div>
        <p className="hi-muted">Los {per === "semana" ? "semanas" : "meses"} sin nada exigible quedan sin punto.</p>
      </Card></Reveal>

      <Reveal index={3}><Card aria-labelledby="hi-detalle">
        <h2 id="hi-detalle" className="hi-h">Detalle por {per}</h2>
        <ul className="hi-list" data-stagger>
          {periods.map((p) => {
            const key = p.from
            const expanded = open === key
            return (
              <li key={key} className="hi-item">
                <button type="button" className="hi-row" aria-expanded={expanded} aria-controls={`hi-d-${key}`} onClick={() => setOpen(expanded ? null : key)}>
                  <span className="hi-cell hi-row-title">
                    {periodTitle(p, history.granularity)}{p.current ? " · actual" : ""}
                  </span>
                  <span className="hi-cell cu-num">{p.compliancePct === null ? "—" : `${Math.round(p.compliancePct)}%`}<small>cumplimiento</small></span>
                  <span className="hi-cell cu-num">{loadText(p.load, p.load.method)}<small>{hasEstimated(p) ? "carga hecha (estimada)" : "carga hecha"}</small></span>
                  <span className="hi-cell cu-num">{p.rpe.mean === null ? "—" : p.rpe.mean.toLocaleString("es-MX")}<small>RPE medio{p.rpe.ecs != null ? ` · ECS ${p.rpe.ecs.toLocaleString("es-MX")}` : ""}</small></span>
                  <span className="hi-chev" aria-hidden>▾</span>
                </button>
                {expanded && <PeriodDetail id={`hi-d-${key}`} period={p} />}
              </li>
            )
          })}
        </ul>
      </Card></Reveal>
    </>
  )
}

function PeriodDetail({ id, period: p }: { id: string; period: HistoryPeriod }) {
  return (
    <div id={id} className="hi-detail">
      <p className="hi-muted">
        {p.sessions.completed} hechas · {p.sessions.skipped} saltadas · {p.sessions.overdue} no hechas · {p.sessions.pending - p.sessions.overdue} por venir · {minutesOf(p.minutes)}
        {p.load.method === "srpe" ? " · carga en sRPE" : ""}
        {hasEstimated(p) ? " · con duraciones estimadas" : ""}
      </p>
      {p.disciplines.length > 0 && (
        <Table label="Detalle por disciplina" className="hi-table">
          <thead><tr><th scope="col">Disciplina</th><th scope="col">Sesiones</th><th scope="col">Minutos</th><th scope="col">Zonas (min hechos)</th></tr></thead>
          <tbody>
            {p.disciplines.map((d) => (
              <tr key={d.discipline}>
                <th scope="row"><span className="hi-dot" style={{ background: DISCIPLINE_VAR[d.discipline] }} aria-hidden />{DISC_LABEL[d.discipline]}</th>
                <td>{d.sessions.completed}/{d.sessions.planned}</td>
                <td>{d.minutes ? `${Math.round(d.minutes.completed)}/${Math.round(d.minutes.planned)}` : "—"}</td>
                <td>{zonesText(d.byZone) ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <ul className="hi-ses" aria-label="Sesiones" data-stagger>
        {p.sessionList.map((s) => {
          const mark = markOf(s.status)
          const meta = [durationText(s.estimate?.durationSeconds), distanceText(s.estimate?.distanceMeters), s.rpe !== null ? `RPE ${s.rpe}${s.ecs != null ? ` · ECS ${s.ecs}` : ""}` : null, s.load && s.load.completed !== null && s.status === "completed" ? loadText(s.load, p.load.method) : null].filter(Boolean)
          return (
            <li key={s.id}>
              <span className="hi-ses-date cu-num">{s.date.slice(8)}/{s.date.slice(5, 7)}</span>
              {mark && <StatusMark status={mark} size={16} label={STATUS_TEXT[s.status]} />}
              <span className="hi-ses-name">{s.name ?? DISC_LABEL[s.discipline]}</span>
              <span className="hi-muted">{DISC_LABEL[s.discipline]} · {STATUS_TEXT[s.status]}{meta.length ? ` · ${meta.join(" · ")}` : ""}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
