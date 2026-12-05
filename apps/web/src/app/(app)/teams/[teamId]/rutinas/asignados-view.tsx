"use client"

// Asignados (coach): sesiones asignadas por día, con filtros de estado, atleta, disciplina y fechas.
// Una fila por atleta y sesión; lo que hay detrás es `sessions.list` (con from/to/limit) y `sessions.cancel`.

import { Button, Card, Pill, Reveal, Skeleton, StatusMark, Table } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { useFeature } from "@/lib/features"
import { useTeamSportMode } from "@/lib/team-mode"
import { trpc } from "@/lib/trpc/client"
import { Link2Icon, PlusIcon } from "lucide-react"
import Link from "next/link"
import { useMemo, useState } from "react"
import { DISCIPLINE_NAME, type HomeDiscipline } from "../coach/inicio/inicio-logic"
import "../coach/inicio/inicio.css"
import {
  AS_STATUSES, AS_STATUS_LABEL, PAGE_SIZE, QUERY_LIMIT, buildRows, dayLabel, defaultFilters, filterRows, groupByDay, localToday, rowsLabel, statusMark,
  type AsRow, type Filters, type SessionLike,
} from "./asignados-logic"
import "../atletas/atletas.css"
import "./asignados.css"

const DISCIPLINES: HomeDiscipline[] = ["strength", "swim", "bike", "run"]

