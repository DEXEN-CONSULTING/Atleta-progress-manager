"use client"

// Inicio del coach (T1.2, V14): números héroe, "¿Quién te necesita hoy?" y tabla de atletas Lista/Semana.

import { Card, HeroNumber, Pill, StatusMark } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { useState } from "react"
import {
  type DashboardHome, type HomeAthlete, PENDING_LABEL, filterAthletes, loadText, longDate, mesoText, minutesText,
  pendingText, quickActionLabel, quickActions, sessionMarks, sessionsText, sortAthletes, sortPendings, teamSummary,
} from "./inicio-logic"
import "./inicio.css"

const MAX_PENDINGS = 6

export function InicioView({ teamId }: { teamId: string }) {
  const q = trpc.dashboard.home.useQuery({ teamId })
  if (q.isLoading) return <InicioSkeleton />
  if (q.isError || !q.data) {
    return (
      <Card className="ci-state" aria-label="Error">
        <h2 className="ci-h">No se pudo cargar el Inicio</h2>
        <p className="ci-muted">Revisa tu conexión e inténtalo de nuevo.</p>
        <div><Pill onClick={() => q.refetch()}>Reintentar</Pill></div>
      </Card>
    )
  }
  const home = q.data as DashboardHome
  if (home.athletes.length === 0) {
    return (
      <Card className="ci-state" aria-label="Sin atletas">
        <h2 className="ci-h">Aún no tienes atletas</h2>
        <p className="ci-muted">Invita a tus atletas al equipo para ver aquí su cumplimiento y carga.</p>
        <div><Pill href={`/teams/${teamId}/equipo`} variant="cta">Ir a Equipo</Pill></div>
      </Card>
    )
  }
  return <InicioContent teamId={teamId} home={home} />
}

function InicioSkeleton() {
  return (
    <div className="ci-stack" aria-busy="true" aria-label="Cargando Inicio">
      <div className="ci-heroes">
        {[0, 1, 2].map((i) => <div key={i} className="ci-skel ci-skel-hero" />)}
      </div>
      <div className="ci-skel ci-skel-block" />
      <div className="ci-skel ci-skel-block ci-skel-tall" />
    </div>
  )
}

function InicioContent({ teamId, home }: { teamId: string; home: DashboardHome }) {
  const sum = teamSummary(home)
  const pendings = sortPendings(home.pendings)
  const eco = sum.method === "eco"
  return (
    <div className="ci-stack">
      <p className="ci-muted ci-date">{longDate(home.today)} · semana {home.week.from.slice(5).replace("-", "/")} – {home.week.to.slice(5).replace("-", "/")}</p>

      <Card className="ci-heroes" aria-label="Resumen del equipo">
        <HeroNumber label="Cumplimiento" value={sum.compliance} unit="%" />
        <div>
          <HeroNumber label={eco ? "Carga hecha (ECOs)" : "Carga hecha (sRPE)"} value={sum.loadDone} />
          <p className="ci-sub">
            {eco && sum.loadPlanned !== null ? `de ${sum.loadPlanned.toLocaleString("es-MX")} programados` : `${sum.completedMinutes.toLocaleString("es-MX")} de ${sum.plannedMinutes.toLocaleString("es-MX")} min`}
          </p>
        </div>
        <div>
          <HeroNumber label="Atletas con atención" value={sum.attentionCount} />
          <p className="ci-sub">de {sum.athleteCount}</p>
        </div>
      </Card>

      <Card aria-labelledby="ci-quien">
        <h2 id="ci-quien" className="ci-h">¿Quién te necesita hoy?</h2>
        {pendings.length === 0 ? (
          <p className="ci-muted ci-ok"><StatusMark status="done" size={18} /> Nadie por ahora. Todo al día.</p>
        ) : (
          <ul className="ci-pendings">
            {pendings.slice(0, MAX_PENDINGS).map((p, i) => (
              <li key={`${p.kind}-${p.athleteId}-${p.sessionId ?? i}`} className="ci-pending">
                <span className="ci-tag">{PENDING_LABEL[p.kind]}</span>
                <span className="ci-pending-body">
                  <b>{p.athleteName}</b>
                  <span className="ci-muted">{pendingText(p)}</span>
                </span>
                <span className="ci-actions" aria-label={`Acciones rápidas para ${p.athleteName}`}>
                  {quickActions(p, teamId).map((a, j) => (
                    <a key={a.key} className={j === 0 ? "ci-quick ci-quick-main" : "ci-quick ci-quick-alt"} href={a.href} aria-label={quickActionLabel(a, p.athleteName)}>{a.label}</a>
                  ))}
                </span>
                <a className="ci-quick ci-quick-desktop" href={`/teams/${teamId}/coach/atletas/${p.athleteId}`} aria-label={`Abrir expediente de ${p.athleteName}`}>Ver</a>
              </li>
            ))}
          </ul>
        )}
        {pendings.length > MAX_PENDINGS && <p className="ci-muted ci-more">y {pendings.length - MAX_PENDINGS} más</p>}
      </Card>

      <AthletesTable teamId={teamId} athletes={home.athletes} />
    </div>
  )
}

