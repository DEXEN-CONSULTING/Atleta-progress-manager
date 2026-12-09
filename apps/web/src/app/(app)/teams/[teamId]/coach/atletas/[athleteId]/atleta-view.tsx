"use client"

// Expediente del atleta (rediseño): cabecera única con cambiador de atleta, pestañas con subrayado y
// la pestaña Semana (KPIs, semana L–D, zonas, totales y voz del atleta).

import { Button, Card, KpiCard, KpiSkeleton, Reveal, SegmentGauge, Skeleton, StatusMark, Table, Tabs } from "@/components/coach-ui"
import { DISCIPLINE_VAR, zoneColorVar, zoneInkIsLight } from "@/components/coach-ui/logic"
import { BackLink } from "@/components/workout-ui/smart-back"
import "@/components/workout-ui/workout-ui.css"
import { trpc } from "@/lib/trpc/client"
import { Activity, CalendarCheckIcon, ChevronLeftIcon, ChevronRightIcon, ChevronsUpDownIcon, GaugeIcon } from "lucide-react"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import type { DashboardHome } from "../../inicio/inicio-logic"
import { shortDate } from "../../inicio/inicio-logic"
import {
  type AthleteWeek, DISC_LABEL, STATUS_TEXT, activeDisciplines, distanceText, durationText, heroes, initials, isEmptyWeek,
  markOf, minutesText, rangeLabel, sortSelector, voiceEntries, weekDays, weekRange, zoneBlocks,
} from "./atleta-logic"
import { HistorialTab } from "./tabs/historial-tab"
import { PlanTab } from "./tabs/plan-tab"
import { ZonasTab } from "./tabs/zonas-tab"
import "./atleta.css"

const TABS = ["Semana", "Plan", "Zonas", "Historial"] as const
type Tab = (typeof TABS)[number]
type Me = DashboardHome["athletes"][number]

