"use client"

// Planificación · Temporada del equipo (T4.4, V25): pestañas "Temporada | Semana del equipo".
// Temporada: un carril por atleta con fases (rampa de grises, V29), mesociclo vigente, banderas de competencia y línea de hoy;
// arriba, la fila de competencias con cuántos atletas van. En móvil el timeline hace scroll horizontal y, bajo 720 px,
// una tarjeta por atleta (V30 C). Solo lectura salvo crear temporada / aplicar plantilla.

import { Button, Card, KpiCard, KpiSkeleton, Reveal, Skeleton, Tabs } from "@/components/coach-ui"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { CalendarCheckIcon, FlagIcon, UsersIcon } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useMemo, useState, type CSSProperties } from "react"
import { NuevaTemporadaButton } from "./nueva-temporada-dialog"
import { AplicarPlantillaButton } from "./plantilla-dialogs"
import { SemanaEquipo } from "./semana-equipo"
import { Legend, PriorityMark, ErrorState } from "./temporada-parts"
import {
  PHASE_LABEL, PHASE_VAR, addDays, dayFraction, dayLabel, monthTicks, phaseInkIsLight, rangeLabel, spanOf, teamAxis, teamEventMarks, teamSummary, buildLanes, mondayOf, weeksUntil,
  type Lane, type SeasonDetail, type SeasonSummary, type TeamEventRow, type TimeAxis,
} from "./logic"
import "./temporada.css"

type Tab = "temporada" | "semana"
type Meso = { name: string; start: string; end: string; week: number; totalWeeks: number }