function AthletesTable({ teamId, athletes }: { teamId: string; athletes: HomeAthlete[] }) {
  const [mode, setMode] = useState<"list" | "week">("list")
  const [onlyAttention, setOnlyAttention] = useState(false)
  const rows = sortAthletes(filterAthletes(athletes, onlyAttention))
  const flagged = athletes.filter((a) => a.attention).length
  return (
    <Card aria-labelledby="ci-atletas">
      <div className="ci-bar">
        <h2 id="ci-atletas" className="ci-h">Atletas</h2>
        <div className="ci-tools">
          <Pill variant={onlyAttention ? "active" : "neutral"} onClick={() => setOnlyAttention((v) => !v)}>Con atención {flagged}</Pill>
          <div className="ci-seg" role="group" aria-label="Vista de la tabla">
            <Pill variant={mode === "list" ? "active" : "neutral"} onClick={() => setMode("list")}>Lista</Pill>
            <Pill variant={mode === "week" ? "active" : "neutral"} onClick={() => setMode("week")}>Semana</Pill>
          </div>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="ci-muted">Ningún atleta requiere atención.</p>
      ) : (
        <div className="ci-scroll">
          <table className="ci-table">
            <thead>
              <tr>
                <th scope="col">Atleta</th>
                <th scope="col">Cumplimiento</th>
                {mode === "week" && <th scope="col">Sesiones</th>}
                <th scope="col">Carga</th>
                {mode === "list" && <th scope="col">Meso</th>}
                <th scope="col">Atención</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.athleteId}>
                  <th scope="row" className="ci-name"><a href={`/teams/${teamId}/coach/atletas/${a.athleteId}`}>{a.name}</a></th>
                  <td className="cu-num ci-pct" data-label="Cumplimiento">{a.compliance === null ? "—" : `${Math.round(a.compliance)}%`}</td>
                  {mode === "week" && (
                    <td data-label="Sesiones">
                      <span className="ci-marks" role="img" aria-label={sessionsText(a.sessions)} title={sessionsText(a.sessions)}>
                        {sessionMarks(a.sessions).map((s, i) => <StatusMark key={i} status={s} size={16} />)}
                        {a.sessions.planned === 0 && <span className="ci-muted">Sin sesiones</span>}
                      </span>
                    </td>
                  )}
                  <td data-label="Carga">
                    <span>{loadText(a.load)}</span>
                    <span className="ci-muted ci-block">{minutesText(a.load)}</span>
                  </td>
                  {mode === "list" && <td className="ci-muted" data-label="Meso">{mesoText(a.mesocycle)}</td>}
                  <td data-label="Atención">
                    {a.attention ? (
                      <span className="ci-flag"><span aria-hidden>▲</span> Atención</span>
                    ) : (
                      <span className="ci-ok"><StatusMark status="done" size={16} label="Al día" /> <span className="ci-muted">Al día</span></span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="ci-muted ci-foot">
        <a href={`/teams/${teamId}/equipo`}>Gestionar equipo</a>
      </p>
    </Card>
  )
}