export function AtletaView({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const homeQ = trpc.dashboard.home.useQuery({ teamId })
  const [offset, setOffset] = useState(0)
  const [tab, setTab] = useState<Tab>("Semana")
  // La pestaña y la semana viven en la URL (?tab=Zonas&sem=-1): enlaces profundos (p. ej. desde Zonas del equipo)
  // y, al volver desde una sesión, el expediente queda como se dejó.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const found = TABS.find((x) => x === sp.get("tab"))
    if (found) setTab(found)
    const sem = Number(sp.get("sem"))
    if (Number.isInteger(sem) && sem !== 0 && Math.abs(sem) < 105) setOffset(sem)
  }, [])
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    if (tab === "Semana") sp.delete("tab"); else sp.set("tab", tab)
    if (offset !== 0) sp.set("sem", String(offset)); else sp.delete("sem")
    const qs = sp.toString()
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}`
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", next)
  }, [tab, offset])
  const home = homeQ.data as DashboardHome | undefined
  const base = home?.week.from
  const range = base ? weekRange(base, offset) : null
  const prevRange = base ? weekRange(base, offset - 1) : null
  const weekQ = trpc.insights.athleteWeek.useQuery(
    { teamId, athleteId, from: range?.from ?? "2000-01-01", to: range?.to ?? "2000-01-07" },
    { enabled: !!range },
  )
  const prevQ = trpc.insights.athleteWeek.useQuery(
    { teamId, athleteId, from: prevRange?.from ?? "2000-01-01", to: prevRange?.to ?? "2000-01-07" },
    { enabled: !!prevRange && tab === "Semana" },
  )

  if (homeQ.isLoading) return <PageSkeleton />
  if (homeQ.isError || !home) return <ErrorCard what="el expediente" onRetry={() => homeQ.refetch()} />
  const me = home.athletes.find((a) => a.athleteId === athleteId)
  if (!me) {
    return (
      <Card className="at-state" aria-label="Atleta no encontrado">
        <h1 className="at-h">No encontramos a este atleta</h1>
        <p className="at-muted">No pertenece a tu equipo o ya no está activo.</p>
        <div><Button variant="secondary" href={`/teams/${teamId}/coach`}>Volver al Inicio</Button></div>
      </Card>
    )
  }
  const eco = home.loadMethod === "eco" && offset === 0 ? { completed: me.load.completed, planned: me.load.planned } : null

  return (
    <div className="at-page">
      <div><BackLink fallback={`/teams/${teamId}/atletas`} label="Atletas" /></div>
      <Reveal index={0}><Header teamId={teamId} home={home} me={me} /></Reveal>
      <Reveal index={1}>
        <Tabs label="Expediente" value={tab} onChange={(k) => setTab(k as Tab)} items={TABS.map((t) => ({ key: t, label: t }))} />
      </Reveal>
      <div key={tab} className="at-fade">
        {tab === "Plan" ? (
          <PlanTab teamId={teamId} athleteId={athleteId} />
        ) : tab === "Zonas" ? (
          <ZonasTab teamId={teamId} athleteId={athleteId} />
        ) : tab === "Historial" ? (
          <HistorialTab teamId={teamId} athleteId={athleteId} />
        ) : weekQ.isLoading || !range ? (
          <WeekSkeleton />
        ) : weekQ.isError || !weekQ.data ? (
          <ErrorCard what="la semana" onRetry={() => weekQ.refetch()} />
        ) : (
          <WeekBody
            teamId={teamId}
            week={weekQ.data as AthleteWeek}
            prev={prevQ.data ? (prevQ.data as AthleteWeek) : null}
            range={range}
            offset={offset}
            setOffset={setOffset}
            eco={eco}
            name={me.name}
          />
        )}
      </div>
    </div>
  )
}

function Header({ teamId, home, me }: { teamId: string; home: DashboardHome; me: Me }) {
  const meso = me.mesocycle
  const discs = [...new Set((me.weekSessions ?? []).map((s) => s.discipline))]
  const ev = me.nextEvent
  return (
    <header className="at-head">
      <div className="at-avatar" aria-hidden>{initials(me.name)}</div>
      <div className="at-who-text">
        <h1 className="at-name">{me.name}</h1>
        <p className="at-sub-line">
          {discs.length > 0 && (
            <span className="at-dots" aria-label={discs.map((d) => DISC_LABEL[d]).join(", ")}>
              {discs.map((d) => <i key={d} className="at-dot" style={{ background: DISCIPLINE_VAR[d] }} />)}
            </span>
          )}
          <span>{meso ? `Semana ${meso.week} de ${meso.totalWeeks} · ${meso.planName}` : me.upcomingMesocycle ? `Próximamente · ${me.upcomingMesocycle.planName} (inicia ${shortDate(me.upcomingMesocycle.startDate)})` : "Sin mesociclo activo"}</span>
          {ev && (
            <span className="cu-chip cu-chip-flat at-ev" title={`${ev.name} · ${shortDate(ev.date)}`}>
              <b>{ev.priority}</b> {ev.name} · {shortDate(ev.date)}
            </span>
          )}
        </p>
      </div>
      <div className="at-head-actions">
        <Switcher teamId={teamId} home={home} athleteId={me.athleteId} />
        <Button href={`/teams/${teamId}/sesiones/new`}>Asignar sesión</Button>
      </div>
    </header>
  )
}

function Switcher({ teamId, home, athleteId }: { teamId: string; home: DashboardHome; athleteId: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const options = sortSelector(home.athletes)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey) }
  }, [open])
  return (
    <div className="at-switch" ref={ref}>
      <Button variant="secondary" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="at-selector">
        Cambiar de atleta <ChevronsUpDownIcon aria-hidden />
      </Button>
      {open && (
        <ul id="at-selector" className="at-selector" aria-label="Atletas del equipo">
          {options.map((a) => (
            <li key={a.athleteId}>
              <Link href={`/teams/${teamId}/coach/atletas/${a.athleteId}`} replace className="at-opt" aria-current={a.athleteId === athleteId ? "page" : undefined}>
                <span className="at-opt-name">{a.name}</span>
                {a.attention && <span className="cu-chip cu-chip-bad"><span aria-hidden>▲</span> Atención</span>}
                <span className="cu-num at-opt-pct">{a.compliance === null ? "—" : `${Math.round(a.compliance)}%`}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function WeekBody({ teamId, week, prev, range, offset, setOffset, eco, name }: {
  teamId: string
  week: AthleteWeek
  prev: AthleteWeek | null
  range: { from: string; to: string }
  offset: number
  setOffset: (n: number) => void
  eco: { completed: number | null; planned: number | null } | null
  name: string
}) {
  const h = heroes(week, eco)
  const hp = prev ? heroes(prev, null) : null
  const days = weekDays(range.from, week.sessions, week.today)
  const zones = zoneBlocks(week.disciplines)
  const discs = activeDisciplines(week.disciplines)
  const voice = voiceEntries(week.comments)
  const empty = isEmptyWeek(week)
  const delta = (a: number | null, b: number | null | undefined) => (a !== null && b !== null && b !== undefined ? a - b : null)
  const prevOk = prev && !isEmptyWeek(prev)
  const loadPrev = !eco && prevOk ? hp!.load : null

  return (
    <div className="at-stack">
      <Reveal index={0} className="at-weekbar">
        <div className="at-stepper" role="group" aria-label="Semana">
          <button type="button" className="at-step" onClick={() => setOffset(offset - 1)} aria-label="Semana anterior"><ChevronLeftIcon aria-hidden /></button>
          <span className="at-range cu-num">{rangeLabel(range.from, range.to)}</span>
          <button type="button" className="at-step" onClick={() => setOffset(offset + 1)} aria-label="Semana siguiente"><ChevronRightIcon aria-hidden /></button>
        </div>
        {offset === 0 ? <span className="at-muted">Esta semana</span> : <Button variant="ghost" onClick={() => setOffset(0)}>Hoy</Button>}
      </Reveal>

      <Reveal index={1} className="at-kpis">
        <div className="at-kpi-gauge">
          {h.compliance === null ? (
            <KpiCard label="Cumplimiento" icon={CalendarCheckIcon} value={null} emptyHint="Aún no hay sesiones exigibles esta semana." />
          ) : (
            <KpiCard
              label="Cumplimiento"
              icon={CalendarCheckIcon}
              value={h.compliance}
              unit="%"
              previous={prevOk ? hp!.compliance : undefined}
              previousLabel="Semana anterior"
              delta={prevOk ? delta(h.compliance, hp!.compliance) : null}
              deltaUnit="pp"
            />
          )}
          {h.compliance !== null && <div className="at-gauge"><SegmentGauge value={h.compliance} label="Cumplimiento" size={150} /></div>}
          <p className="at-kpi-note">{week.totals.sessions.completed} de {week.totals.sessions.planned} sesiones</p>
        </div>
        <div className="at-kpi-wrap">
          <KpiCard
            label="RPE medio"
            icon={GaugeIcon}
            value={h.rpe}
            decimals={1}
            previous={prevOk ? hp!.rpe : undefined}
            delta={prevOk ? delta(h.rpe, hp!.rpe) : null}
            goodWhen="down"
            emptyHint="Aún no hay RPE registrado esta semana."
          />
          <p className="at-kpi-note">{week.totals.rpe.count > 0 ? `${week.totals.rpe.ecs != null ? `ECS ${week.totals.rpe.ecs.toLocaleString("es-MX")} de 5 · ` : ""}en ${week.totals.rpe.count} sesiones` : "Se llena al registrar sesiones"}</p>
        </div>
        <div className="at-kpi-wrap">
          <KpiCard
            label={h.loadLabel}
            icon={Activity}
            value={h.load}
            previous={loadPrev}
            delta={delta(h.load, loadPrev)}
            emptyHint="Aún no hay carga hecha esta semana."
          />
          <p className="at-kpi-note">{h.loadSub}</p>
        </div>
      </Reveal>

      {empty ? (
        <Reveal index={2}>
          <Card className="at-empty" aria-label="Semana sin sesiones">
            <h2 className="at-h">Sin sesiones esta semana</h2>
            <p className="at-muted">{name} no tiene entrenamientos del {rangeLabel(range.from, range.to)}. Programa una sesión o aplica un mesociclo.</p>
            <div className="at-actions">
              <Button href={`/teams/${teamId}/sesiones/new`}>Asignar sesión</Button>
              <Button variant="secondary" href={`/teams/${teamId}/coach/temporada`}>Aplicar mesociclo</Button>
            </div>
          </Card>
        </Reveal>
      ) : (
        <>
          <Reveal index={2}>
            <Card aria-labelledby="at-semana">
              <h2 id="at-semana" className="at-h">Semana</h2>
              <div className="at-days">
                {days.map((d) => (
                  <section key={d.date} className={`at-day${d.isToday ? " at-day-today" : ""}`} aria-label={`${d.name} ${d.num}`}>
                    <p className="at-day-head"><span>{d.name}</span> <b className="cu-num">{d.num}</b></p>
                    {d.sessions.length === 0 ? (
                      <p className="at-rest">Descanso</p>
                    ) : (
                      d.sessions.map((s) => {
                        const mark = markOf(s.status)!
                        const meta = [durationText(s.estimate?.durationSeconds), distanceText(s.estimate?.distanceMeters)].filter(Boolean).join(" · ")
                        return (
                          <div key={s.id} className="at-ses" style={{ borderTopColor: DISCIPLINE_VAR[s.discipline] }}>
                            <p className="at-ses-name">{s.name ?? DISC_LABEL[s.discipline]}</p>
                            <p className="at-muted">{DISC_LABEL[s.discipline]}{meta ? ` · ${meta}` : ""}</p>
                            <p className="at-ses-foot">
                              <StatusMark status={mark} size={16} label={STATUS_TEXT[s.status]} />
                              <span className="at-muted">{STATUS_TEXT[s.status]}</span>
                              {s.rpe !== null && <span className="cu-chip cu-chip-flat at-rpe">RPE {s.rpe}{s.ecs != null ? ` · ECS ${s.ecs}` : ""}</span>}
                            </p>
                          </div>
                        )
                      })
                    )}
                  </section>
                ))}
              </div>
            </Card>
          </Reveal>

          <Reveal index={3} className="at-cols">
            <Card aria-labelledby="at-zonas">
              <h2 id="at-zonas" className="at-h">Zonas</h2>
              {zones.length === 0 ? (
                <p className="at-muted">Sin trabajo por zonas esta semana.</p>
              ) : (
                <>
                  {zones.map((z) => {
                    const max = Math.max(1, ...z.rows.map((r) => Math.max(r.minutes, r.planned)))
                    return (
                      <div key={z.discipline} className="at-zblock">
                        <p className="at-zname">{DISC_LABEL[z.discipline]} <span className="at-muted">· {z.totalMinutes} min hechos</span></p>
                        <ul className="at-zlist">
                          {z.rows.map((r, i) => (
                            <li key={r.zone} className="at-zrow">
                              <span className="at-zlabel">Z{r.zone}</span>
                              <span className="at-ztrack" aria-hidden>
                                <span className="at-zplan" style={{ width: `${(r.planned / max) * 100}%` }} />
                                <span
                                  className="at-zfill"
                                  style={{ width: `${(r.minutes / max) * 100}%`, background: zoneColorVar(z.count, r.zone), animationDelay: `${i * 40}ms`, color: zoneInkIsLight(z.count, r.zone) ? "#fff" : "var(--cu-ink)" }}
                                />
                              </span>
                              <span className="at-zval">{r.minutes} / {r.planned} min</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )
                  })}
                  <p className="at-legend"><span><i style={{ background: "var(--cu-phase-1)" }} />Programado</span><span><i style={{ background: "var(--cu-ink)" }} />Hecho</span></p>
                </>
              )}
            </Card>

            <Card aria-labelledby="at-totales">
              <h2 id="at-totales" className="at-h">Totales por disciplina</h2>
              <p className="at-total-line cu-num">{minutesText(week.totals.minutes)}</p>
              {week.totals.meters.planned > 0 && (
                <p className="at-muted">{distanceText(week.totals.meters.completed) ?? "0 m"} de {distanceText(week.totals.meters.planned)}</p>
              )}
              {week.totals.estimated && <p className="at-muted">Algunas duraciones son estimadas.</p>}
              {discs.length === 0 ? (
                <p className="at-muted">Sin sesiones por disciplina.</p>
              ) : (
                <Table label="Totales por disciplina" className="at-table">
                  <thead><tr><th scope="col">Disciplina</th><th scope="col">Sesiones</th><th scope="col">Min</th></tr></thead>
                  <tbody>
                    {discs.map((d) => (
                      <tr key={d.discipline}>
                        <th scope="row"><i className="at-dot" style={{ background: DISCIPLINE_VAR[d.discipline] }} aria-hidden />{DISC_LABEL[d.discipline]}</th>
                        <td>{d.sessions.completed}/{d.sessions.planned}</td>
                        <td>{d.minutes ? `${Math.round(d.minutes.completed)}/${Math.round(d.minutes.planned)}` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          </Reveal>
        </>
      )}

      <Reveal index={4}>
        <Card aria-labelledby="at-voz">
          <h2 id="at-voz" className="at-h">La voz de {name}</h2>
          {voice.length === 0 ? (
            <p className="at-muted">Sin comentarios esta semana.</p>
          ) : (
            <ul className="at-voice">
              {voice.map((c) => (
                <li key={`${c.sessionId}-${c.date}`} className="at-quote">
                  <p className="at-quote-meta">
                    {shortDate(c.date)} · {c.name ?? DISC_LABEL[c.discipline]}
                    {c.rpe !== null && <span className="cu-chip cu-chip-flat at-rpe">RPE {c.rpe}{c.ecs != null ? ` · ECS ${c.ecs}` : ""}</span>}
                  </p>
                  <p className="at-quote-text">“{c.comment}”</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Reveal>
    </div>
  )
}

function ErrorCard({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Card className="at-state" aria-label="Error">
      <h2 className="at-h">No se pudo cargar {what}</h2>
      <p className="at-muted">Revisa tu conexión e inténtalo de nuevo.</p>
      <div><Button variant="secondary" onClick={onRetry}>Reintentar</Button></div>
    </Card>
  )
}

function WeekSkeleton() {
  return (
    <div className="at-stack" aria-busy="true" aria-label="Cargando semana">
      <Skeleton width={220} height={36} radius={10} />
      <div className="at-kpis"><KpiSkeleton /><KpiSkeleton /><KpiSkeleton /></div>
      <Skeleton height={260} radius={24} />
      <div className="at-cols"><Skeleton height={200} radius={24} /><Skeleton height={200} radius={24} /></div>
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="at-page" aria-busy="true" aria-label="Cargando">
      <div className="at-head">
        <Skeleton width={56} height={56} radius="50%" />
        <div className="at-who-text"><Skeleton width={240} height={34} radius={8} /><Skeleton width={180} height={14} className="at-skel-gap" /></div>
      </div>
      <Skeleton height={40} radius={8} />
      <WeekSkeleton />
    </div>
  )
}
