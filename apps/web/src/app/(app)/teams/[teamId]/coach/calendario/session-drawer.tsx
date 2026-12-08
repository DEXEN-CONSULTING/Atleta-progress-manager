"use client"

// Detalle de una sesión en un cajón lateral (sin salir del calendario): resumen del contenido, resultados si ya se hizo
// y las mismas acciones que la tarjeta del día. `sessions.get` trae el snapshot de la sesión.

import { Button, Skeleton, StatusMark } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { formatEstimateInline } from "@/lib/endurance-format"
import { trpc } from "@/lib/trpc/client"
import { CopyIcon, ExternalLinkIcon, PencilIcon, MoveRightIcon, Trash2Icon } from "lucide-react"
import Link from "next/link"
import { DISCIPLINE_NAME, STATUS_TEXT, canEdit, canMove, dayTitle, timeText, type CalSession } from "./logic"
import { Drawer } from "./modal"
import { markOf } from "./session-bits"

export function SessionDrawer({ teamId, session, athleteName, onClose, onEdit, onMove, onDuplicate, onDelete }: {
  teamId: string
  session: CalSession
  athleteName: string
  onClose: () => void
  onEdit: () => void
  onMove: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const q = trpc.sessions.get.useQuery({ id: session.id, athleteId: session.athleteId }, { staleTime: 15_000 })
  const d = q.data
  const mine = d?.athletes.find((a) => a.athleteId === session.athleteId)
  const others = (d?.athletes ?? []).filter((a) => a.athleteId !== session.athleteId)
  const est = formatEstimateInline(d?.estimate)
  const name = session.routineName ?? DISCIPLINE_NAME[session.discipline]
  const movable = canMove(session)

  return (
    <Drawer
      title={name}
      subtitle={`${athleteName} · ${dayTitle(session.date)}${session.scheduledTime ? ` ${timeText(session.scheduledTime)}` : ""}`}
      onClose={onClose}
      footer={
        <div className="cal-foot-actions">
          <Button variant="secondary" disabled={!canEdit(session)} title={canEdit(session) ? "Edita solo esta copia; la plantilla no cambia" : "Solo se editan entrenamientos de fuerza planeados"} onClick={onEdit}><PencilIcon aria-hidden />Editar</Button>
          <Button variant="secondary" disabled={!movable} title={movable ? undefined : "Solo se mueven las sesiones pendientes"} onClick={onMove}><MoveRightIcon aria-hidden />Mover</Button>
          <Button variant="secondary" disabled={!session.routineId} onClick={onDuplicate}><CopyIcon aria-hidden />Duplicar</Button>
          <Button variant="secondary" className="cal-danger" disabled={session.status === "completed"} title={session.status === "completed" ? "Una sesión hecha no se elimina" : undefined} onClick={onDelete}><Trash2Icon aria-hidden />Eliminar</Button>
        </div>
      }
    >
      <div className="cal-detail-meta">
        <span className="cal-tag" style={{ "--d": DISCIPLINE_VAR[session.discipline] } as React.CSSProperties}><i aria-hidden />{DISCIPLINE_NAME[session.discipline]}</span>
        <span className="cal-tag-status"><StatusMark status={markOf(session.status)} size={16} />{STATUS_TEXT[session.status]}</span>
        {session.category === "evaluation" && <span className="cal-tag-plain">Evaluación</span>}
        {est && <span className="cal-muted">{est}</span>}
      </div>

      {session.athleteCount > 1 && (
        <p className="cal-note">Sesión compartida con {session.athleteCount - 1} {session.athleteCount === 2 ? "atleta más" : "atletas más"}{others.length > 0 ? `: ${others.map((a) => a.athleteName ?? a.athleteEmail).join(", ")}` : ""}. Mover o eliminar la afecta a todos.</p>
      )}

      {session.status === "completed" && (
        <section className="cal-section" aria-label="Resultado">
          <h3 className="cal-h3">Resultado</h3>
          {q.isLoading ? <Skeleton height={44} /> : (
            <dl className="cal-results">
              <div><dt>RPE</dt><dd>{mine?.rpe ?? session.rpe ?? "—"}</dd></div>
              <div><dt>Terminada</dt><dd>{mine?.completedAt ? new Date(mine.completedAt).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"}</dd></div>
              {mine?.comment && <div className="cal-results-wide"><dt>Comentario</dt><dd>{mine.comment}</dd></div>}
            </dl>
          )}
        </section>
      )}

      <section className="cal-section" aria-label="Contenido">
        <h3 className="cal-h3">Contenido</h3>
        {q.isLoading ? (
          <div className="cal-stack" aria-busy="true" aria-label="Cargando la sesión">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={22} />)}</div>
        ) : q.isError ? (
          <p className="cal-muted" role="alert">No se pudo cargar la sesión. <button type="button" className="cal-link" onClick={() => void q.refetch()}>Reintentar</button></p>
        ) : d?.lines && d.lines.length > 0 ? (
          <ol className="cal-lines">{d.lines.map((l: string, i: number) => <li key={i}>{l}</li>)}</ol>
        ) : d && d.exercises.length > 0 ? (
          <ul className="cal-lines">
            {d.exercises.map((ex) => {
              const n = ex.targets.length
              const reps = ex.targets[0]?.targetReps
              return <li key={ex.id}><span className="cal-clip">{ex.exerciseName}</span><span className="cal-muted">{n > 0 ? `${n} × ${reps ?? "libre"}` : ""}</span></li>
            })}
          </ul>
        ) : (
          <p className="cal-muted">Esta sesión no tiene ejercicios.</p>
        )}
      </section>

      <div className="cal-links">
        {session.routineId && <Link className="cal-linkbtn" href={`/teams/${teamId}/plantillas/${session.routineId}`}>Abrir rutina<ExternalLinkIcon aria-hidden /></Link>}
        <Link className="cal-linkbtn" href={`/teams/${teamId}/sesiones/${session.id}`}>Abrir sesión<ExternalLinkIcon aria-hidden /></Link>
      </div>
    </Drawer>
  )
}
