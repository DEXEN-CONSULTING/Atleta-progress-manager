"use client"

// Inicio del coach (rediseño): 2 columnas (KPIs + "¿Quién te necesita hoy?" + Atletas | columna "Hoy").
// Sin atletas se muestra la misma estructura como plantilla fantasma con 3 pasos para empezar.

import { Button, Card, CountUp, KpiCard, KpiSkeleton, Pill, Reveal, SegmentGauge, Skeleton, StatusMark, Table, Tabs } from "@/components/coach-ui"
import { DISCIPLINE_VAR, formatDelta } from "@/components/coach-ui/logic"
import { trpc } from "@/lib/trpc/client"
import { CalendarCheckIcon, ChevronDownIcon, ChevronRightIcon, TriangleAlertIcon, ZapIcon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import {
  type AgendaItem, type DashboardHome, type HomeAthlete, type HomePending, type HomeWeekSession, type PendingKind,
  DAY_LETTERS, STATE_LABEL, agendaFor, athleteDisciplines, athleteStates, attentionAthletes, attentionCounts, chipLabel,
  dayDots, dayNumber, defaultAgendaDate, deltaOf, initials, loadText, longDate, markOf, mesoText, minutesText,
  nextEventText, pendingText, quickActionLabel, quickActions, sessionTitle, setupSummary, shortDate, sortByState,
  splitPendings, teamSummary, weekDays, DISCIPLINE_NAME, PENDING_LABEL,
} from "./inicio-logic"
import "./inicio.css"

const MAX_AGENDA = 12
const fmt = (n: number) => n.toLocaleString("es-MX", { maximumFractionDigits: 0 })

export function InicioView({ teamId }: { teamId: string }) {
  const q = trpc.dashboard.home.useQuery({ teamId })
  if (q.isLoading) {
    return (
      <Layout label="Cargando Inicio" busy>
        <SkeletonBody />
      </Layout>
    )
  }
  if (q.isError || !q.data) {
    return (
      <Card className="ci-state" aria-label="Error">
        <h2 className="ci-h">No se pudo cargar el Inicio</h2>
        <p className="ci-muted">Revisa tu conexión e inténtalo de nuevo.</p>
        <div><Button variant="secondary" onClick={() => q.refetch()}>Reintentar</Button></div>
      </Card>
    )
  }
  const home = q.data as DashboardHome
  if (home.athletes.length === 0) {
    return (
      <Layout label="Primeros pasos">
        <SkeletonBody ghost steps={<Steps teamId={teamId} />} />
      </Layout>
    )
  }
  return <InicioContent teamId={teamId} home={home} />
}

// ── Estructura ──────────────────────────────────────────────────────────────

/** Rejilla de dos columnas: KPIs, columna lateral y resto. En móvil: KPIs, lateral, resto. */
function Layout({ children, label, busy }: { children: React.ReactNode; label: string; busy?: boolean }) {
  return <div className="ci-grid" aria-label={label} aria-busy={busy || undefined}>{children}</div>
}

function Steps({ teamId }: { teamId: string }) {
  const steps = [
    { n: 1, title: "Invita a tus atletas", text: "Compárteles el acceso al equipo.", href: `/teams/${teamId}/equipo`, cta: "Ir a Equipo" },
    { n: 2, title: "Crea o elige un mesociclo", text: "Arma tu plan o parte de uno de la biblioteca.", href: `/teams/${teamId}/coach/biblioteca`, cta: "Abrir biblioteca" },
    { n: 3, title: "Asígnalo", text: "Programa las sesiones y aquí verás cumplimiento y carga.", href: `/teams/${teamId}/coach/biblioteca`, cta: "Asignar" },
  ]
  return (
    <Card className="ci-steps" aria-labelledby="ci-steps-h">
      <h2 id="ci-steps-h" className="ci-h">Empieza en 3 pasos</h2>
      <ol className="ci-steps-list" data-stagger>
        {steps.map((s) => (
          <li key={s.n} className="ci-step">
            <span className="ci-step-n cu-num" aria-hidden>{s.n}</span>
            <span className="ci-step-body"><b>{s.title}</b><span className="ci-muted">{s.text}</span></span>
            <Button variant={s.n === 1 ? "primary" : "secondary"} href={s.href}>{s.cta}</Button>
          </li>
        ))}
      </ol>
    </Card>
  )
}

/** Mismas formas que el contenido real: sirve de carga (con brillo) y de plantilla fantasma (estática). */
function SkeletonBody({ ghost, steps }: { ghost?: boolean; steps?: React.ReactNode }) {
  const cls = ghost ? "ci-ghost" : undefined
  return (
    <>
      <div className="ci-area-kpis">
        {steps}
        {ghost && <p className="ci-ghost-label">Aquí verás el cumplimiento y la carga de tu equipo</p>}
        <div className={`ci-kpis${cls ? ` ${cls}` : ""}`} aria-hidden={ghost || undefined}>
          {[0, 1, 2, 3].map((i) => <KpiSkeleton key={i} />)}
        </div>
      </div>
      <aside className={`ci-area-side${cls ? ` ${cls}` : ""}`} aria-hidden={ghost || undefined}>
        <div className="cu-card-base ci-side">
          <Skeleton width={160} height={20} />
          <Skeleton height={56} />
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} height={48} />)}
        </div>
      </aside>
      <div className={`ci-area-needs${cls ? ` ${cls}` : ""}`} aria-hidden={ghost || undefined}>
        <div className="cu-card-base ci-stack">
          <Skeleton width={220} height={24} />
          {[0, 1, 2].map((i) => <Skeleton key={i} height={40} />)}
        </div>
      </div>
      <div className={`ci-area-ath${cls ? ` ${cls}` : ""}`} aria-hidden={ghost || undefined}>
        <div className="cu-card-base ci-stack">
          <Skeleton width={120} height={24} />
          {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={44} />)}
        </div>
      </div>
    </>
  )
}

