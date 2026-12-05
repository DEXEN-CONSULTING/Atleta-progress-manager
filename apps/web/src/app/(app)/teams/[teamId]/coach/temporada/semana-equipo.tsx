"use client"

// Semana del equipo (Planificación): la matriz atletas × L–D de una semana, con minitarjetas de sesión
// (borde superior de la disciplina, título, duración y estado). La fila se expande para ver el detalle.
// Datos: `insights.teamWeek` (una sola consulta para todo el equipo); la semana vecina se precarga al pasar el cursor
// por las flechas y la matriz anterior se conserva mientras llega la siguiente.

import { Button, Card, Reveal, Skeleton, StatusMark, Table } from "@/components/coach-ui"
import { STATUS_LABEL } from "@/components/coach-ui/status-mark"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import Link from "next/link"
import { useMemo, useState } from "react"
import {
  DAY_LETTERS, DISCIPLINE_NAME, durationText, markOfStatus, sessionName, sessionsOn, weekDaysOf, weekLabel, weekStart, weekTotals, type WeekSessionRow,
} from "./semana-logic"
import { StateCard } from "./temporada-parts"

type Row = { athleteId: string; name: string }

export function SemanaEquipo({ teamId, today }: { teamId: string; today: string }) {
  const endurance = useFeature("endurance")
  const [offset, setOffset] = useState(0)
  const from = weekStart(today, offset)
  const utils = trpc.useUtils()
  const weekQ = trpc.insights.teamWeek.useQuery({ teamId, from }, { enabled: endurance, placeholderData: (prev) => prev, staleTime: 30_000 })
  const prefetch = (delta: number) => { if (endurance) void utils.insights.teamWeek.prefetch({ teamId, from: weekStart(today, offset + delta) }, { staleTime: 30_000 }) }
  const athletes: (Row & { sessions: WeekSessionRow[] })[] = useMemo(
    () => (weekQ.data ?? []).map((a) => ({ athleteId: a.athleteId, name: a.name, sessions: a.sessions as WeekSessionRow[] })),
    [weekQ.data],
  )

  const stepper = (
    <div className="te-wk-bar">
      <div className="te-wk-step" role="group" aria-label="Semana">
        <Button variant="secondary" className="cu-btn-icon" aria-label="Semana anterior" onMouseEnter={() => prefetch(-1)} onFocus={() => prefetch(-1)} onClick={() => setOffset((o) => o - 1)}><ChevronLeftIcon aria-hidden /></Button>
        <span className="te-wk-range cu-num" aria-live="polite">{weekLabel(from)}</span>
        <Button variant="secondary" className="cu-btn-icon" aria-label="Semana siguiente" onMouseEnter={() => prefetch(1)} onFocus={() => prefetch(1)} onClick={() => setOffset((o) => o + 1)}><ChevronRightIcon aria-hidden /></Button>
      </div>
      <Button variant="ghost" disabled={offset === 0} onClick={() => setOffset(0)}>Esta semana</Button>
    </div>
  )

  if (!endurance) {
    return <StateCard title="La semana del equipo requiere el módulo multideporte">Actívalo para ver las sesiones programadas de cada atleta, día por día.</StateCard>
  }
  if (weekQ.isLoading) return <SemanaSkeleton />
  if (athletes.length === 0 && !weekQ.isError) {
    return (
      <div className="te-stack">
        {stepper}
        <StateCard title="Aún no hay atletas">Cuando el equipo tenga atletas verás aquí su semana de entrenamiento, día por día.</StateCard>
      </div>
    )
  }
  const days = weekDaysOf(from)
  return (
    <div className="te-stack">
      <Reveal index={0}>{stepper}</Reveal>
      {weekQ.isError && (
        <Card className="te-state" aria-label="Error">
          <p className="te-muted">No se pudo cargar la semana del equipo.</p>
          <div><Button variant="secondary" onClick={() => void weekQ.refetch()}>Reintentar</Button></div>
        </Card>
      )}
      {athletes.length > 0 && <div aria-busy={weekQ.isPlaceholderData} style={weekQ.isPlaceholderData ? { opacity: 0.6, transition: "opacity 120ms" } : undefined}>
        <Matrix teamId={teamId} today={today} days={days} rows={athletes} />
      </div>}
    </div>
  )
}

function Matrix({ teamId, today, days, rows }: { teamId: string; today: string; days: string[]; rows: (Row & { sessions: WeekSessionRow[] })[] }) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const empty = rows.every((r) => weekTotals(r.sessions).count === 0)
  return (
    <>
      <Table label="Semana del equipo" className="te-wk">
        <thead>
          <tr>
            <th scope="col" className="te-wk-sticky">Atleta</th>
            {days.map((d, i) => (
              <th key={d} scope="col" className={d === today ? "te-wk-today" : undefined}>{DAY_LETTERS[i]} <span className="te-muted">{Number(d.slice(8, 10))}</span></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const expanded = open.has(r.athleteId)
            const tot = weekTotals(r.sessions)
            return (
              <tr key={r.athleteId}>
                <th scope="row" className="te-wk-sticky">
                  <span className="te-wk-who">
                    <button type="button" className="te-wk-toggle" aria-expanded={expanded} aria-label={`${expanded ? "Contraer" : "Expandir"} ${r.name}`} onClick={() => toggle(r.athleteId)}>
                      {expanded ? <ChevronDownIcon aria-hidden /> : <ChevronRightIcon aria-hidden />}
                    </button>
                    <span className="te-wk-name">
                      <Link href={`/teams/${teamId}/coach/temporada/atleta/${r.athleteId}`}>{r.name}</Link>
                      <span className="te-muted">{tot.count === 0 ? "Sin sesiones" : `${tot.count} ${tot.count === 1 ? "sesión" : "sesiones"}${tot.minutes > 0 ? ` · ${durationText(tot.minutes * 60)}` : ""}`}</span>
                    </span>
                  </span>
                </th>
                {days.map((d) => {
                  const list = sessionsOn(r.sessions, d)
                  return (
                    <td key={d} className={`te-wk-cell${list.length === 0 ? " te-wk-cell-empty" : ""}${d === today ? " te-wk-today" : ""}`}>
                      {list.map((s) => <MiniSession key={s.id} teamId={teamId} s={s} expanded={expanded} />)}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </Table>
      {empty && <p className="te-muted te-wk-note">Ningún atleta tiene sesiones programadas esta semana.</p>}
    </>
  )
}

function MiniSession({ teamId, s, expanded }: { teamId: string; s: WeekSessionRow; expanded: boolean }) {
  const dur = durationText(s.estimate?.durationSeconds)
  return (
    <Link href={`/teams/${teamId}/sesiones/${s.id}`} className="te-wk-mini" style={{ borderTopColor: DISCIPLINE_VAR[s.discipline] }}>
      <span className="te-wk-mini-title"><StatusMark status={markOfStatus(s.status)} size={14} /><span className="te-clip">{sessionName(s)}</span></span>
      {dur && <span className="te-muted te-wk-mini-sub">{dur}</span>}
      {expanded && <span className="te-muted te-wk-mini-sub">{DISCIPLINE_NAME[s.discipline]} · {STATUS_LABEL[markOfStatus(s.status)]}</span>}
    </Link>
  )
}

function SemanaSkeleton({ bare }: { bare?: boolean }) {
  const body = (
    <Card className="te-wk-skel" aria-busy="true" aria-label="Cargando la semana">
      <Skeleton height={28} />
      {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={52} />)}
    </Card>
  )
  return bare ? body : <div className="te-stack">{body}</div>
}
