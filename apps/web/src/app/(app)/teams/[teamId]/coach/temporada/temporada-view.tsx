"use client"

// Temporada del equipo (T4.4, V25): un carril por atleta con sus fases (rampa de grises, V29) y, arriba, la fila de
// competencias con cuántos atletas van. Solo lectura. En móvil, una tarjeta por atleta (variante vertical simple).

import { Card, HeroNumber, Pill } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { useMemo, useState, type CSSProperties } from "react"
import { AplicarPlantillaButton } from "./plantilla-dialogs"
import { Legend, PriorityMark, SeasonSkeleton, StateCard, ErrorState } from "./temporada-parts"
import {
  PHASE_LABEL, PHASE_VAR, dayFraction, dayLabel, monthTicks, phaseInkIsLight, rangeLabel, teamAxis, teamEventMarks, teamSummary, buildLanes, weeksUntil,
  type Lane, type SeasonDetail, type SeasonSummary, type TeamEventRow, type TimeAxis,
} from "./logic"
import "./temporada.css"

export function TemporadaView({ teamId }: { teamId: string }) {
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const listQ = trpc.seasons.list.useQuery({ teamId, status: "active" })
  const seasons = (listQ.data ?? []) as SeasonSummary[]
  const detailQs = trpc.useQueries((t) => seasons.map((s) => t.seasons.get({ teamId, seasonId: s.id })))
  const eventsQ = trpc.events.list.useQuery({ teamId })
  const membersQ = trpc.teams.members.useQuery({ teamId })

  if (listQ.isLoading) return <SeasonSkeleton />
  if (listQ.isError) return <ErrorState onRetry={() => listQ.refetch()} />
  if (seasons.length === 0) {
    return (
      <div className="te-stack">
        <div><AplicarPlantillaButton teamId={teamId} /></div>
        <StateCard title="Aún no hay temporadas activas">
          Cuando un atleta tenga una temporada activa verás aquí sus fases y las competencias del equipo en una sola línea de tiempo.
        </StateCard>
      </div>
    )
  }
  if (detailQs.some((q) => q.isLoading) || membersQ.isLoading || eventsQ.isLoading) return <SeasonSkeleton />
  const failed = detailQs.find((q) => q.isError) ?? (eventsQ.isError ? eventsQ : null) ?? (membersQ.isError ? membersQ : null)
  if (failed) return <ErrorState onRetry={() => { listQ.refetch(); detailQs.forEach((q) => q.refetch()); eventsQ.refetch(); membersQ.refetch() }} />

  const details = detailQs.map((q) => q.data as SeasonDetail | undefined).filter((d): d is SeasonDetail => !!d)
  const names: Record<string, string> = {}
  for (const m of membersQ.data ?? []) names[m.userId] = m.userName
  return <Board teamId={teamId} today={today} details={details} names={names} events={(eventsQ.data ?? []) as TeamEventRow[]} />
}

