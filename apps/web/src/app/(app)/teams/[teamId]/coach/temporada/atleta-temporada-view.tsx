"use client"

// Temporada del atleta (T4.4, V30): B · carga protagonista en escritorio (carga semanal programada vs hecha al centro,
// fases como bandas, competencias como banderas, tests como marcas) y C · vertical en móvil. Solo lectura salvo eliminar la temporada.

import { Button, Card, KpiCard, MenuButton, Reveal, Table, toast, useConfirm } from "@/components/coach-ui"
import { formatHero, linearScale, niceMax } from "@/components/coach-ui/logic"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { CalendarCheckIcon, FlagIcon, GaugeIcon, LayersIcon, Trash2Icon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useMemo, useState, type CSSProperties } from "react"
import { GuardarPlantillaButton } from "./plantilla-dialogs"
import { ErrorState, Legend, PriorityMark, SeasonSkeleton, StateCard } from "./temporada-parts"
import {
  PHASE_LABEL, PHASE_VAR, PRIORITY_LABEL, MODALITY_LABEL, TEST_STATUS_LABEL, anchorEvent, barSpan, barText, dayFraction, dayLabel, eventMarks, fullDayLabel, hasLoad,
  loadBars, loadSummary, monthBlocks, monthTicks, nextEvent, phaseInkIsLight, phaseOn, phaseSpans, pickSeason, rangeLabel, seasonHistoryRange, sortByPriority,
  testMarks, testTitle, timeAxis, weeksUntil, type LoadBar, type SeasonDetail, type SeasonSummary,
} from "./logic"
import type { AthleteHistory } from "../atletas/[athleteId]/tabs/historial-logic"
import "./temporada.css"
import { BackLink } from "@/components/workout-ui/smart-back"
import "@/components/workout-ui/workout-ui.css"