export function AsignadosView({ teamId }: { teamId: string }) {
  const today = useMemo(() => localToday(), [])
  const hasEvaluation = useFeature("evaluation")
  const { isMultisport } = useTeamSportMode(teamId)
  const [f, setF] = useState<Filters>(() => defaultFilters(today))
  const [shown, setShown] = useState(PAGE_SIZE)
  const set = (p: Partial<Filters>) => { setF((c) => ({ ...c, ...p })); setShown(PAGE_SIZE) }

  const members = trpc.teams.members.useQuery({ teamId })
  const range = { from: f.from || undefined, to: f.to || undefined }
  const training = trpc.sessions.list.useQuery({ teamId, category: "training", ...range, limit: QUERY_LIMIT })
  const evaluation = trpc.sessions.list.useQuery({ teamId, category: "evaluation", ...range, limit: QUERY_LIMIT }, { enabled: hasEvaluation })
  const shares = trpc.share.listForTeam.useQuery({ teamId }, { refetchInterval: 15000 })
  const cancel = trpc.sessions.cancel.useMutation({ onSuccess: () => { void training.refetch(); if (hasEvaluation) void evaluation.refetch() } })

  const athletes = useMemo(() => (members.data ?? []).filter((m) => m.role === "athlete" || m.selfAthlete), [members.data])
  const sessions = useMemo<SessionLike[]>(
    () => [...(training.data ?? []), ...(hasEvaluation ? evaluation.data ?? [] : [])] as unknown as SessionLike[],
    [training.data, evaluation.data, hasEvaluation],
  )
  const all = useMemo(() => buildRows(sessions, today), [sessions, today])
  const rows = useMemo(() => filterRows(all, f), [all, f])
  const groups = useMemo(() => groupByDay(rows), [rows])

  const loading = training.isLoading || members.isLoading || (hasEvaluation && evaluation.isLoading)
  const failed = training.isError || (hasEvaluation && evaluation.isError)
  const filtered = !!(f.status || f.athleteId || f.discipline)

  // Paginación por filas: se recortan los grupos hasta completar `shown`
  let left = shown
  const visible = groups.map((g) => {
    const take = g.rows.slice(0, Math.max(0, left))
    left -= take.length
    return { ...g, rows: take }
  }).filter((g) => g.rows.length > 0)

  const onCancel = (r: AsRow) => {
    if (confirm(`¿Cancelar "${r.title}"${r.athleteId ? ` (${r.athleteName})` : ""}? Se cancela para todos los atletas asignados.`)) cancel.mutate({ id: r.sessionId })
  }

  return (
    <Reveal>
      <div className="as-head">
        <span className="as-count" aria-live="polite">{loading ? "Cargando…" : rowsLabel(rows.length)}</span>
        <Button href={`/teams/${teamId}/sesiones/new`}><PlusIcon aria-hidden />Asignar sesión</Button>
      </div>

      <div className="as-filters">
        <div className="ci-chips" role="group" aria-label="Estado">
          {AS_STATUSES.map((s) => (
            <Pill key={s} variant={f.status === s ? "active" : "neutral"} onClick={() => set({ status: f.status === s ? null : s })}>{AS_STATUS_LABEL[s]}</Pill>
          ))}
        </div>
        <div className="as-fields">
          <label className="as-field">
            <span>Atleta</span>
            <select value={f.athleteId ?? ""} onChange={(e) => set({ athleteId: e.target.value || null })}>
              <option value="">Todos</option>
              {athletes.map((a) => <option key={a.userId} value={a.userId}>{a.userName || a.userEmail}</option>)}
            </select>
          </label>
          <label className="as-field"><span>Desde</span><input type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="as-field"><span>Hasta</span><input type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>
        {isMultisport && (
          <div className="ci-chips" role="group" aria-label="Disciplina">
            {DISCIPLINES.map((d) => (
              <Pill key={d} variant={f.discipline === d ? "active" : "neutral"} onClick={() => set({ discipline: f.discipline === d ? null : d })}>{DISCIPLINE_NAME[d]}</Pill>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div aria-busy="true" aria-label="Cargando asignaciones" className="as-skel">
          {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} height={46} />)}
        </div>
      ) : failed ? (
        <Card className="at-empty">
          <p className="ci-muted">No pudimos cargar las sesiones asignadas.</p>
          <Button variant="secondary" onClick={() => { void training.refetch(); if (hasEvaluation) void evaluation.refetch() }}>Reintentar</Button>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="at-empty">
          <strong>{filtered ? "Ninguna sesión coincide con los filtros" : "No hay sesiones en estas fechas"}</strong>
          <p className="ci-muted">{filtered ? "Prueba con otro estado o atleta, o amplía el rango de fechas." : "Asigna un entrenamiento a tus atletas o amplía el rango de fechas."}</p>
          {filtered
            ? <Button variant="secondary" onClick={() => set({ status: null, athleteId: null, discipline: null })}>Limpiar filtros</Button>
            : <Button href={`/teams/${teamId}/sesiones/new`}>Asignar sesión</Button>}
        </Card>
      ) : (
        <>
          <Table label="Sesiones asignadas" className="as-wrap">
            <thead>
              <tr>
                <th scope="col">Atleta</th>
                <th scope="col">Entrenamiento</th>
                <th scope="col">Estado</th>
                <th scope="col" className="as-num">RPE</th>
                <th scope="col"><span className="cu-sr">Acciones</span></th>
              </tr>
            </thead>
            {visible.map((g) => (
              <tbody key={g.date}>
                <tr className="as-day"><th colSpan={5} scope="colgroup" data-today={g.date === today}>{dayLabel(g.date, today)}</th></tr>
                {g.rows.map((r) => <Row key={r.key} r={r} teamId={teamId} busy={cancel.isPending} multisport={isMultisport} onCancel={onCancel} />)}
              </tbody>
            ))}
          </Table>
          {shown < rows.length && <div className="at-more"><Button variant="secondary" onClick={() => setShown((s) => s + PAGE_SIZE)}>Mostrar más</Button></div>}
        </>
      )}
      {cancel.isError && <p className="as-err" role="alert">No se pudo cancelar la sesión. Inténtalo de nuevo.</p>}

      {(shares.data?.length ?? 0) > 0 && !f.athleteId && (
        <section className="as-shares" aria-label="Enlaces activos">
          <h2 className="as-h">Enlaces activos</h2>
          <ul>
            {shares.data!.map((sh) => (
              <li key={sh.routineId}>
                <Link href={`/teams/${teamId}/rutinas/enlace/${sh.routineId}`}><Link2Icon aria-hidden />{sh.routineName}</Link>
                <span className="ci-muted">{sh.stats.started === 0 ? "Nadie ha entrado todavía" : `${sh.stats.started} empezaron · ${sh.stats.completed} terminaron`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Reveal>
  )
}

function Row({ r, teamId, busy, multisport, onCancel }: { r: AsRow; teamId: string; busy: boolean; multisport: boolean; onCancel: (r: AsRow) => void }) {
  return (
    <tr>
      <td>
        <span className="ci-who">
          <span className="ci-avatar" aria-hidden>{r.athleteName.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>
          <span className="ci-who-text ci-clip">{r.athleteName}</span>
        </span>
      </td>
      <td>
        <Link href={`/teams/${teamId}/sesiones/${r.sessionId}`} className="as-train" style={{ borderLeftColor: DISCIPLINE_VAR[r.discipline] }}>
          <b className="ci-clip">{r.title}</b>
          <span className="ci-muted">{[multisport ? DISCIPLINE_NAME[r.discipline] : null, r.time ? `${r.time} h` : null].filter(Boolean).join(" · ") || " "}</span>
        </Link>
      </td>
      <td><span className="as-status"><StatusMark status={statusMark(r.status)} size={18} label={AS_STATUS_LABEL[r.status]} />{AS_STATUS_LABEL[r.status]}</span></td>
      <td className="as-num">{r.rpe !== null ? <b className="cu-num">{r.rpe}</b> : <span className="ci-muted">—</span>}</td>
      <td className="as-actions">
        <Button variant="ghost" href={`/teams/${teamId}/sesiones/${r.sessionId}`}>Ver</Button>
        {r.cancellable && <Button variant="ghost" disabled={busy} onClick={() => onCancel(r)}>Cancelar</Button>}
      </td>
    </tr>
  )
}