function Board({ teamId, today, details, names, events }: {
  teamId: string
  today: string
  details: SeasonDetail[]
  names: Record<string, string>
  events: TeamEventRow[]
}) {
  const axis = teamAxis(details)!
  const lanes = useMemo(() => buildLanes(details, names, axis, today), [details, names, axis, today])
  const marks = useMemo(() => teamEventMarks(events, axis, new Set(details.map((d) => d.id))), [events, axis, details])
  const sum = teamSummary(lanes, marks, today)
  const todayX = today >= axis.from && today <= axis.to ? dayFraction(today, axis) : null
  const href = (athleteId: string) => `/teams/${teamId}/coach/temporada/atleta/${athleteId}`

  return (
    <div className="te-stack">
      <div className="tpl-actions">
        <p className="te-muted">{rangeLabel(axis.from, axis.to)} · {lanes.length} {lanes.length === 1 ? "temporada activa" : "temporadas activas"}</p>
        <AplicarPlantillaButton teamId={teamId} />
      </div>

      <Card className="te-heroes" aria-label="Resumen del equipo">
        <HeroNumber label="Atletas con temporada" value={sum.athletes} />
        <HeroNumber label="Con competencia A" value={sum.anchors} />
        <div>
          <HeroNumber label="Próxima competencia" value={sum.next ? (weeksUntil(sum.next.eventDate, today) ?? 0) : null} unit="sem" />
          <p className="te-sub">{sum.next ? `${sum.next.name} · ${dayLabel(sum.next.eventDate)} · ${sum.next.count} ${sum.next.count === 1 ? "atleta" : "atletas"}` : "Sin competencias próximas"}</p>
        </div>
      </Card>

      <Card className="te-desktop" aria-label="Línea de tiempo del equipo">
        <div className="te-board" style={todayX === null ? undefined : ({ "--te-today": todayX } as CSSProperties)}>
          <div className="te-label te-label-head">Mes</div>
          <Axis axis={axis} />
          <div className="te-label">Competencias<small>atletas que van</small></div>
          <div className="te-track te-events">
            {marks.map((m) => (
              <span key={m.id} className="te-ev" style={{ left: `${m.x * 100}%` }} title={`${m.name} · ${dayLabel(m.eventDate)} · ${m.count} ${m.count === 1 ? "atleta" : "atletas"}`}>
                <span className={`te-prio ${m.hasA ? "te-prio-A" : "te-prio-C"}`} aria-hidden><span>{m.hasA ? "A" : ""}</span></span>
                <span className={`te-ev-count${m.hasA ? " te-ev-count-a" : ""}`}>{m.count}</span>
                <span className="te-sr">{`${m.name}, ${dayLabel(m.eventDate)}, ${m.count} atletas`}</span>
              </span>
            ))}
            {marks.length === 0 && <span className="te-muted te-ev-empty">Sin competencias en este periodo</span>}
          </div>
          {lanes.map((l) => <LaneRow key={l.season.id} lane={l} axis={axis} href={href(l.season.athleteId)} />)}
          {todayX !== null && <div className="te-today" aria-hidden><span>Hoy</span></div>}
        </div>
        <Legend />
      </Card>

      <div className="te-mobile">
        {lanes.map((l) => <LaneCard key={l.season.id} lane={l} href={href(l.season.athleteId)} />)}
      </div>
    </div>
  )
}

function Axis({ axis }: { axis: TimeAxis }) {
  return (
    <div className="te-track te-axis" aria-hidden>
      {monthTicks(axis).map((t) => (
        <span key={t.date} className="te-tick" style={{ left: `${t.left * 100}%` }}>{t.label}</span>
      ))}
    </div>
  )
}

function LaneRow({ lane, axis, href }: { lane: Lane; axis: TimeAxis; href: string }) {
  return (
    <>
      <a className="te-label te-name" href={href}>{lane.name}</a>
      <div className="te-track te-lane">
        {lane.spans.map((p) => (
          <span
            key={p.id}
            className="te-phase"
            style={{ left: `${p.left * 100}%`, width: `${p.width * 100}%`, background: PHASE_VAR[p.kind], color: phaseInkIsLight(p.kind) ? "#fff" : "var(--cu-ink)" }}
            title={`${PHASE_LABEL[p.kind]} · ${dayLabel(p.startDate)} – ${dayLabel(p.endDate)}`}
          >
            <span className="te-phase-text">{PHASE_LABEL[p.kind]}</span>
          </span>
        ))}
        {lane.spans.length === 0 && <span className="te-muted te-lane-empty">Sin fases</span>}
        {lane.marks.map((m) => (
          <span key={m.eventId} className={`te-tickmark te-tickmark-${m.priority}`} style={{ left: `${m.x * 100}%` }} title={`${m.priority} · ${m.name} · ${dayLabel(m.eventDate)}`} />
        ))}
      </div>
    </>
  )
}

function LaneCard({ lane, href }: { lane: Lane; href: string }) {
  const { season, current, anchor, weeksToAnchor } = lane
  return (
    <Card className="te-lane-card" aria-label={lane.name}>
      <div className="te-lane-card-head">
        <h2 className="te-h te-h-sm">{lane.name}</h2>
        <Pill href={href}>Ver temporada</Pill>
      </div>
      <p className="te-muted">{season.name} · {rangeLabel(season.startDate, season.endDate)}</p>
      <p className="te-line">
        {current ? (
          <span className="te-chip" style={{ background: PHASE_VAR[current.kind], color: phaseInkIsLight(current.kind) ? "#fff" : "var(--cu-ink)" }}>{PHASE_LABEL[current.kind]}</span>
        ) : (
          <span className="te-muted">Sin fase hoy</span>
        )}
      </p>
      <p className="te-line">
        {anchor ? (
          <>
            <PriorityMark priority="A" /> <span><b>{anchor.name}</b> · {dayLabel(anchor.eventDate)}{weeksToAnchor !== null && ` · en ${weeksToAnchor} sem`}</span>
          </>
        ) : (
          <span className="te-muted">Sin competencia A</span>
        )}
      </p>
    </Card>
  )
}
