"use client"

// Expediente del atleta · pestaña Plan (T1.4): plan activo, semana N de M, tira de semanas con carga
// programada vs hecha (ECO con modelo vigente, si no minutos) y sesiones de la semana en curso.

import { Button, Card, MenuButton, PlannedDoneBars, Reveal, Skeleton as Skel, StatusMark, toast, useConfirm } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { trpc } from "@/lib/trpc/client"
import { Trash2Icon } from "lucide-react"
import type { LoadModel } from "@atleta/endurance"
import type { DashboardHome } from "../../../inicio/inicio-logic"
import { shortDate } from "../../../inicio/inicio-logic"
import { type AthleteWeek, DISC_LABEL, STATUS_TEXT, distanceText, durationText, markOf, rangeLabel } from "../atleta-logic"
import {
  type PlanScheduleWeek, headline, loadText, phaseOf, planWeeks, stripBars, templateHref, unifyUnit, unitLabel, weekLoadOf, weekSessionList,
} from "./plan-logic"
import "./plan.css"

export function PlanTab({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const homeQ = trpc.dashboard.home.useQuery({ teamId })
  const home = homeQ.data as DashboardHome | undefined
  const meso = home?.athletes.find((a) => a.athleteId === athleteId)?.mesocycle ?? null

  if (homeQ.isLoading) return <Skeleton />
  if (homeQ.isError || !home) return <ErrorCard onRetry={() => homeQ.refetch()} />
  if (!meso) {
    return (
      <Card className="pl-state" aria-label="Sin plan activo">
        <h2 className="pl-h">Sin plan activo</h2>
        <p className="pl-muted">Este atleta no tiene un plan en curso esta semana.</p>
        <div><Button href={`/teams/${teamId}/coach/constructor`}>Ir al constructor</Button></div>
      </Card>
    )
  }
  return <PlanBody teamId={teamId} athleteId={athleteId} home={home} meso={meso} />
}

function PlanBody({ teamId, athleteId, home, meso }: {
  teamId: string
  athleteId: string
  home: DashboardHome
  meso: NonNullable<DashboardHome["athletes"][number]["mesocycle"]>
}) {
  const planQ = trpc.plans.get.useQuery({ planId: meso.planId })
  const modelQ = trpc.loadModel.get.useQuery({ teamId })
  const refs = planWeeks(home.week.from, meso.week, meso.totalWeeks)
  const weekQs = trpc.useQueries((t) => refs.map((r) => t.insights.athleteWeek({ teamId, athleteId, from: r.from, to: r.to })))

  if (planQ.isLoading || modelQ.isLoading || weekQs.every((q) => q.isLoading)) return <Skeleton />
  const current = weekQs[meso.week - 1]
  if (planQ.isError || modelQ.isError || !current || current.isError || !current.data) {
    return <ErrorCard onRetry={() => { planQ.refetch(); modelQ.refetch(); weekQs.forEach((q) => q.refetch()) }} />
  }

  const model = (modelQ.data?.method === "eco" ? modelQ.data.model : null) as LoadModel | null
  const loads = weekQs.map((q) => (q.data ? weekLoadOf(q.data as AthleteWeek, model) : null))
  const unit = unifyUnit(loads)
  const bars = stripBars(refs, loads, unit)
  const schedule = (planQ.data?.schedule ?? []) as PlanScheduleWeek[]
  const phase = phaseOf(schedule, meso.week)
  const sessions = weekSessionList((current.data as AthleteWeek).sessions)
  const href = templateHref(teamId, meso.planId)
  const anyEstimated = loads.some((l) => l?.estimated)

  return (
    <div className="pl-stack">
      <Reveal index={0}><Card className="pl-head" aria-label="Plan activo">
        <div>
          <h2 className="pl-title">{meso.planName}</h2>
          <p className="pl-muted">{headline(meso.planName, meso.week, meso.totalWeeks)}{phase ? ` · ${phase}` : ""}</p>
        </div>
        <div className="pl-grow" />
        {href && <Button variant="secondary" href={href}>Editar plantilla</Button>}
        <CancelPlanMenu athleteId={athleteId} planName={meso.planName} assignments={planQ.data?.assignments ?? []} />
      </Card></Reveal>

      <Reveal index={1}><Card aria-labelledby="pl-semanas">
        <h2 id="pl-semanas" className="pl-h">Semanas del mesociclo</h2>
        <PlannedDoneBars
          title="Carga programada y hecha por semana del mesociclo"
          unit={unitLabel(unit)}
          width={640}
          height={180}
          data={bars.map((b) => ({ label: `S${b.n}`, planned: Math.round(b.planned), done: Math.round(b.done), current: b.state === "current" }))}
        />
        <div className="pl-legend">
          <span><i style={{ background: "var(--cu-phase-1)" }} />Programado</span>
          <span><i style={{ background: "var(--cu-ink)" }} />Hecho</span>
          <span>Unidad: {unitLabel(unit)}{unit === "eco" && anyEstimated ? " (estimado)" : ""}</span>
        </div>
      </Card></Reveal>

      <Reveal index={2}><Card aria-labelledby="pl-sesiones">
        <h2 id="pl-sesiones" className="pl-h">Esta semana · {rangeLabel(refs[meso.week - 1]!.from, refs[meso.week - 1]!.to)}</h2>
        {sessions.length === 0 ? (
          <p className="pl-muted">Sin sesiones programadas esta semana.</p>
        ) : (
          <ul className="pl-list" data-stagger>
            {sessions.map((s) => {
              const mark = markOf(s.status)!
              const meta = [DISC_LABEL[s.discipline], durationText(s.estimate?.durationSeconds), distanceText(s.estimate?.distanceMeters)].filter(Boolean).join(" · ")
              return (
                <li key={s.id} className="pl-ses" style={{ borderLeftColor: DISCIPLINE_VAR[s.discipline] }}>
                  <span className="pl-ses-date">{shortDate(s.date)}</span>
                  <span className="pl-ses-name">
                    {s.name ?? DISC_LABEL[s.discipline]}
                    <span className="pl-muted" style={{ display: "block", marginTop: 0 }}>{meta}</span>
                  </span>
                  <StatusMark status={mark} size={16} label={STATUS_TEXT[s.status]} />
                  <span>{STATUS_TEXT[s.status]}</span>
                </li>
              )
            })}
          </ul>
        )}
      </Card></Reveal>
    </div>
  )
}

function Skeleton() {
  return (
    <div className="pl-stack" aria-busy="true" aria-label="Cargando plan">
      <Skel height={90} radius={24} />
      <Skel height={240} radius={24} />
      <Skel height={180} radius={24} />
    </div>
  )
}

function ErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <Card className="pl-state" aria-label="Error al cargar el plan">
      <h2 className="pl-h">No pudimos cargar el plan</h2>
      <p className="pl-muted">Revisa tu conexión e inténtalo de nuevo.</p>
      <div><Button variant="secondary" onClick={onRetry}>Reintentar</Button></div>
    </Card>
  )
}

