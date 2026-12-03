"use client"

// Expediente del atleta · pestaña Semana (T1.3, V15/V16): cabecera, tres números héroe,
// semana L–D, zonas, totales y voz del atleta. Selector de atletas plegado por defecto.

import { Card, HeroNumber, Pill, StatusMark } from "@/components/coach-ui"
import { DISCIPLINE_VAR, zoneColorVar, zoneInkIsLight } from "@/components/coach-ui/logic"
import { trpc } from "@/lib/trpc/client"
import { useState } from "react"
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

export function AtletaView({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const homeQ = trpc.dashboard.home.useQuery({ teamId })
  const [offset, setOffset] = useState(0)
  const [tab, setTab] = useState<Tab>("Semana")
  const home = homeQ.data as DashboardHome | undefined
  const base = home?.week.from
  const range = base ? weekRange(base, offset) : null
  const weekQ = trpc.insights.athleteWeek.useQuery(
    { teamId, athleteId, from: range?.from ?? "2000-01-01", to: range?.to ?? "2000-01-07" },
    { enabled: !!range },
  )

  if (homeQ.isLoading) return <Skeleton />
  if (homeQ.isError || !home) return <ErrorCard what="el expediente" onRetry={() => homeQ.refetch()} />
  const me = home.athletes.find((a) => a.athleteId === athleteId)
  if (!me) {
    return (
      <Card className="at-state" aria-label="Atleta no encontrado">
        <h2 className="at-h">No encontramos a este atleta</h2>
        <p className="at-muted">No pertenece a tu equipo o ya no está activo.</p>
        <div><Pill href={`/teams/${teamId}/coach`}>Volver al Inicio</Pill></div>
      </Card>
    )
  }
  const eco = home.loadMethod === "eco" && offset === 0 ? { completed: me.load.completed, planned: me.load.planned } : null

  return (
    <div className="at-stack">
      <Header teamId={teamId} home={home} athleteId={athleteId} name={me.name} meso={me.mesocycle} tab={tab} setTab={setTab} />
      {tab === "Plan" ? (
        <PlanTab teamId={teamId} athleteId={athleteId} />
      ) : tab === "Zonas" ? (
        <ZonasTab teamId={teamId} athleteId={athleteId} />
      ) : tab === "Historial" ? (
        <HistorialTab teamId={teamId} athleteId={athleteId} />
      ) : weekQ.isLoading || !range ? (
        <Skeleton inner />
      ) : weekQ.isError || !weekQ.data ? (
        <ErrorCard what="la semana" onRetry={() => weekQ.refetch()} />
      ) : (
        <WeekBody week={weekQ.data as AthleteWeek} range={range} offset={offset} setOffset={setOffset} eco={eco} name={me.name} />
      )}
    </div>
  )
}

function Header({ teamId, home, athleteId, name, meso, tab, setTab }: {
  tab: Tab
  setTab: (t: Tab) => void
  teamId: string
  home: DashboardHome
  athleteId: string
  name: string
  meso: DashboardHome["athletes"][number]["mesocycle"]
}) {
  const [open, setOpen] = useState(false)
  const options = sortSelector(home.athletes)
  return (
    <Card className="at-head" aria-label="Atleta">
      <div className="at-who">
        <div className="at-avatar" aria-hidden>{initials(name)}</div>
        <div className="at-who-text">
          <h2 className="at-name">{name}</h2>
          <p className="at-muted">{meso ? `Semana ${meso.week} de ${meso.totalWeeks} · ${meso.planName}` : "Sin mesociclo activo"}</p>
        </div>
        <div className="at-grow" />
        <Pill variant={open ? "active" : "neutral"} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="at-selector">
          Cambiar de atleta
        </Pill>
      </div>
      {open && (
        <ul id="at-selector" className="at-selector" aria-label="Atletas del equipo">
          {options.map((a) => (
            <li key={a.athleteId}>
              <a
                href={`/teams/${teamId}/coach/atletas/${a.athleteId}`}
                className="at-opt"
                aria-current={a.athleteId === athleteId ? "page" : undefined}
              >
                <span className="at-opt-name">{a.name}</span>
                {a.attention && <span className="at-flag"><span aria-hidden>▲</span> Atención</span>}
                <span className="cu-num at-opt-pct">{a.compliance === null ? "—" : `${Math.round(a.compliance)}%`}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <nav className="at-tabs" aria-label="Expediente">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            className={t === tab ? "at-tab at-tab-on" : "at-tab"}
            aria-current={t === tab ? "page" : undefined}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
    </Card>
  )
}

function WeekBody({ week, range, offset, setOffset, eco, name }: {
  week: AthleteWeek
  range: { from: string; to: string }
  offset: number
  setOffset: (n: number) => void
  eco: { completed: number | null; planned: number | null } | null
  name: string
}) {
  const h = heroes(week, eco)
  const days = weekDays(range.from, week.sessions, week.today)
  const zones = zoneBlocks(week.disciplines)
  const discs = activeDisciplines(week.disciplines)
  const voice = voiceEntries(week.comments)
  const empty = isEmptyWeek(week)

  return (
    <>
      <div className="at-weeknav">
        <Pill onClick={() => setOffset(offset - 1)} aria-label="Semana anterior">‹ Anterior</Pill>
        <span className="at-range">{rangeLabel(range.from, range.to)}{offset === 0 ? " · esta semana" : ""}</span>
        <Pill onClick={() => setOffset(offset + 1)} aria-label="Semana siguiente">Siguiente ›</Pill>
        {offset !== 0 && <Pill onClick={() => setOffset(0)}>Hoy</Pill>}
      </div>

      <Card className="at-heroes" aria-label="Resumen de la semana">
        <div>
          <HeroNumber label="Cumplimiento" value={h.compliance} unit="%" />
          <p className="at-sub">{week.totals.sessions.completed} de {week.totals.sessions.planned} sesiones</p>
        </div>
        <div>
          <HeroNumber label="RPE medio" value={h.rpe} decimals={1} />
          <p className="at-sub">{week.totals.rpe.count > 0 ? `en ${week.totals.rpe.count} sesiones` : "Sin RPE registrado"}</p>
        </div>
        <div>
          <HeroNumber label={h.loadLabel} value={h.load} />
          <p className="at-sub">{h.loadSub}</p>
        </div>
      </Card>

      {empty ? (
        <Card className="at-state" aria-label="Semana sin sesiones">
          <h2 className="at-h">Sin sesiones esta semana</h2>
          <p className="at-muted">{name} no tiene entrenamientos programados del {rangeLabel(range.from, range.to)}.</p>
        </Card>
      ) : (
        <Card aria-labelledby="at-semana">
          <h2 id="at-semana" className="at-h">Semana</h2>
          <div className="at-days">
            {days.map((d) => (
              <section key={d.date} className={`at-day${d.isToday ? " at-day-today" : ""}`} aria-label={`${d.name} ${d.num}`}>
                <p className="at-day-head"><span>{d.name}</span> <b className="cu-num">{d.num}</b></p>
                {d.sessions.length === 0 ? (
                  <p className="at-muted at-rest">Descanso</p>
                ) : (
                  d.sessions.map((s) => {
                    const mark = markOf(s.status)!
                    const dur = durationText(s.estimate?.durationSeconds)
                    const dist = distanceText(s.estimate?.distanceMeters)
                    return (
                      <div key={s.id} className="at-ses" style={{ borderLeftColor: DISCIPLINE_VAR[s.discipline] }}>
                        <div className="at-ses-top">
                          <StatusMark status={mark} size={16} label={STATUS_TEXT[s.status]} />
                          <span className="at-ses-name">{s.name ?? DISC_LABEL[s.discipline]}</span>
                        </div>
                        <p className="at-muted">{DISC_LABEL[s.discipline]} · {STATUS_TEXT[s.status]}</p>
                        {(dur || dist) && <p className="at-muted">{[dur, dist].filter(Boolean).join(" · ")}</p>}
                        {s.rpe !== null && <p className="at-muted">RPE {s.rpe}</p>}
                      </div>
                    )
                  })
                )}
              </section>
            ))}
          </div>
        </Card>
      )}

      <div className="at-cols">
        <Card aria-labelledby="at-zonas">
          <h2 id="at-zonas" className="at-h">Zonas</h2>
          {zones.length === 0 ? (
            <p className="at-muted">Sin trabajo por zonas esta semana.</p>
          ) : (
            zones.map((z) => (
              <div key={z.discipline} className="at-zblock">
                <p className="at-zname">{DISC_LABEL[z.discipline]} <span className="at-muted">· {z.totalMinutes} min hechos</span></p>
                <ul className="at-zlist">
                  {z.rows.map((r) => (
                    <li key={r.zone} className="at-zrow">
                      <span className="at-zlabel">Z{r.zone}</span>
                      <span className="at-ztrack">
                        <span
                          className="at-zfill"
                          style={{ width: `${r.pct}%`, background: zoneColorVar(z.count, r.zone), color: zoneInkIsLight(z.count, r.zone) ? "#fff" : "var(--cu-ink)" }}
                        />
                      </span>
                      <span className="at-zval">{r.minutes} / {r.planned} min</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </Card>

        <Card aria-labelledby="at-totales">
          <h2 id="at-totales" className="at-h">Totales</h2>
          <p className="at-total-line"><b className="cu-num">{minutesText(week.totals.minutes)}</b></p>
          {week.totals.meters.planned > 0 && (
            <p className="at-muted">{distanceText(week.totals.meters.completed) ?? "0 m"} de {distanceText(week.totals.meters.planned)}</p>
          )}
          {week.totals.estimated && <p className="at-muted">Algunas duraciones son estimadas.</p>}
          {discs.length === 0 ? (
            <p className="at-muted">Sin sesiones por disciplina.</p>
          ) : (
            <table className="at-table">
              <thead><tr><th scope="col">Disciplina</th><th scope="col">Sesiones</th><th scope="col">Min</th></tr></thead>
              <tbody>
                {discs.map((d) => (
                  <tr key={d.discipline}>
                    <th scope="row"><span className="at-dot" style={{ background: DISCIPLINE_VAR[d.discipline] }} aria-hidden />{DISC_LABEL[d.discipline]}</th>
                    <td>{d.sessions.completed}/{d.sessions.planned}</td>
                    <td>{d.minutes ? `${Math.round(d.minutes.completed)}/${Math.round(d.minutes.planned)}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card aria-labelledby="at-voz">
        <h2 id="at-voz" className="at-h">La voz de {name.split(" ")[0]}</h2>
        {voice.length === 0 ? (
          <p className="at-muted">Sin comentarios esta semana.</p>
        ) : (
          <ul className="at-voice">
            {voice.map((c) => (
              <li key={`${c.sessionId}-${c.date}`} className="at-quote">
                <p className="at-quote-meta">{shortDate(c.date)} · {c.name ?? DISC_LABEL[c.discipline]}{c.rpe !== null ? ` · RPE ${c.rpe}` : ""}</p>
                <p className="at-quote-text">“{c.comment}”</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}

function ErrorCard({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Card className="at-state" aria-label="Error">
      <h2 className="at-h">No se pudo cargar {what}</h2>
      <p className="at-muted">Revisa tu conexión e inténtalo de nuevo.</p>
      <div><Pill onClick={onRetry}>Reintentar</Pill></div>
    </Card>
  )
}

function Skeleton({ inner }: { inner?: boolean }) {
  return (
    <div className="at-stack" aria-busy="true" aria-label="Cargando">
      {!inner && <div className="at-skel at-skel-head" />}
      <div className="at-skel at-skel-head" />
      <div className="at-skel at-skel-block" />
    </div>
  )
}
