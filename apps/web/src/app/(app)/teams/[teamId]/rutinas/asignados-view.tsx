"use client"

// Historial (coach, antes "Asignados"): registro de las sesiones de los atletas, de lo más reciente a lo más antiguo,
// con filtros de estado, atleta, disciplina y fechas. Una fila por atleta y sesión; abrir una lleva a su detalle.
// Ya no es un punto de entrada para asignar (eso vive en Calendario y Biblioteca). Detrás: `sessions.page` con
// `order: "desc"` (cursor + filtros en el servidor) y `sessions.cancel`.

import { Button, Card, DateRangeField, FilterSelect, Pill, Reveal, Skeleton, StatusMark, Table } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { useTeamSportMode } from "@/lib/team-mode"
import { trpc } from "@/lib/trpc/client"
import { Link2Icon } from "lucide-react"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { DISCIPLINE_NAME, type HomeDiscipline } from "../coach/inicio/inicio-logic"
import "../coach/inicio/inicio.css"
import {
  AS_STATUSES, AS_STATUS_LABEL, PAGE_LIMIT, buildRows, dayLabel, defaultFilters, formatDuration, filterRows, groupByDay, localToday, rowsLabel, serverFilters, statusMark,
  type AsRow, type Filters, type SessionLike,
} from "./asignados-logic"
import "../atletas/atletas.css"
import "./asignados.css"

const DISCIPLINES: HomeDiscipline[] = ["strength", "swim", "bike", "run"]