export function AtletaTemporadaView({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const membersQ = trpc.teams.members.useQuery({ teamId })
  const listQ = trpc.seasons.list.useQuery({ teamId, athleteId })
  const picked = useMemo(() => (listQ.data ? pickSeason(listQ.data as SeasonSummary[], today) : null), [listQ.data, today])
  const detailQ = trpc.seasons.get.useQuery({ teamId, seasonId: picked?.id ?? "" }, { enabled: !!picked })
  const name = membersQ.data?.find((m) => m.userId === athleteId)?.userName ?? "Atleta"
  const back = (
    <div><BackLink fallback={`/teams/${teamId}/coach/temporada`} label="Temporada" /></div>
  )

  if (listQ.isLoading || (picked && detailQ.isLoading)) return <SeasonSkeleton />
  if (listQ.isError || detailQ.isError) return <ErrorState onRetry={() => { listQ.refetch(); detailQ.refetch() }} />
  if (!picked || !detailQ.data) {
    return (
      <div className="te-stack">
        {back}
        <StateCard title={`${name} no tiene temporada`}>
          Cuando haya una temporada activa o en borrador para este atleta verás aquí sus fases, competencias, tests y la carga semanal.
        </StateCard>
      </div>
    )
  }
  return <SeasonBody teamId={teamId} athleteId={athleteId} name={name} today={today} season={detailQ.data as SeasonDetail} back={back} />
}

/** Menú ⋯ de la temporada: eliminar (archivar) con confirmación y Deshacer. */
function SeasonMenu({ teamId, athleteName, season }: { teamId: string; athleteName: string; season: SeasonDetail }) {
  const router = useRouter()
  const utils = trpc.useUtils()
  const archive = trpc.seasons.archive.useMutation()
  const update = trpc.seasons.update.useMutation()
  const { confirm, node } = useConfirm()
  const refresh = () => Promise.all([utils.seasons.list.invalidate(), utils.seasons.get.invalidate()])
  const askDelete = async () => {
    const ok = await confirm({
      title: `¿Eliminar la temporada «${season.name}»?`,
      body: `Deja de verse en el tablero de ${athleteName}: se ocultan sus fases, competencias y tests.`,
      note: "Los planes ya aplicados y las sesiones del calendario no cambian.",
      confirmLabel: "Eliminar temporada",
    })
    if (!ok) return
    const previous = season.status === "draft" ? "draft" : "active"
    try {
      await archive.mutateAsync({ teamId, seasonId: season.id })
      await refresh()
      router.push(`/teams/${teamId}/coach/temporada`)
      toast(`Temporada «${season.name}» eliminada`, {
        action: { label: "Deshacer", onClick: () => { void update.mutateAsync({ teamId, seasonId: season.id, status: previous }).then(refresh).catch(() => toast("No se pudo deshacer", { tone: "error" })) } },
      })
    } catch { toast("No se pudo eliminar la temporada", { tone: "error" }) }
  }
  return (
    <>
      <MenuButton label={`Acciones de ${season.name}`} items={[{ label: "Eliminar temporada", icon: <Trash2Icon />, danger: true, onSelect: () => { void askDelete() } }]} />
      {node}
    </>
  )
}

const W = 900
const X0 = 34
const TOP = 62
const CH = 220

function SeasonBody({ teamId, athleteId, name, today, season, back }: {
  teamId: string
  athleteId: string
  name: string
  today: string
  season: SeasonDetail
  back: React.ReactNode
}) {
  const endurance = useFeature("endurance")
  const range = seasonHistoryRange(season)
  // Mismo contrato que el Expediente · Historial (carga programada vs hecha); sin el flag no hay datos de carga
  const histQ = trpc.insights.athleteHistory.useQuery({ teamId, athleteId, from: range.from, to: range.to }, { enabled: endurance })
  const axis = useMemo(() => timeAxis(season.startDate, season.endDate), [season.startDate, season.endDate])
  const load = useMemo(() => (histQ.data ? loadBars(histQ.data as AthleteHistory) : null), [histQ.data])
  const bars = load?.bars ?? []
  const unit = load?.metric === "eco" ? "ECOs" : "min"
  const anchor = anchorEvent(season.events)
  const weeksA = anchor ? weeksUntil(anchor.eventDate, today) : null
  const phase = phaseOn(season.phases, today)
  const summary = loadSummary(bars)
  const nextTest = testMarks(season.tests, axis).find((t) => t.status === "planned" && t.testDate >= today) ?? null
  const upcoming = nextEvent(season.events, today)

  return (
    <div className="te-stack">
      {back}
      <Reveal index={0}>
        <Card className="te-head" aria-label="Temporada">
          <div>
            <h2 className="te-name-lg">{name}</h2>
            <p className="te-muted">{season.name} · {rangeLabel(season.startDate, season.endDate)}</p>
          </div>
          {season.status === "draft" && <span className="te-chip te-chip-soft">Borrador</span>}
          <GuardarPlantillaButton teamId={teamId} seasonId={season.id} seasonName={season.name} />
          <SeasonMenu teamId={teamId} athleteName={name} season={season} />
        </Card>
      </Reveal>

      <div className="te-kpis te-kpis-4" aria-label="Resumen de la temporada">
        <Reveal index={1}>
          <KpiCard label={anchor ? "Semanas a la competencia A" : "Competencia A"} icon={FlagIcon} value={weeksA} unit=" sem" emptyHint="Sin competencia A." />
          <p className="te-kpi-note">{anchor ? `${anchor.name} · ${dayLabel(anchor.eventDate)}` : upcoming ? `Sin A · próxima: ${upcoming.name}` : "Sin competencia A"}</p>
        </Reveal>
        <Reveal index={2}>
          <KpiCard label="Carga hecha vs programada" icon={GaugeIcon} value={summary.pct} unit="%" emptyHint={endurance ? "Aún sin semanas cerradas." : "Requiere multideporte."} />
          {summary.pct !== null && <p className="te-kpi-note">{`${formatHero(summary.done)} de ${formatHero(summary.planned)} ${unit}`}</p>}
        </Reveal>
        <Reveal index={3}>
          <section className="cu-kpi" aria-label="Fase actual">
            <div className="cu-kpi-top"><p className="cu-kpi-label">Fase actual</p><span className="cu-kpi-icon" aria-hidden><LayersIcon /></span></div>
            <p className="te-kpi-chip">
              {phase ? <span className="te-chip" style={{ background: PHASE_VAR[phase.kind], color: phaseInkIsLight(phase.kind) ? "#fff" : "var(--cu-ink)" }}>{PHASE_LABEL[phase.kind]}</span> : <span className="te-muted">Sin fase hoy.</span>}
            </p>
            {phase && <p className="te-muted">hasta el {dayLabel(phase.endDate)}</p>}
          </section>
        </Reveal>
        <Reveal index={4}>
          <section className="cu-kpi" aria-label="Próximo test">
            <div className="cu-kpi-top"><p className="cu-kpi-label">Próximo test</p><span className="cu-kpi-icon" aria-hidden><CalendarCheckIcon /></span></div>
            <p className="te-kpi-chip">{nextTest ? <b>{testTitle(nextTest)}</b> : <span className="te-muted">Ninguno programado.</span>}</p>
            {nextTest && <p className="te-muted">{dayLabel(nextTest.testDate)}</p>}
          </section>
        </Reveal>
      </div>

      {season.phases.length === 0 && season.events.length === 0 && season.tests.length === 0 && (
        <StateCard title="La temporada aún no tiene contenido">Todavía no hay fases, competencias ni tests. Aparecerán aquí cuando se agreguen.</StateCard>
      )}

      <Reveal index={5} className="te-desktop">
        <Card className="te-chart-card" aria-label="Línea de la temporada">
          <TimelineB season={season} axis={axis} bars={bars} unit={unit} today={today} />
          <LoadNote endurance={endurance} loading={endurance && histQ.isLoading} error={endurance && histQ.isError} bars={bars} unit={unit} granularity={(histQ.data as AthleteHistory | undefined)?.granularity} onRetry={() => histQ.refetch()} />
          <Legend />
        </Card>
      </Reveal>

      <div className="te-mobile">
        <VerticalC season={season} bars={bars} unit={unit} today={today} />
        <LoadNote endurance={endurance} loading={endurance && histQ.isLoading} error={endurance && histQ.isError} bars={bars} unit={unit} granularity={(histQ.data as AthleteHistory | undefined)?.granularity} onRetry={() => histQ.refetch()} />
      </div>

      <Reveal index={6} className="te-desktop te-details">
        <Details season={season} today={today} />
      </Reveal>
    </div>
  )
}

function LoadNote({ endurance, loading, error, bars, unit, granularity, onRetry }: {
  endurance: boolean
  loading: boolean
  error: boolean
  bars: LoadBar[]
  unit: string
  granularity?: "week" | "month"
  onRetry: () => void
}) {
  if (!endurance) return <p className="te-muted">La carga semanal requiere el módulo multideporte.</p>
  if (loading) return <p className="te-muted">Cargando carga semanal…</p>
  if (error) return <p className="te-muted">No se pudo cargar la carga. <Button variant="ghost" onClick={onRetry}>Reintentar</Button></p>
  if (!hasLoad(bars)) return <p className="te-muted">Sin sesiones programadas en esta temporada: la carga aparecerá cuando haya entrenamientos asignados.</p>
  return (
    <p className="te-muted">
      Carga en {unit}: barra gris = programada, oscura = hecha, azul = semana actual{granularity === "month" ? " · temporada larga: cada barra es un mes, en promedio por semana" : ""}.
    </p>
  )
}

/** B · carga protagonista: carga al centro, fases como bandas de fondo, competencias como banderas arriba, tests abajo. */
function TimelineB({ season, axis, bars, unit, today }: { season: SeasonDetail; axis: ReturnType<typeof timeAxis>; bars: LoadBar[]; unit: string; today: string }) {
  const w = W - X0
  const max = niceMax(Math.max(0, ...bars.flatMap((b) => [b.planned, b.done])))
  const y = linearScale(0, max, TOP + CH, TOP)
  const spans = phaseSpans(season.phases, axis)
  const events = eventMarks(season.events, axis)
  const tests = testMarks(season.tests, axis)
  const todayX = today >= axis.from && today <= axis.to ? X0 + dayFraction(today, axis) * w : null
  const axisY = TOP + CH + 34
  return (
    <svg viewBox={`0 0 ${W} ${axisY + 28}`} width="100%" role="img" aria-labelledby="te-b-t te-b-d" className="cu-chart te-svg">
      <title id="te-b-t">Línea de la temporada con carga semanal, fases, competencias y tests</title>
      <desc id="te-b-d">
        {`${season.events.length} competencias, ${season.tests.length} tests y ${season.phases.length} fases entre ${fullDayLabel(season.startDate)} y ${fullDayLabel(season.endDate)}. El detalle está en las listas debajo.`}
      </desc>
      {spans.map((p) => (
        <g key={p.id}>
          <title>{`${PHASE_LABEL[p.kind]} · ${dayLabel(p.startDate)} – ${dayLabel(p.endDate)}`}</title>
          <rect x={X0 + p.left * w} y={TOP} width={p.width * w} height={CH} fill={PHASE_VAR[p.kind]} opacity={phaseInkIsLight(p.kind) ? 0.3 : 0.55} />
          {p.width * w > 64 && <text x={X0 + p.left * w + 6} y={TOP + 14} className="cu-chart-tick cu-chart-tick-strong">{PHASE_LABEL[p.kind]}</text>}
        </g>
      ))}
      {[0, max / 2, max].map((t) => (
        <g key={t}>
          <line x1={X0} x2={W} y1={y(t)} y2={y(t)} stroke="#fff" strokeOpacity={0.9} />
          <text x={X0 - 6} y={y(t) + 4} textAnchor="end" className="cu-chart-tick">{formatHero(t)}</text>
        </g>
      ))}
      <text x={0} y={TOP - 8} className="cu-chart-tick">{unit}</text>
      {bars.map((b, i) => {
        const s = barSpan(b, axis)
        if (!s) return null
        const bw = Math.max(2, s.width * w)
        const gap = Math.min(3, bw * 0.15)
        const x = X0 + s.left * w + gap / 2
        const ph = Math.max(0, TOP + CH - y(b.planned))
        const dh = b.future ? 0 : Math.max(0, TOP + CH - y(b.done))
        return (
          <g key={b.from} style={{ "--i": Math.min(i, 24) } as CSSProperties}>
            <title>{barText(b, unit)}</title>
            <rect className="cu-bar" x={x} y={y(b.planned)} width={Math.max(1, bw - gap)} height={ph} rx={2} style={{ fill: "var(--cu-phase-1)" }} />
            {dh > 0 && <rect className="cu-bar cu-bar-done" x={x + 1} y={y(b.done)} width={Math.max(1, bw - gap - 2)} height={dh} rx={2} style={{ fill: b.current ? "var(--cu-accent)" : "var(--cu-ink)" }} />}
          </g>
        )
      })}
      {events.map((e) => {
        const x = X0 + e.x * w
        const a = e.priority === "A"
        return (
          <g key={e.eventId}>
            <title>{`${e.priority} · ${e.name} · ${dayLabel(e.eventDate)}`}</title>
            <path d={`M${x} ${TOP - 4}V${TOP - 38}`} stroke={a ? "var(--cu-accent)" : e.priority === "B" ? "var(--cu-ink)" : "var(--cu-phase-3)"} strokeWidth={a ? 2 : 1.5} />
            {e.priority === "C" ? (
              <circle cx={x} cy={TOP - 38} r={5} fill="#fff" stroke="var(--cu-phase-3)" strokeWidth={1.5} />
            ) : (
              <path d={`M${x} ${TOP - 38}h14l-4 5 4 5h-14z`} fill={a ? "var(--cu-accent)" : "var(--cu-ink)"} />
            )}
            <text x={x + 18} y={TOP - 29} className="cu-chart-tick cu-chart-tick-strong" style={a ? { fill: "var(--cu-accent)" } : undefined}>{a ? e.name : e.priority}</text>
          </g>
        )
      })}
      {tests.map((t) => {
        const x = X0 + t.x * w
        return (
          <g key={t.id}>
            <title>{`${testTitle(t)} · ${dayLabel(t.testDate)} · ${TEST_STATUS_LABEL[t.status]}`}</title>
            <rect x={x - 5} y={TOP + CH + 9} width={10} height={10} transform={`rotate(45 ${x} ${TOP + CH + 14})`} fill={t.status === "done" ? "var(--cu-ink)" : "#fff"} stroke="var(--cu-ink)" strokeWidth={1.5} />
          </g>
        )
      })}
      {monthTicks(axis).map((t) => (
        <g key={t.date}>
          <line x1={X0 + t.left * w} x2={X0 + t.left * w} y1={axisY - 8} y2={axisY - 2} stroke="var(--cu-phase-2)" />
          <text x={X0 + t.left * w + 3} y={axisY + 10} className="cu-chart-tick">{t.label}</text>
        </g>
      ))}
      {todayX !== null && (
        <g style={{ pointerEvents: "none" }}>
          <line x1={todayX} x2={todayX} y1={TOP - 4} y2={TOP + CH} stroke="var(--cu-accent)" strokeWidth={2} />
          <text x={todayX} y={TOP + CH + 28} textAnchor="middle" className="cu-chart-tick cu-chart-tick-strong" style={{ fill: "var(--cu-accent)" }}>Hoy</text>
        </g>
      )}
    </svg>
  )
}

/** Listas accesibles de competencias (por prioridad) y tests (por fecha). */
function Details({ season, today }: { season: SeasonDetail; today: string }) {
  const events = sortByPriority(season.events)
  const tests = testMarksList(season)
  return (
    <div className="te-details-grid">
      <Card aria-labelledby="te-ev-h">
        <h2 id="te-ev-h" className="te-h te-h-sm">Competencias</h2>
        {events.length === 0 ? <p className="te-muted">Sin competencias en esta temporada.</p> : (
          <Table label="Competencias de la temporada" className="te-tbl">
            <thead><tr><th scope="col">Prioridad</th><th scope="col">Competencia</th><th scope="col">Fecha</th><th scope="col">Faltan</th></tr></thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.eventId}>
                  <td><PriorityMark priority={e.priority} /></td>
                  <td><b>{e.name}</b><span className="te-muted te-block">{MODALITY_LABEL[e.modality]} {e.distanceLabel}{e.location ? ` · ${e.location}` : ""}</span></td>
                  <td>{dayLabel(e.eventDate)}</td>
                  <td>{e.eventDate >= today ? `${weeksUntil(e.eventDate, today)} sem` : <span className="te-muted">ya pasó</span>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Card aria-labelledby="te-test-h">
        <h2 id="te-test-h" className="te-h te-h-sm">Tests</h2>
        {tests.length === 0 ? <p className="te-muted">Sin tests en esta temporada.</p> : (
          <Table label="Tests de la temporada" className="te-tbl">
            <thead><tr><th scope="col" aria-label="Estado" /><th scope="col">Test</th><th scope="col">Fecha</th><th scope="col">Estado</th></tr></thead>
            <tbody>
              {tests.map((t) => (
                <tr key={t.id}>
                  <td><i className={`te-diamond${t.status === "done" ? " te-diamond-on" : ""}`} aria-hidden /></td>
                  <td><b>{testTitle(t)}</b></td>
                  <td>{dayLabel(t.testDate)}</td>
                  <td>{TEST_STATUS_LABEL[t.status]}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  )
}

function testMarksList(season: SeasonDetail) {
  return [...season.tests].filter((t) => t.status !== "cancelled").sort((a, b) => a.testDate.localeCompare(b.testDate))
}

/** C · vertical: meses hacia abajo con sus fases, competencias, tests y carga. */
function VerticalC({ season, bars, unit, today }: { season: SeasonDetail; bars: LoadBar[]; unit: string; today: string }) {
  const months = monthBlocks(season, bars, today)
  return (
    <ol className="te-months" aria-label="Meses de la temporada">
      {months.map((m) => (
        <li key={m.key} className={`te-month${m.current ? " te-month-now" : ""}`} aria-current={m.current ? "date" : undefined}>
          <div className="te-month-head">
            <span className="te-month-name cu-num">{m.label}</span>
            <span className="te-muted">{m.year}{m.current ? " · este mes" : ""}</span>
          </div>
          <div className="te-month-body">
            {m.phases.map((p) => (
              <p key={`${p.kind}-${p.start}`} className="te-mphase" style={{ background: PHASE_VAR[p.kind], color: phaseInkIsLight(p.kind) ? "#fff" : "var(--cu-ink)" }}>
                <b>{PHASE_LABEL[p.kind]}</b>
                <span>{dayLabel(p.start)} – {dayLabel(p.end)}</span>
              </p>
            ))}
            {m.phases.length === 0 && <p className="te-muted">Sin fase definida</p>}
            {sortByPriority(m.events).map((e) => (
              <p key={e.eventId} className={`te-mev${e.priority === "A" ? " te-mev-a" : ""}`}>
                <PriorityMark priority={e.priority} />
                <span><b>{e.name}</b> · {dayLabel(e.eventDate)}</span>
              </p>
            ))}
            {m.tests.map((t) => (
              <p key={t.id} className="te-mev">
                <i className={`te-diamond${t.status === "done" ? " te-diamond-on" : ""}`} aria-hidden />
                <span><b>{testTitle(t)}</b> · {dayLabel(t.testDate)} · {TEST_STATUS_LABEL[t.status].toLowerCase()}</span>
              </p>
            ))}
            {(m.planned > 0 || m.done > 0) && (
              <div className="te-mload">
                <div className="te-mload-bar" role="img" aria-label={`Programado ${formatHero(m.planned)} ${unit}, hecho ${formatHero(m.done)} ${unit}`}>
                  <span className="te-mload-plan" />
                  <span className="te-mload-done" style={{ width: `${m.planned > 0 ? Math.min(100, (m.done / m.planned) * 100) : 100}%`, background: m.current ? "var(--cu-accent)" : "var(--cu-ink)" }} />
                </div>
                <p className="te-muted">Hecho {formatHero(m.done)} de {formatHero(m.planned)} {unit}</p>
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