// ── Contenido ───────────────────────────────────────────────────────────────

function InicioContent({ teamId, home }: { teamId: string; home: DashboardHome }) {
  const sum = teamSummary(home)
  const split = useMemo(() => splitPendings(home.pendings), [home.pendings])
  const states = useMemo(() => athleteStates(home.pendings), [home.pendings])
  const attentionN = attentionAthletes(home.pendings)
  return (
    <Layout label="Inicio del coach">
      <Reveal className="ci-area-kpis" index={0}>
        <Kpis home={home} sum={sum} attentionN={attentionN} />
      </Reveal>
      <Reveal as="aside" className="ci-area-side" index={1}>
        <TodayColumn teamId={teamId} home={home} />
      </Reveal>
      <Reveal className="ci-area-needs" index={2}><Needs teamId={teamId} attention={split.attention} setup={split.setup} /></Reveal>
      <Reveal className="ci-area-ath" index={3}><AthletesCard teamId={teamId} home={home} states={states} /></Reveal>
    </Layout>
  )
}

function Kpis({ home, sum, attentionN }: { home: DashboardHome; sum: ReturnType<typeof teamSummary>; attentionN: number }) {
  const prev = home.previousWeek
  const eco = sum.method === "eco"
  const completed = home.athletes.reduce((n, a) => n + a.sessions.completed, 0)
  const planned = home.athletes.reduce((n, a) => n + a.sessions.planned, 0)
  const cDelta = deltaOf(sum.compliance, prev?.compliance)
  const sDelta = prev ? completed - prev.completed : null
  return (
    <div className="ci-kpis">
      <ComplianceCard value={sum.compliance} previous={prev?.compliance ?? null} delta={cDelta} />
      <div className="ci-kpi-wrap">
        <KpiCard
          label={eco ? "Carga hecha (ECOs)" : "Carga hecha (sRPE)"}
          icon={ZapIcon}
          value={sum.loadDone}
          emptyHint={sum.plannedMinutes > 0 ? "Se llena cuando tus atletas registren su esfuerzo." : "Asigna una semana para ver la carga."}
        />
        {sum.loadDone !== null && (
          <p className="ci-kpi-note">{eco && sum.loadPlanned !== null ? `de ${fmt(sum.loadPlanned)} programados` : `${fmt(sum.completedMinutes)} de ${fmt(sum.plannedMinutes)} min`}</p>
        )}
      </div>
      <div className="ci-kpi-wrap">
        <KpiCard
          label="Sesiones hechas"
          icon={CalendarCheckIcon}
          value={planned > 0 ? completed : null}
          previous={planned > 0 && prev ? prev.completed : undefined}
          delta={planned > 0 ? sDelta : undefined}
          emptyHint="Aún no hay sesiones programadas esta semana."
        />
        {planned > 0 && <p className="ci-kpi-note">de {fmt(planned)} programadas</p>}
      </div>
      <div className="ci-kpi-wrap">
        <KpiCard
          label="Requieren atención"
          icon={TriangleAlertIcon}
          value={attentionN}
          goodWhen="down"
        />
        <p className="ci-kpi-note">{attentionN === 0 ? "Todo al día" : `de ${sum.athleteCount} ${sum.athleteCount === 1 ? "atleta" : "atletas"}`}</p>
      </div>
    </div>
  )
}