export function HistorialView({ teamId }: { teamId: string }) {
  const today = useMemo(() => localToday(), [])
  const { isMultisport } = useTeamSportMode(teamId)
  // Los filtros sobreviven a abrir una sesión y volver (misma pestaña)
  const storeKey = `atleta:historial:${teamId}`
  const [f, setF] = useState<Filters>(() => {
    try {
      const saved = typeof window !== "undefined" ? window.sessionStorage.getItem(storeKey) : null
      if (saved) return { ...defaultFilters(today), ...(JSON.parse(saved) as Partial<Filters>) }
    } catch { /* sin almacenamiento: filtros por defecto */ }
    return defaultFilters(today)
  })
  useEffect(() => {
    try { window.sessionStorage.setItem(storeKey, JSON.stringify(f)) } catch { /* sin almacenamiento */ }
  }, [f, storeKey])
  const set = (p: Partial<Filters>) => setF((c) => ({ ...c, ...p }))

  const members = trpc.teams.members.useQuery({ teamId })
  const filtersKey = serverFilters(f, today)
  const q = trpc.sessions.page.useInfiniteQuery(
    { teamId, ...filtersKey, limit: PAGE_LIMIT, order: "desc" },
    { getNextPageParam: (last) => last.nextCursor ?? undefined, placeholderData: (prev) => prev },
  )
  const shares = trpc.share.listForTeam.useQuery({ teamId }, { refetchInterval: 15000 })
  const cancel = trpc.sessions.cancel.useMutation({ onSuccess: () => { void q.refetch() } })

  const athletes = useMemo(() => (members.data ?? []).filter((m) => m.role === "athlete" || m.selfAthlete), [members.data])
  const sessions = useMemo<SessionLike[]>(
    () => (q.data?.pages.flatMap((p) => p.items) ?? []) as unknown as SessionLike[],
    [q.data],
  )
  const all = useMemo(() => buildRows(sessions, today), [sessions, today])
  const rows = useMemo(() => filterRows(all, f), [all, f])
  const groups = useMemo(() => groupByDay(rows), [rows])

  const loading = q.isLoading || members.isLoading
  const failed = q.isError
  const filtered = !!(f.status || f.athleteId || f.discipline)

  // Carga automática al llegar al final; "Cargar más" queda como respaldo
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el || !q.hasNextPage || q.isFetchingNextPage) return
    const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting) void q.fetchNextPage() }, { rootMargin: "300px" })
    io.observe(el)
    return () => io.disconnect()
  }, [q.hasNextPage, q.isFetchingNextPage, q.fetchNextPage, rows.length])

  const onCancel = (r: AsRow) => {
    if (confirm(`¿Cancelar "${r.title}"${r.athleteId ? ` (${r.athleteName})` : ""}? Se cancela para todos los atletas asignados.`)) cancel.mutate({ id: r.sessionId })
  }

  return (
    <Reveal>
      <div className="as-head">
        <span className="as-count" aria-live="polite">{loading ? "Cargando…" : rowsLabel(rows.length)}{!loading && q.hasNextPage && " · hay más"}</span>
      </div>

      <div className="as-filters">
        <div className="as-chips">
          <div className="ci-chips" role="group" aria-label="Estado">
            {AS_STATUSES.map((s) => (
              <Pill key={s} variant={f.status === s ? "active" : "neutral"} onClick={() => set({ status: f.status === s ? null : s })}>{AS_STATUS_LABEL[s]}</Pill>
            ))}
          </div>
          {isMultisport && (
            <div className="ci-chips" role="group" aria-label="Disciplina">
              {DISCIPLINES.map((d) => (
                <Pill key={d} variant={f.discipline === d ? "active" : "neutral"} onClick={() => set({ discipline: f.discipline === d ? null : d })}>{DISCIPLINE_NAME[d]}</Pill>
              ))}
            </div>
          )}
        </div>
        <FilterSelect label="Atleta" value={f.athleteId} onChange={(v) => set({ athleteId: v })} options={athletes.map((a) => ({ value: a.userId, label: a.userName || a.userEmail || "Atleta" }))} />
        <DateRangeField from={f.from} to={f.to} today={today} onChange={(r) => set(r)} />
      </div>

      {loading ? (
        <div aria-busy="true" aria-label="Cargando historial" className="as-skel">
          {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} height={46} />)}
        </div>
      ) : failed ? (
        <Card className="at-empty">
          <p className="ci-muted">No pudimos cargar el historial.</p>
          <Button variant="secondary" onClick={() => { void q.refetch() }}>Reintentar</Button>
        </Card>
      ) : rows.length === 0 && !q.hasNextPage ? (
        <Card className="at-empty">
          <strong>{filtered ? "Ninguna sesión coincide con los filtros" : "No hay sesiones en estas fechas"}</strong>
          <p className="ci-muted">{filtered ? "Prueba con otro estado o atleta, o amplía el rango de fechas." : "Amplía el rango de fechas para ver sesiones anteriores."}</p>
          {filtered
            ? <Button variant="secondary" onClick={() => set({ status: null, athleteId: null, discipline: null })}>Limpiar filtros</Button>
            : <Button variant="secondary" href={`/teams/${teamId}/coach/calendario`}>Ir al calendario</Button>}
        </Card>
      ) : (
        <>
          <Table label="Historial de sesiones" className="as-wrap">
            <thead>
              <tr>
                <th scope="col">Atleta</th>
                <th scope="col">Entrenamiento</th>
                <th scope="col">Estado</th>
                <th scope="col" className="as-num">RPE</th>
                <th scope="col"><span className="cu-sr">Acciones</span></th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.date} data-stagger>
                <tr className="as-day"><th colSpan={5} scope="colgroup" data-today={g.date === today}>{dayLabel(g.date, today)}</th></tr>
                {g.rows.map((r) => <Row key={r.key} r={r} teamId={teamId} busy={cancel.isPending} multisport={isMultisport} onCancel={onCancel} />)}
              </tbody>
            ))}
          </Table>
          <div className="as-cards" aria-label="Historial de sesiones">
            {groups.map((g) => (
              <section key={g.date} data-stagger>
                <h3 className="as-cday" data-today={g.date === today}>{dayLabel(g.date, today)}</h3>
                {g.rows.map((r) => <CardRow key={r.key} r={r} teamId={teamId} busy={cancel.isPending} multisport={isMultisport} onCancel={onCancel} />)}
              </section>
            ))}
          </div>
          {q.hasNextPage && (
            <div className="at-more" ref={sentinel}>
              <Button variant="secondary" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{q.isFetchingNextPage ? "Cargando…" : "Cargar más"}</Button>
            </div>
          )}
        </>
      )}
      {cancel.isError && <p className="as-err" role="alert">No se pudo cancelar la sesión. Inténtalo de nuevo.</p>}

      {(shares.data?.length ?? 0) > 0 && !f.athleteId && (
        <section className="as-shares" aria-label="Enlaces activos">
          <h2 className="as-h">Enlaces activos</h2>
          <ul data-stagger>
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
          <span className="ci-muted">{[multisport ? DISCIPLINE_NAME[r.discipline] : null, r.durationMin ? formatDuration(r.durationMin) : null, r.time ? `a las ${r.time}` : null].filter(Boolean).join(" · ") || " "}</span>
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

function CardRow({ r, teamId, busy, multisport, onCancel }: { r: AsRow; teamId: string; busy: boolean; multisport: boolean; onCancel: (r: AsRow) => void }) {
  const meta = [multisport ? DISCIPLINE_NAME[r.discipline] : null, r.durationMin ? formatDuration(r.durationMin) : null, r.time ? `a las ${r.time}` : null].filter(Boolean).join(" · ")
  return (
    <article className="as-card">
      <span className="ci-who">
        <span className="ci-avatar" aria-hidden>{r.athleteName.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>
        <span className="ci-who-text ci-clip">{r.athleteName}</span>
      </span>
      <Link href={`/teams/${teamId}/sesiones/${r.sessionId}`} className="as-train" style={{ borderLeftColor: DISCIPLINE_VAR[r.discipline] }}>
        <b className="ci-clip">{r.title}</b>
        {meta && <span className="ci-muted">{meta}</span>}
      </Link>
      <div className="as-card-foot">
        <span className="as-status"><StatusMark status={statusMark(r.status)} size={18} label={AS_STATUS_LABEL[r.status]} />{AS_STATUS_LABEL[r.status]}</span>
        {r.rpe !== null && <span className="as-rpe">RPE <b className="cu-num">{r.rpe}</b></span>}
        <span className="as-actions">
          <Button variant="ghost" href={`/teams/${teamId}/sesiones/${r.sessionId}`}>Ver</Button>
          {r.cancellable && <Button variant="ghost" disabled={busy} onClick={() => onCancel(r)}>Cancelar</Button>}
        </span>
      </div>
    </article>
  )
}