type PlanAssignment = { assignmentId: string; status: string; athletes: { athleteId: string; name: string }[]; sessions: { total: number; completed: number; cancelled: number } }

/** Cancelar el plan aplicado a este atleta (N2: afecta a sesiones ya entregadas; sin deshacer). */
function CancelPlanMenu({ athleteId, planName, assignments }: { athleteId: string; planName: string; assignments: PlanAssignment[] }) {
  const utils = trpc.useUtils()
  const cancel = trpc.plans.cancelAssignment.useMutation()
  const { confirm, node } = useConfirm()
  const current = assignments.find((a) => a.status === "active" && a.athletes.some((x) => x.athleteId === athleteId))
  if (!current) return null
  const pending = Math.max(0, current.sessions.total - current.sessions.completed - current.sessions.cancelled)
  const others = current.athletes.filter((x) => x.athleteId !== athleteId)
  const ask = async () => {
    const ok = await confirm({
      title: `¿Cancelar el plan «${planName}»?`,
      body: `Se cancelan las sesiones pendientes del plan (${pending}) y dejan de verse en el calendario. Las sesiones ya hechas o iniciadas se conservan. No se puede deshacer.`,
      warning: others.length > 0 ? `Esta aplicación del plan también incluye a ${others.map((x) => x.name).join(", ")}: se cancela para todos.` : undefined,
      note: "La plantilla sigue en tu biblioteca.",
      confirmLabel: pending > 0 ? `Cancelar ${pending} ${pending === 1 ? "sesión" : "sesiones"}` : "Cancelar plan",
    })
    if (!ok) return
    try {
      const r = await cancel.mutateAsync({ assignmentId: current.assignmentId })
      await Promise.all([utils.plans.get.invalidate(), utils.dashboard.home.invalidate(), utils.sessions.invalidate(), utils.insights.invalidate()])
      toast(`Plan cancelado: ${r.cancelledSessions} ${r.cancelledSessions === 1 ? "sesión cancelada" : "sesiones canceladas"}`)
    } catch { toast("No se pudo cancelar el plan", { tone: "error" }) }
  }
  return (
    <>
      <MenuButton label="Acciones del plan" items={[{ label: "Cancelar plan", icon: <Trash2Icon />, danger: true, onSelect: () => { void ask() } }]} />
      {node}
    </>
  )
}