/** Cumplimiento como medidor segmentado + variación contra la semana anterior. */
function ComplianceCard({ value, previous, delta }: { value: number | null; previous: number | null; delta: number | null }) {
  if (value === null) {
    return <KpiCard label="Cumplimiento" icon={CalendarCheckIcon} value={null} emptyHint="Asigna un mesociclo para ver el cumplimiento." />
  }
  const d = delta !== null ? formatDelta(delta, { unit: "pts" }) : null
  const tone = !d || d.direction === "flat" ? "flat" : d.direction === "up" ? "good" : "bad"
  return (
    <section className="cu-kpi ci-kpi-gauge" aria-label="Cumplimiento">
      <div className="cu-kpi-top"><p className="cu-kpi-label">Cumplimiento</p></div>
      <SegmentGauge value={value} label="Cumplimiento" size={190} />
      <p className="cu-kpi-foot">
        {previous !== null && <span>Semana anterior: {previous}%</span>}
        {d && (
          <span className={`cu-chip cu-chip-${tone}`}>
            <span aria-hidden>{d.arrow}</span><span aria-hidden>{d.text}</span><span className="cu-sr">{d.label}</span>
          </span>
        )}
      </p>
    </section>
  )
}

// ── ¿Quién te necesita hoy? ─────────────────────────────────────────────────

function PendingRow({ teamId, p }: { teamId: string; p: HomePending }) {
  const main = quickActions(p, teamId)[0]!
  return (
    <li className="ci-pending">
      <span className={`ci-tag ci-tag-${p.kind}`}>{PENDING_LABEL[p.kind]}</span>
      <span className="ci-pending-body">
        <Link className="ci-row-link" href={`/teams/${teamId}/coach/atletas/${p.athleteId}`}>{p.athleteName}</Link>
        <span className="ci-muted ci-clip">{pendingText(p)}</span>
      </span>
      <Button variant="secondary" href={main.href} className="ci-qa" aria-label={quickActionLabel(main, p.athleteName)}>{main.label}</Button>
    </li>
  )
}