export function TemporadaView({ teamId }: { teamId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const tab: Tab = params.get("tab") === "semana" ? "semana" : "temporada"
  const setTab = (next: Tab) => {
    if (next === "semana") return router.push(`/teams/${teamId}/coach/calendario`)
    const q = new URLSearchParams(params.toString())
    q.delete("tab")
    const qs = q.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  return (
    <div className="te-page">
      <div className="te-head-row">
        <Tabs label="Planificación" value={tab} onChange={(k) => setTab(k as Tab)} items={[{ key: "temporada", label: "Temporada" }, { key: "semana", label: "Semana del equipo" }]} />
        <div className="te-actions">
          <AplicarPlantillaButton teamId={teamId} />
          <NuevaTemporadaButton teamId={teamId} />
        </div>
      </div>
      {tab === "temporada" ? <TemporadaTab teamId={teamId} today={today} /> : <SemanaEquipo teamId={teamId} today={today} />}
    </div>
  )
}

function TemporadaTab({ teamId, today }: { teamId: string; today: string }) {
  const endurance = useFeature("endurance")
  const listQ = trpc.seasons.list.useQuery({ teamId, status: "active" })
  const seasons = (listQ.data ?? []) as SeasonSummary[]
  const detailQs = trpc.useQueries((t) => seasons.map((s) => t.seasons.get({ teamId, seasonId: s.id })))
  const eventsQ = trpc.events.list.useQuery({ teamId })
  const membersQ = trpc.teams.members.useQuery({ teamId })
  // Mesociclo vigente por atleta (solo con multideporte); si falla, el carril va sin franja de mesociclo
  const homeQ = trpc.dashboard.home.useQuery({ teamId }, { enabled: endurance, retry: false })

  if (listQ.isLoading) return <TemporadaSkeleton />
  if (listQ.isError) return <ErrorState onRetry={() => listQ.refetch()} />
  if (seasons.length === 0) return <EmptyTemporada teamId={teamId} today={today} />
  if (detailQs.some((q) => q.isLoading) || membersQ.isLoading || eventsQ.isLoading) return <TemporadaSkeleton />
  const failed = detailQs.find((q) => q.isError) ?? (eventsQ.isError ? eventsQ : null) ?? (membersQ.isError ? membersQ : null)
  if (failed) return <ErrorState onRetry={() => { listQ.refetch(); detailQs.forEach((q) => q.refetch()); eventsQ.refetch(); membersQ.refetch() }} />

  const details = detailQs.map((q) => q.data as SeasonDetail | undefined).filter((d): d is SeasonDetail => !!d)
  const names: Record<string, string> = {}
  for (const m of membersQ.data ?? []) names[m.userId] = m.userName
  const mesos: Record<string, Meso> = {}
  const monday = mondayOf(today)
  for (const a of (homeQ.data?.athletes ?? []) as { athleteId: string; mesocycle: { planName: string; week: number; totalWeeks: number } | null }[]) {
    if (!a.mesocycle) continue
    const start = addDays(monday, -(a.mesocycle.week - 1) * 7)
    mesos[a.athleteId] = { name: a.mesocycle.planName, start, end: addDays(start, a.mesocycle.totalWeeks * 7 - 1), week: a.mesocycle.week, totalWeeks: a.mesocycle.totalWeeks }
  }
  return <Board teamId={teamId} today={today} details={details} names={names} mesos={mesos} events={(eventsQ.data ?? []) as TeamEventRow[]} />
}

function Board({ teamId, today, details, names, mesos, events }: {
  teamId: string
  today: string
  details: SeasonDetail[]
  names: Record<string, string>
  mesos: Record<string, Meso>
  events: TeamEventRow[]
}) {
  const axis = teamAxis(details)!
  const lanes = useMemo(() => buildLanes(details, names, axis, today), [details, names, axis, today])
  const marks = useMemo(() => teamEventMarks(events, axis, new Set(details.map((d) => d.id))), [events, axis, details])
  const sum = teamSummary(lanes, marks, today)
  const todayX = today >= axis.from && today <= axis.to ? dayFraction(today, axis) : null
  const href = (athleteId: string) => `/teams/${teamId}/coach/temporada/atleta/${athleteId}`
  const nextWeeks = sum.next ? (weeksUntil(sum.next.eventDate, today) ?? 0) : null

  return (
    <div className="te-stack">
      <p className="te-muted">{rangeLabel(axis.from, axis.to)} · {lanes.length} {lanes.length === 1 ? "temporada activa" : "temporadas activas"}</p>

      <div className="te-kpis">
        <Reveal index={0}><KpiCard label="Atletas con temporada" icon={UsersIcon} value={sum.athletes} /></Reveal>
        <Reveal index={1}><KpiCard label="Con competencia A" icon={FlagIcon} value={sum.anchors} /></Reveal>
        <Reveal index={2}>
          <KpiCard label="Próxima competencia" icon={CalendarCheckIcon} value={nextWeeks} unit=" sem" emptyHint="Sin competencias próximas.">
            {sum.next && <p className="te-kpi-note">{sum.next.name} · {dayLabel(sum.next.eventDate)} · {sum.next.count} {sum.next.count === 1 ? "atleta" : "atletas"}</p>}
          </KpiCard>
        </Reveal>
      </div>

      <Reveal index={3} className="te-desktop">
        <Card className="te-board-card" aria-label="Línea de tiempo del equipo">
          <div className="te-scroll">
            <div className="te-board" style={todayX === null ? undefined : ({ "--te-today": todayX } as CSSProperties)}>
              <div className="te-label te-label-head">Mes</div>
              <Axis axis={axis} />
              <div className="te-label te-label-row">Competencias<small>atletas que van</small></div>
              <div className="te-track te-events">
                {marks.map((m) => (
                  <span key={m.id} className="te-ev" style={{ left: `${m.x * 100}%` }} title={`${m.name} · ${dayLabel(m.eventDate)} · ${m.count} ${m.count === 1 ? "atleta" : "atletas"}`}>
                    <span className={`te-flag ${m.hasA ? "te-flag-A" : "te-flag-C"}`} aria-hidden>{m.hasA ? "A" : ""}</span>
                    <span className={`te-ev-count${m.hasA ? " te-ev-count-a" : ""}`}>{m.count} {m.count === 1 ? "atleta" : "atletas"}</span>
                    <span className="te-sr">{`${m.name}, ${dayLabel(m.eventDate)}, ${m.count} atletas`}</span>
                  </span>
                ))}
                {marks.length === 0 && <span className="te-muted te-ev-empty">Sin competencias en este periodo</span>}
              </div>
              {lanes.map((l) => <LaneRow key={l.season.id} lane={l} axis={axis} href={href(l.season.athleteId)} meso={mesos[l.season.athleteId]} />)}
              {todayX !== null && <div className="te-today" aria-hidden><span>Hoy</span></div>}
            </div>
          </div>
          <Legend />
        </Card>
      </Reveal>

      <div className="te-mobile" data-stagger>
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

function LaneRow({ lane, axis, href, meso }: { lane: Lane; axis: TimeAxis; href: string; meso?: Meso }) {
  const mesoSpan = meso ? spanOf(meso.start, meso.end, axis) : null
  return (
    <>
      <a className="te-label te-name" href={href} title={lane.name}><span className="te-name-text">{lane.name}</span></a>
      <div className="te-track te-lane">
        {lane.spans.map((p) => (
          <span
            key={p.id}
            className="te-phase"
            style={{ left: `${p.left * 100}%`, width: `${p.width * 100}%`, background: PHASE_VAR[p.kind], color: phaseInkIsLight(p.kind) ? "#fff" : "var(--cu-ink)" }}
            title={`${PHASE_LABEL[p.kind]} · ${dayLabel(p.startDate)} – ${dayLabel(p.endDate)}`}
          >
            {p.width >= 0.09 && <span className="te-phase-text">{PHASE_LABEL[p.kind]}</span>}
          </span>
        ))}
        {lane.spans.length === 0 && <span className="te-muted te-lane-empty">Sin fases</span>}
        {mesoSpan && meso && (
          <span className="te-meso" style={{ left: `${mesoSpan.left * 100}%`, width: `${mesoSpan.width * 100}%` }} title={`Mesociclo · ${meso.name} · semana ${meso.week} de ${meso.totalWeeks}`} />
        )}
        {lane.marks.map((m) => (
          <span key={m.eventId} className={`te-tickmark te-tickmark-${m.priority}`} style={{ left: `${m.x * 100}%` }} title={`${m.priority} · ${m.name} · ${dayLabel(m.eventDate)}`}>
            <span className="te-tickmark-flag" aria-hidden>{m.priority === "A" ? "A" : ""}</span>
          </span>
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
        <Button variant="secondary" href={href}>Ver temporada</Button>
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

// ── Estados ─────────────────────────────────────────────────────────────────

/** Sin temporadas: explica y ofrece crear, con un timeline fantasma estático detrás. */
function EmptyTemporada({ teamId, today }: { teamId: string; today: string }) {
  const ghost = [[28, 22, 30, 20], [16, 30, 26, 28], [36, 20, 24, 20], [22, 28, 22, 28]]
  return (
    <div className="te-stack te-ghost-wrap">
      <Card className="te-board-card te-ghost" aria-hidden>
        <div className="te-ghost-axis">{["", "", "", "", ""].map((_, i) => <Skeleton key={i} width={40} height={10} />)}</div>
        {ghost.map((row, i) => (
          <div key={i} className="te-ghost-lane">
            <Skeleton width={110} height={12} />
            <div className="te-ghost-track">
              {row.map((w, j) => <span key={j} className="te-ghost-band" style={{ width: `${w}%`, background: `var(--cu-phase-${j + 1})` }} />)}
            </div>
          </div>
        ))}
      </Card>
      <Card className="te-state te-ghost-cta" aria-label="Aún no hay temporadas activas">
        <h2 className="te-h">Aún no hay temporadas activas</h2>
        <p className="te-muted">
          Una temporada ordena el año de un atleta en fases y competencias. Cuando haya una activa verás aquí a todo el equipo en una sola línea de tiempo (hoy: {dayLabel(today)}).
        </p>
        <div className="te-actions"><NuevaTemporadaButton teamId={teamId} /><AplicarPlantillaButton teamId={teamId} /></div>
      </Card>
    </div>
  )
}

function TemporadaSkeleton() {
  return (
    <div className="te-stack" aria-busy="true" aria-label="Cargando temporada">
      <Skeleton width={220} height={14} />
      <div className="te-kpis">{[0, 1, 2].map((i) => <KpiSkeleton key={i} />)}</div>
      <Card className="te-board-card">
        <Skeleton height={20} />
        <div className="te-skel-lanes">
          {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={34} />)}
        </div>
      </Card>
    </div>
  )
}