function Needs({ teamId, attention, setup }: { teamId: string; attention: HomePending[]; setup: HomePending[] }) {
  const [filter, setFilter] = useState<PendingKind | null>(null)
  const counts = attentionCounts(attention)
  const shown = filter ? attention.filter((p) => p.kind === filter) : attention
  return (
    <Card aria-labelledby="ci-quien">
      <div className="ci-bar">
        <h2 id="ci-quien" className="ci-h">¿Quién te necesita hoy?</h2>
        {counts.length > 0 && (
          <div className="ci-chips" role="group" aria-label="Filtrar por tipo">
            {counts.map((c) => (
              <Pill key={c.kind} variant={filter === c.kind ? "active" : "neutral"} onClick={() => setFilter(filter === c.kind ? null : c.kind)}>
                {chipLabel(c.kind, c.count)}
              </Pill>
            ))}
          </div>
        )}
      </div>
      {attention.length === 0 ? (
        <p className="ci-muted ci-ok"><StatusMark status="done" size={18} /> Nadie por ahora. Todo al día.</p>
      ) : (
        <ul className="ci-pendings" data-stagger>
          {shown.map((p, i) => <PendingRow key={`${p.kind}-${p.athleteId}-${p.sessionId ?? i}`} teamId={teamId} p={p} />)}
        </ul>
      )}
      {setup.length > 0 && (
        <details className="ci-setup">
          <summary><ChevronRightIcon aria-hidden className="ci-chev" /> {setupSummary(setup)}</summary>
          <ul className="ci-pendings" data-stagger>
            {setup.map((p, i) => <PendingRow key={`${p.kind}-${p.athleteId}-${i}`} teamId={teamId} p={p} />)}
          </ul>
        </details>
      )}
    </Card>
  )
}

// ── Atletas: Lista | Semana ─────────────────────────────────────────────────

function Avatar({ name }: { name: string }) {
  return <span className="ci-avatar" aria-hidden>{initials(name)}</span>
}

function Dots({ disciplines }: { disciplines: ReturnType<typeof athleteDisciplines> }) {
  if (disciplines.length === 0) return null
  return (
    <span className="ci-dots" aria-label={disciplines.map((d) => DISCIPLINE_NAME[d]).join(", ")}>
      {disciplines.map((d) => <span key={d} className="ci-dot" style={{ background: DISCIPLINE_VAR[d] }} />)}
    </span>
  )
}

function Ring({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <svg className="ci-ring" width="26" height="26" viewBox="0 0 26 26" aria-hidden>
      <circle cx="13" cy="13" r="10" className="ci-ring-bg" />
      <circle cx="13" cy="13" r="10" className="ci-ring-fg" pathLength={100} strokeDasharray={`${v} 100`} transform="rotate(-90 13 13)" />
    </svg>
  )
}

function StateChip({ state }: { state: "attention" | "setup" | "ok" }) {
  const tone = state === "attention" ? "bad" : state === "ok" ? "good" : "flat"
  return <span className={`cu-chip cu-chip-${tone}`}>{STATE_LABEL[state]}</span>
}

function AthletesCard({ teamId, home, states }: { teamId: string; home: DashboardHome; states: ReturnType<typeof athleteStates> }) {
  const [tab, setTab] = useState<"list" | "week">("list")
  const rows = useMemo(() => sortByState(home.athletes, states), [home.athletes, states])
  return (
    <Card aria-labelledby="ci-atletas">
      <div className="ci-bar">
        <h2 id="ci-atletas" className="ci-h">Atletas</h2>
        <Link className="ci-link" href={`/teams/${teamId}/equipo`}>Gestionar equipo</Link>
      </div>
      <Tabs label="Vista de atletas" value={tab} onChange={(k) => setTab(k as "list" | "week")} items={[{ key: "list", label: "Lista" }, { key: "week", label: "Semana" }]} />
      {tab === "list" ? <AthleteList teamId={teamId} rows={rows} states={states} today={home.today} /> : <WeekMatrix teamId={teamId} rows={rows} home={home} />}
    </Card>
  )
}

function useOpen(teamId: string) {
  const router = useRouter()
  return (id: string) => router.push(`/teams/${teamId}/coach/atletas/${id}`)
}

function AthleteList({ teamId, rows, states, today }: { teamId: string; rows: HomeAthlete[]; states: ReturnType<typeof athleteStates>; today: string }) {
  const open = useOpen(teamId)
  return (
    <Table label="Atletas del equipo" className="ci-tbl">
      <thead>
        <tr>
          <th scope="col">Atleta</th><th scope="col">Cumplimiento</th><th scope="col">Carga</th>
          <th scope="col">Mesociclo</th><th scope="col">Próxima competencia</th><th scope="col">Estado</th>
        </tr>
      </thead>
      <tbody data-stagger>
        {rows.map((a) => (
          <tr key={a.athleteId} className="ci-clickable" onClick={() => open(a.athleteId)}>
            <td>
              <span className="ci-who">
                <Avatar name={a.name} />
                <span className="ci-who-text">
                  <Link href={`/teams/${teamId}/coach/atletas/${a.athleteId}`} onClick={(e) => e.stopPropagation()}>{a.name}</Link>
                  <Dots disciplines={athleteDisciplines(a)} />
                </span>
              </span>
            </td>
            <td>
              {a.compliance === null ? <span className="ci-muted">Sin datos</span> : (
                <span className="ci-pct"><Ring value={a.compliance} /><b className="cu-num">{Math.round(a.compliance)}%</b></span>
              )}
            </td>
            <td><span>{loadText(a.load)}</span><span className="ci-muted ci-block">{minutesText(a.load)}</span></td>
            <td className="ci-muted">{a.mesocycle ? <>Semana {a.mesocycle.week} de {a.mesocycle.totalWeeks}<span className="ci-block ci-clip">{a.mesocycle.planName}</span></> : mesoText(a.mesocycle, a.upcomingMesocycle)}</td>
            <td className="ci-muted">{nextEventText(a.nextEvent, today) ?? "Sin competencia"}</td>
            <td><StateChip state={states.get(a.athleteId) ?? "ok"} /></td>
          </tr>
        ))}
      </tbody>
    </Table>
  )
}

function WeekMatrix({ teamId, rows, home }: { teamId: string; rows: HomeAthlete[]; home: DashboardHome }) {
  const days = weekDays(home.week.from)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  return (
    <Table label="Semana de cada atleta" className="ci-tbl ci-matrix">
      <thead>
        <tr>
          <th scope="col" className="ci-sticky">Atleta</th>
          {days.map((d, i) => (
            <th key={d} scope="col" className={d === home.today ? "ci-today-col" : undefined}>{DAY_LETTERS[i]} <span className="ci-muted">{dayNumber(d)}</span></th>
          ))}
        </tr>
      </thead>
      <tbody data-stagger>
        {rows.map((a) => {
          const expanded = open.has(a.athleteId)
          const ev = nextEventText(a.nextEvent, home.today)
          return (
            <tr key={a.athleteId}>
              <th scope="row" className="ci-sticky">
                <span className="ci-who">
                  <button type="button" className="ci-toggle" aria-expanded={expanded} aria-label={`${expanded ? "Contraer" : "Expandir"} ${a.name}`} onClick={() => toggle(a.athleteId)}>
                    {expanded ? <ChevronDownIcon aria-hidden /> : <ChevronRightIcon aria-hidden />}
                  </button>
                  <Avatar name={a.name} />
                  <span className="ci-who-text">
                    <Link href={`/teams/${teamId}/coach/atletas/${a.athleteId}`}>{a.name}</Link>
                    {ev && <span className="ci-muted ci-clip ci-ev">{ev}</span>}
                  </span>
                </span>
              </th>
              {days.map((d) => {
                const list = (a.weekSessions ?? []).filter((s) => s.date === d)
                return (
                  <td key={d} className={`ci-cell${list.length === 0 ? " ci-cell-empty" : ""}${d === home.today ? " ci-today-col" : ""}`}>
                    {list.map((s) => <MiniSession key={s.id} teamId={teamId} s={s} expanded={expanded} />)}
                  </td>
                )
              })}
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}

function MiniSession({ teamId, s, expanded }: { teamId: string; s: HomeWeekSession; expanded: boolean }) {
  return (
    <Link href={`/teams/${teamId}/sesiones/${s.id}`} className="ci-mini" style={{ borderTopColor: DISCIPLINE_VAR[s.discipline] }}>
      <span className="ci-mini-title"><StatusMark status={markOf(s.status)} size={14} /><span className="ci-clip">{sessionTitle(s)}</span></span>
      {expanded && <span className="ci-muted ci-mini-sub">{DISCIPLINE_NAME[s.discipline]}</span>}
    </Link>
  )
}

// ── Columna "Hoy" ───────────────────────────────────────────────────────────

function TodayColumn({ teamId, home }: { teamId: string; home: DashboardHome }) {
  const days = weekDays(home.week.from)
  const dots = dayDots(home.athletes, days)
  const auto = defaultAgendaDate(home.athletes, home.today, days)
  const [picked, setPicked] = useState<string | null>(null)
  const date = picked ?? auto.date
  const items = agendaFor(home.athletes, date)
  return (
    <Card className="ci-side" aria-labelledby="ci-hoy">
      <div>
        <h2 id="ci-hoy" className="ci-h">Hoy</h2>
        <p className="ci-muted">{longDate(home.today)}</p>
      </div>
      <div className="ci-strip" role="group" aria-label="Semana">
        {days.map((d, i) => {
          const e = dots.get(d)!
          return (
            <button key={d} type="button" className={`ci-day${d === home.today ? " ci-day-today" : ""}`} aria-pressed={d === date} onClick={() => setPicked(d)} aria-label={`${DAY_LETTERS[i]} ${dayNumber(d)}: ${e.count} sesiones`}>
              <span className="ci-day-l">{DAY_LETTERS[i]}</span>
              <span className="ci-day-n cu-num">{dayNumber(d)}</span>
              <span className="ci-day-dots" aria-hidden>
                {e.count === 0 ? <span className="ci-dot ci-dot-off" /> : e.disciplines.slice(0, 3).map((x) => <span key={x} className="ci-dot" style={{ background: DISCIPLINE_VAR[x] }} />)}
              </span>
            </button>
          )
        })}
      </div>
      <div className="ci-agenda-col">
        <p className="ci-agenda-h">
          {date === home.today ? "Sesiones de hoy" : `Sesiones de ${date === auto.date && auto.isTomorrow ? "mañana" : shortDate(date)}`}
          {" "}<span className="ci-muted">({items.length})</span>
        </p>
        <div className="ci-agenda-scroll">
        {!picked && auto.isTomorrow && <p className="ci-muted ci-tomorrow">Hoy no hay sesiones. Esto es lo de mañana.</p>}
        {items.length === 0 ? (
          <p className="ci-muted">{date === home.today ? "No hay sesiones programadas para hoy." : "No hay sesiones este día."}</p>
        ) : (
          <>
            <ul className="ci-agenda">
              {items.slice(0, MAX_AGENDA).map((it) => <AgendaRow key={it.session.id + it.athleteId} teamId={teamId} it={it} />)}
            </ul>
            {items.length > MAX_AGENDA && <p className="ci-muted">y {items.length - MAX_AGENDA} más</p>}
          </>
        )}
        </div>
      </div>
    </Card>
  )
}

function AgendaRow({ teamId, it }: { teamId: string; it: AgendaItem }) {
  return (
    <li className="ci-ag" style={{ borderLeftColor: DISCIPLINE_VAR[it.session.discipline] }}>
      <Link href={`/teams/${teamId}/sesiones/${it.session.id}`} className="ci-ag-link">
        <span className="ci-ag-body"><b className="ci-clip">{it.athleteName}</b><span className="ci-muted ci-clip">{sessionTitle(it.session)}</span></span>
        <StatusMark status={markOf(it.session.status)} size={18} />
      </Link>
    </li>
  )
}
