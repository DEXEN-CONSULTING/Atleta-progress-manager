"use client"

// Detalle de una sesión asignada (coach) en el diseño del coach: cabecera con estado y acciones, atletas con su
// avance (RPE y comentario al terminar) y el plan de ejercicios; en curso o terminada, el registro por atleta.
// "Volver" regresa a donde estaba la persona (Inicio, Calendario, Historial…), no a una lista fija.

import { Button, Skeleton, StatusMark } from "@/components/coach-ui"
import { FichaSesion } from "@/components/coach-ui/ficha-sesion/ficha-sesion"
import { EnduranceReadOnly } from "@/components/endurance-readonly"
import { Dialog } from "@/components/workout-ui/dialog"
import { BackLink } from "@/components/workout-ui/smart-back"
import { SessionStatus, WorkoutPage } from "@/components/workout-ui/workout-page"
import { GOAL_LABEL, initials, localToday, relativeDay, secondsText, sentence, setsLine, setText } from "@/components/workout-ui/workout-logic"
import { YouTubePlayer, YouTubeThumb } from "@/components/youtube-player"
import { ZoneBar, ZoneLegend } from "@/components/zone-profile"
import { useSession } from "@/lib/auth"
import { useCoachPortal } from "@/lib/coach-portal"
import { isEndurance } from "@/lib/discipline"
import { disciplineLabel } from "@/lib/endurance-format"
import { useFeature } from "@/lib/features"
import { kindLabel } from "@/lib/routine-kinds"
import { trpc } from "@/lib/trpc/client"
import type { EnduranceContent, RoutineContent, RoutineExerciseContent } from "@atleta/db/schema"
import { BanIcon, CheckIcon, PencilIcon, PlayIcon, PlusIcon, RepeatIcon, RotateCcwIcon, XIcon } from "lucide-react"
import { useParams } from "next/navigation"
import { Suspense, useEffect, useState } from "react"
import "./session.css"

type Athlete = {
  athleteId: string
  athleteName: string | null
  status: string
  rpe?: number | null
  comment?: string | null
}

const ATHLETE_STATUS: Record<string, { label: string; mark: "done" | "pending" | "skipped" | "missed" }> = {
  scheduled: { label: "Pendiente", mark: "pending" },
  active: { label: "En curso", mark: "pending" },
  completed: { label: "Completada", mark: "done" },
  cancelled: { label: "Saltada", mark: "skipped" },
}

const START_ERROR: Record<string, string> = {
  FUTURE_SESSION: "Todavía no es el día de esta sesión.",
  FUTURE: "Todavía no es el día de esta sesión.",
  PREVIOUS_STEP_PENDING: "Antes hay que terminar o saltar la sesión anterior del día.",
  ANOTHER_ACTIVE: "Hay otra sesión en curso.",
}

export function SessionView({ sessionId }: { sessionId: string }) {
  return (
    <Suspense fallback={null}>
      <SessionViewInner sessionId={sessionId} />
    </Suspense>
  )
}

function SessionViewInner({ sessionId }: { sessionId: string }) {
  const { teamId } = useParams<{ teamId: string }>()
  const portal = useCoachPortal(teamId)
  const fallback = portal.active ? `/teams/${teamId}/coach` : `/teams/${teamId}/rutinas`
  const hasEvaluation = useFeature("evaluation")
  const fichaOn = useFeature("coach_dashboard")
  const { data: auth } = useSession()
  const today = localToday()

  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<"complete" | "cancel" | null>(null)

  const q = trpc.sessions.get.useQuery({ id: sessionId, localDate: today }, { refetchInterval: 4000, retry: false })
  const session = q.data
  const refetch = () => { void q.refetch() }
  const completeSession = trpc.sessions.complete.useMutation({ onSuccess: () => { setConfirming(null); refetch() } })
  const cancelSession = trpc.sessions.cancel.useMutation({ onSuccess: () => { setConfirming(null); refetch() } })
  const activateSession = trpc.sessions.activate.useMutation({ onSuccess: refetch })
  const cancelAthlete = trpc.sessions.cancelAthlete.useMutation({ onSuccess: refetch })
  const reactivateAthlete = trpc.sessions.reactivateAthlete.useMutation({ onSuccess: refetch })

  if (q.isError) {
    return (
      <WorkoutPage narrow>
        <BackLink fallback={fallback} />
        <div className="wu-empty">
          <strong>No encontramos esta sesión</strong>
          <span>Puede que se haya eliminado o que no tengas acceso a ella.</span>
          <Button variant="secondary" href={fallback}>Ir al inicio</Button>
        </div>
      </WorkoutPage>
    )
  }

  if (!session) {
    return (
      <WorkoutPage>
        <BackLink fallback={fallback} />
        <div className="wu-stack" aria-busy="true" aria-label="Cargando sesión">
          <Skeleton width={180} height={14} />
          <Skeleton width="60%" height={34} />
          <Skeleton height={220} radius={20} />
        </div>
      </WorkoutPage>
    )
  }

  const athletes = session.athletes as Athlete[]
  const name = sentence(session.routineName) || "Entrenamiento"
  const dayIso = session.scheduledDate ?? new Date(session.startedAt).toISOString().slice(0, 10)
  const meta = [
    relativeDay(dayIso, today),
    session.scheduledTime ? `a las ${session.scheduledTime}` : null,
    isEndurance(session) ? disciplineLabel(session.discipline) : kindLabel(session.kind, session.routineCategory),
    athletes.length === 1 ? athletes[0]!.athleteName : athletes.length > 1 ? `${athletes.length} atletas` : null,
  ].filter(Boolean) as string[]

  const isScheduled = session.status === "scheduled"
  const isActive = session.status === "active"
  const isEvaluation = session.routineCategory === "evaluation"
  const canRecord = isActive && hasEvaluation && isEvaluation
  // Entrenamiento: cada atleta inicia la suya (el coach solo si está asignado); evaluación: la inicia el coach
  const canStart = isScheduled && (isEvaluation || athletes.some((a) => a.athleteId === auth?.user.id && a.status === "scheduled"))
  const startError = activateSession.error
    ? START_ERROR[(activateSession.error.data as { reason?: string } | undefined)?.reason ?? ""] ?? activateSession.error.message
    : null
  const routineHref = session.routineId ? `/teams/${teamId}/plantillas/${session.routineId}` : null

  const header = (
    <header className="wu-head ss-head">
      <div className="wu-head-text">
        <p className="wu-meta">
          {meta.map((m, i) => <span key={i} className="ss-meta-item">{i > 0 && <span className="wu-dot" aria-hidden />}{m}</span>)}
        </p>
        <h1 className="cu-title">{name}</h1>
        <div className="wu-row"><SessionStatus status={session.status} /></div>
      </div>
      <div className="wu-head-actions">
        {routineHref && !isEndurance(session) && <Button variant="ghost" href={routineHref}>Ver entrenamiento</Button>}
        {canStart && (
          <Button className="wu-desk-only" disabled={activateSession.isPending} onClick={() => activateSession.mutate({ id: sessionId, localDate: today })}>
            <PlayIcon aria-hidden />{activateSession.isPending ? "Iniciando…" : "Iniciar ahora"}
          </Button>
        )}
        {(isScheduled || isActive) && !isEndurance(session) && (
          <Button variant="secondary" className="wu-desk-only" onClick={() => setConfirming("cancel")}><XIcon aria-hidden />Cancelar</Button>
        )}
        {isActive && (
          <Button className="wu-desk-only" onClick={() => setConfirming("complete")}><CheckIcon aria-hidden />Completar</Button>
        )}
      </div>
    </header>
  )

  // Resistencia: solo lectura (el atleta la cierra desde la app con RPE y comentario)
  if (isEndurance(session)) {
    return (
      <WorkoutPage>
        <BackLink fallback={fallback} />
        {header}
        <div className="ss-grid">
          <div className="ss-main">
            {fichaOn ? (
              <FichaSesion discipline={session.discipline} endurance={session.endurance as EnduranceContent | null} estimate={session.estimate} />
            ) : (
              <div className="wu-card">
                <EnduranceReadOnly name={name} discipline={session.discipline} lines={session.lines} estimate={session.estimate} environment={session.endurance?.environment} />
              </div>
            )}
          </div>
          <AthletesCard athletes={athletes} />
        </div>
      </WorkoutPage>
    )
  }

  const activeAthleteId = selectedAthleteId
    ?? athletes.find((a) => a.status === "active")?.athleteId
    ?? athletes.find((a) => a.status !== "cancelled")?.athleteId
    ?? athletes[0]?.athleteId
    ?? null
  const activeAthlete = athletes.find((a) => a.athleteId === activeAthleteId) ?? null
  const showLog = !isScheduled && athletes.length > 0

  return (
    <WorkoutPage>
      <BackLink fallback={fallback} />
      {header}
      {startError && <p className="wu-err" role="alert">{startError}</p>}
      {(session.zoneProfile?.totalSets ?? 0) > 0 && (
        <div className="ss-zones">
          <ZoneBar profile={session.zoneProfile} className="h-1.5" />
          <ZoneLegend profile={session.zoneProfile} className="mt-1.5" />
        </div>
      )}

      <div className="ss-grid">
        <div className="ss-main">
          {showLog ? (
            <section className="wu-card ss-log" aria-label="Registro por atleta">
              <div className="ss-log-head">
                <h2 className="wu-h">Registro</h2>
                {athletes.length > 1 && (
                  <div className="wu-seg" role="radiogroup" aria-label="Atleta">
                    {athletes.map((a) => (
                      <button key={a.athleteId} type="button" role="radio" aria-checked={a.athleteId === activeAthleteId} onClick={() => setSelectedAthleteId(a.athleteId)} data-cancelled={a.status === "cancelled" || undefined}>
                        {a.athleteName ?? "Atleta"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {activeAthlete?.status === "cancelled" ? (
                <p className="wu-muted ss-pad">{activeAthlete.athleteName ?? "Este atleta"} no hizo esta sesión.</p>
              ) : activeAthleteId ? (
                <AthleteExercises sessionId={sessionId} athleteId={activeAthleteId} exercises={session.exercises as Exercise[]} isActive={isActive} canRecord={canRecord} />
              ) : null}
            </section>
          ) : (
            <PlannedCard content={session.content as RoutineContent | null} exercises={session.exercises as Exercise[]} />
          )}
          {showLog && <PlannedCard content={session.content as RoutineContent | null} exercises={session.exercises as Exercise[]} collapsed />}
        </div>
        <AthletesCard
          athletes={athletes}
          evaluationControls={isActive && isEvaluation ? {
            onCancel: (id) => cancelAthlete.mutate({ sessionId, athleteId: id }),
            onReactivate: (id) => reactivateAthlete.mutate({ sessionId, athleteId: id }),
            busy: cancelAthlete.isPending || reactivateAthlete.isPending,
          } : undefined}
        />
      </div>

      {(canStart || isActive || isScheduled) && (
        <div className="wu-mobilebar">
          {(isScheduled || isActive) && <Button variant="secondary" onClick={() => setConfirming("cancel")}>Cancelar</Button>}
          {canStart && (
            <Button disabled={activateSession.isPending} onClick={() => activateSession.mutate({ id: sessionId, localDate: today })}>
              <PlayIcon aria-hidden />{activateSession.isPending ? "Iniciando…" : "Iniciar ahora"}
            </Button>
          )}
          {isActive && <Button onClick={() => setConfirming("complete")}><CheckIcon aria-hidden />Completar</Button>}
        </div>
      )}

      <Dialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        tone={confirming === "cancel" ? "danger" : "default"}
        title={confirming === "complete" ? "¿Completar la sesión?" : "¿Cancelar la sesión?"}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirming(null)}>Volver</Button>
            <Button
              className={confirming === "cancel" ? "cu-btn-danger" : undefined}
              disabled={completeSession.isPending || cancelSession.isPending}
              onClick={() => (confirming === "complete" ? completeSession.mutate({ id: sessionId }) : cancelSession.mutate({ id: sessionId }))}
            >
              {completeSession.isPending || cancelSession.isPending ? "Guardando…" : confirming === "complete" ? "Completar" : "Cancelar sesión"}
            </Button>
          </>
        }
      >
        <p>
          {confirming === "complete"
            ? isEvaluation ? "Se cierra la evaluación con lo registrado hasta ahora." : "Se guarda el progreso de todos los atletas hasta este punto. No se calculan récords."
            : athletes.length > 1 ? `Se cancela para los ${athletes.length} atletas asignados.` : "Una vez cancelada, la sesión no se puede retomar."}
        </p>
        {(completeSession.isError || cancelSession.isError) && <p className="wu-err" role="alert">No se pudo guardar. Inténtalo de nuevo.</p>}
      </Dialog>
    </WorkoutPage>
  )
}

// ─── Atletas ─────────────────────────────────────────────────────────────────

function AthletesCard({ athletes, evaluationControls }: {
  athletes: Athlete[]
  evaluationControls?: { onCancel: (id: string) => void; onReactivate: (id: string) => void; busy: boolean }
}) {
  const done = athletes.filter((a) => a.status === "completed").length
  return (
    <aside className="wu-card ss-athletes" aria-label="Atletas">
      <div className="ss-athletes-head">
        <h2 className="wu-h">Atletas</h2>
        {athletes.length > 0 && <span className="wu-small">{done}/{athletes.length} completaron</span>}
      </div>
      {athletes.length === 0 ? (
        <p className="wu-muted">Sin atletas asignados.</p>
      ) : (
        <ul className="ss-alist">
          {athletes.map((a) => {
            const st = ATHLETE_STATUS[a.status] ?? ATHLETE_STATUS.scheduled!
            const nm = a.athleteName ?? "Atleta"
            return (
              <li key={a.athleteId} data-cancelled={a.status === "cancelled" || undefined}>
                <div className="ss-arow">
                  <span className="ss-avatar" aria-hidden>{initials(nm)}</span>
                  <span className="wu-grow ss-aname">{nm}</span>
                  <span className="ss-astatus"><StatusMark status={st.mark} size={16} label={st.label} />{st.label}</span>
                  {evaluationControls && a.status === "active" && (
                    <button type="button" className="wu-iconbtn" data-danger aria-label={`Quitar a ${nm} de la evaluación`} disabled={evaluationControls.busy} onClick={() => evaluationControls.onCancel(a.athleteId)}><XIcon /></button>
                  )}
                  {evaluationControls && a.status === "cancelled" && (
                    <button type="button" className="wu-iconbtn" aria-label={`Volver a incluir a ${nm}`} disabled={evaluationControls.busy} onClick={() => evaluationControls.onReactivate(a.athleteId)}><RotateCcwIcon /></button>
                  )}
                </div>
                {(a.rpe != null || a.comment) && (
                  <div className="ss-avoice">
                    {a.rpe != null && <span className="ss-rpe">RPE <b className="cu-num">{a.rpe}</b></span>}
                    {a.comment && <q>{a.comment}</q>}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </aside>
  )
}

// ─── Plan de ejercicios (desde la copia del entrenamiento) ───────────────────

type SessionSetTarget = { id: string; setNumber: number; setType?: string; targetReps: number | null; targetDurationSeconds?: number | null; targetPercent: string | null }
type Exercise = {
  id: string
  exerciseId: string
  exerciseName: string
  youtubeVideoId: string | null
  videoOrientation: "horizontal" | "vertical"
  order: number
  blockName: string | null
  rounds: number
  roundNumber: number | null
  perSide?: boolean
  targets: SessionSetTarget[]
}

function PlannedCard({ content, exercises, collapsed = false }: { content: RoutineContent | null; exercises: Exercise[]; collapsed?: boolean }) {
  const [open, setOpen] = useState(!collapsed)
  const byId = new Map(exercises.map((e) => [e.exerciseId, e]))
  const items = [...(content?.items ?? [])].sort((a, b) => a.order - b.order)
  const count = items.reduce((n, i) => n + (i.type === "exercise" ? 1 : i.exercises.length), 0) || exercises.length

  return (
    <section className="wu-card ss-plan" aria-labelledby="ss-plan-h">
      <div className="ss-plan-head">
        <h2 id="ss-plan-h" className="wu-h">Ejercicios planificados</h2>
        <span className="wu-small">{count} {count === 1 ? "ejercicio" : "ejercicios"}</span>
        {collapsed && (
          <button type="button" className="wu-linkbtn ss-plan-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "Ocultar" : "Ver"}</button>
        )}
      </div>
      {open && (items.length > 0 ? (
        <ol className="ss-plist">
          {items.map((it, i) => it.type === "exercise" ? (
            <PlannedExercise key={it.id} n={String(i + 1)} ex={it} info={byId.get(it.exerciseId)} />
          ) : (
            <li key={it.id} className="ss-block">
              <div className="ss-block-head">
                <span className="ss-n">{i + 1}</span>
                <RepeatIcon aria-hidden />
                <b>{it.name || "Circuito"}</b>
                <span className="wu-small">{it.rounds} vueltas{it.restBetweenRoundsSeconds ? ` · ${secondsText(it.restBetweenRoundsSeconds)} entre vueltas` : ""}</span>
              </div>
              <ol className="ss-plist ss-plist-nested">
                {[...it.exercises].sort((a, b) => a.order - b.order).map((ex, j) => (
                  <PlannedExercise key={ex.id} n={`${i + 1}.${j + 1}`} ex={ex} info={byId.get(ex.exerciseId)} />
                ))}
              </ol>
            </li>
          ))}
        </ol>
      ) : exercises.length > 0 ? (
        <ol className="ss-plist">
          {exercises.map((ex, i) => (
            <li key={ex.id} className="ss-pex">
              <span className="ss-n">{i + 1}</span>
              <div className="wu-grow"><b>{sentence(ex.exerciseName)}</b><span className="wu-small">{ex.targets.length} series</span></div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="wu-muted">Esta sesión no tiene ejercicios.</p>
      ))}
    </section>
  )
}

function PlannedExercise({ n, ex, info }: { n: string; ex: RoutineExerciseContent; info?: Exercise }) {
  const [video, setVideo] = useState(false)
  const name = sentence(info?.exerciseName) || "Ejercicio"
  const varied = new Set(ex.sets.map((s) => setText(s, ex.perSide))).size > 1
  const extras = [
    ex.restSeconds ? `Descanso ${secondsText(ex.restSeconds)}` : null,
    ex.tempo ? `Tempo ${ex.tempo}` : null,
    ex.goal ? GOAL_LABEL[ex.goal] : null,
  ].filter(Boolean)
  return (
    <li className="ss-pex">
      <span className="ss-n">{n}</span>
      {info?.youtubeVideoId && (
        <button type="button" className="ss-thumb" onClick={() => setVideo((v) => !v)} aria-label={video ? "Ocultar video" : `Ver video de ${name}`} aria-expanded={video}>
          <YouTubeThumb videoId={info.youtubeVideoId} alt="" showPlay className="w-full h-full" />
        </button>
      )}
      <div className="wu-grow ss-pex-body">
        <b>{name}</b>
        <span className="ss-sets">{setsLine(ex.sets, ex.perSide)}</span>
        {varied && (
          <ol className="ss-setlist">
            {ex.sets.map((s) => <li key={s.setNumber}><span>Serie {s.setNumber}</span>{setText(s, ex.perSide)}</li>)}
          </ol>
        )}
        {extras.length > 0 && <span className="wu-small">{extras.join(" · ")}</span>}
        {ex.notes && <span className="ss-note">{ex.notes}</span>}
        {video && info?.youtubeVideoId && (
          <div className="ss-video"><YouTubePlayer videoId={info.youtubeVideoId} title={name} orientation={info.videoOrientation} autoStart /></div>
        )}
      </div>
    </li>
  )
}

// ─── Registro por atleta ─────────────────────────────────────────────────────

type SetRecord = { id: string; setNumber: number; sessionSetTargetId: string | null; reps: number; weightLbs: string; status: "valid" | "invalid" }

function AthleteExercises({ sessionId, athleteId, exercises, isActive, canRecord }: {
  sessionId: string; athleteId: string; exercises: Exercise[]; isActive: boolean; canRecord: boolean
}) {
  const setsQ = trpc.sessions.athleteSets.useQuery({ sessionId, athleteId }, { refetchInterval: isActive ? 4000 : false })
  const rmsQ = trpc.sessions.athleteRms.useQuery({ sessionId, athleteId })
  const cancelledQ = trpc.sessions.athleteCancelledExercises.useQuery({ sessionId, athleteId }, { refetchInterval: isActive ? 4000 : false })
  const refetchSets = () => { void setsQ.refetch() }
  const refetchAll = () => { void setsQ.refetch(); void cancelledQ.refetch() }

  if (setsQ.isLoading) return <div className="ss-pad wu-stack">{[0, 1, 2].map((i) => <Skeleton key={i} height={64} radius={14} />)}</div>
  if (exercises.length === 0) return <p className="wu-muted ss-pad">Esta sesión no tiene ejercicios.</p>

  return (
    <ol className="ss-xlist">
      {exercises.map((ex, i) => (
        <ExerciseLog
          key={ex.id}
          n={i + 1}
          sessionId={sessionId}
          athleteId={athleteId}
          exercise={ex}
          sets={(setsQ.data ?? []).filter((s) => s.sessionExerciseId === ex.id) as SetRecord[]}
          isActive={isActive}
          canRecord={canRecord}
          isCancelled={(cancelledQ.data ?? []).includes(ex.id)}
          rmLbs={rmsQ.data?.[ex.exerciseId] ?? null}
          onUpdate={refetchSets}
          onToggleCancel={refetchAll}
        />
      ))}
    </ol>
  )
}

function ExerciseLog({ n, sessionId, athleteId, exercise, sets, isActive, canRecord, isCancelled, rmLbs, onUpdate, onToggleCancel }: {
  n: number; sessionId: string; athleteId: string; exercise: Exercise; sets: SetRecord[]; isActive: boolean; canRecord: boolean
  isCancelled: boolean; rmLbs: string | null; onUpdate: () => void; onToggleCancel: () => void
}) {
  const [addingExtra, setAddingExtra] = useState(false)
  const [video, setVideo] = useState(false)
  const cancelExercise = trpc.sessions.cancelAthleteExercise.useMutation({ onSuccess: onToggleCancel })
  const reactivateExercise = trpc.sessions.reactivateAthleteExercise.useMutation({ onSuccess: onToggleCancel })
  const name = sentence(exercise.exerciseName)

  const nextSetNumber = (sets.at(-1)?.setNumber ?? 0) + 1
  const extras = sets.filter((s) => s.sessionSetTargetId === null)
  const nextTargetId = exercise.targets.find((t) => !sets.some((s) => s.sessionSetTargetId === t.id))?.id ?? null
  const doneCount = sets.filter((s) => s.sessionSetTargetId !== null).length
  const editable = isActive && canRecord

  if (isCancelled) {
    return (
      <li className="ss-x" data-cancelled>
        <div className="ss-x-head">
          <span className="ss-n">{n}</span>
          <div className="wu-grow"><b className="ss-strike">{name}</b><span className="wu-small">Cancelado para este atleta</span></div>
          {editable && (
            <Button variant="ghost" disabled={reactivateExercise.isPending} onClick={() => reactivateExercise.mutate({ sessionId, athleteId, sessionExerciseId: exercise.id })}>
              <RotateCcwIcon aria-hidden />Reactivar
            </Button>
          )}
        </div>
      </li>
    )
  }

  return (
    <li className="ss-x">
      <div className="ss-x-head">
        <span className="ss-n">{n}</span>
        {exercise.youtubeVideoId && (
          <button type="button" className="ss-thumb" onClick={() => setVideo((v) => !v)} aria-label={video ? "Ocultar video" : `Ver video de ${name}`} aria-expanded={video}>
            <YouTubeThumb videoId={exercise.youtubeVideoId} alt="" showPlay className="w-full h-full" />
          </button>
        )}
        <div className="wu-grow">
          {exercise.blockName && (
            <span className="ss-blocktag"><RepeatIcon aria-hidden />{exercise.blockName}{exercise.roundNumber ? ` · vuelta ${exercise.roundNumber} de ${exercise.rounds}` : ""}</span>
          )}
          <b>{name}</b>
          <span className="wu-small">{doneCount}/{exercise.targets.length} series</span>
        </div>
        {editable && (
          <button type="button" className="wu-iconbtn" data-danger aria-label={`Cancelar ${name} para este atleta`} disabled={cancelExercise.isPending} onClick={() => cancelExercise.mutate({ sessionId, athleteId, sessionExerciseId: exercise.id })}>
            <XIcon />
          </button>
        )}
      </div>
      {video && exercise.youtubeVideoId && (
        <div className="ss-video"><YouTubePlayer videoId={exercise.youtubeVideoId} title={name} orientation={exercise.videoOrientation} autoStart /></div>
      )}
      <ul className="ss-sets-log">
        {exercise.targets.map((t) => {
          const recorded = sets.find((s) => s.sessionSetTargetId === t.id) ?? null
          return (
            <TargetSetRow
              key={t.id} sessionId={sessionId} athleteId={athleteId} sessionExerciseId={exercise.id} target={t} recorded={recorded}
              editable={editable} isNext={editable && !recorded && t.id === nextTargetId} rmLbs={rmLbs} perSide={!!exercise.perSide} onUpdate={onUpdate}
            />
          )
        })}
        {extras.map((s) => <RecordedRow key={s.id} set={s} label={`Serie ${s.setNumber}`} extra editable={editable} onUpdate={onUpdate} />)}
        {editable && (
          <li className="ss-set">
            {addingExtra ? (
              <RecordSetForm
                sessionId={sessionId} athleteId={athleteId} sessionExerciseId={exercise.id} sessionSetTargetId={null} setNumber={nextSetNumber}
                defaultReps="" defaultWeight="" label="Guardar" onSave={() => { onUpdate(); setAddingExtra(false) }} onCancel={() => setAddingExtra(false)}
              />
            ) : (
              <button type="button" className="wu-linkbtn" onClick={() => setAddingExtra(true)}><PlusIcon aria-hidden />Agregar serie</button>
            )}
          </li>
        )}
      </ul>
    </li>
  )
}

function targetText(t: SessionSetTarget, perSide: boolean): string {
  const side = perSide ? " por lado" : ""
  const effort = t.setType === "time"
    ? (t.targetDurationSeconds ? `${secondsText(t.targetDurationSeconds)}${side}` : "tiempo libre")
    : t.targetReps != null ? `${t.targetReps} reps${side}` : `reps libres${side}`
  return t.targetPercent != null ? `${effort} · ${Number(t.targetPercent)} % RM` : effort
}

function TargetSetRow({ sessionId, athleteId, sessionExerciseId, target, recorded, editable, isNext, rmLbs, perSide, onUpdate }: {
  sessionId: string; athleteId: string; sessionExerciseId: string; target: SessionSetTarget; recorded: SetRecord | null
  editable: boolean; isNext: boolean; rmLbs: string | null; perSide: boolean; onUpdate: () => void
}) {
  const defaultWeight = target.targetPercent != null && rmLbs != null
    ? (Math.ceil((Number(rmLbs) * Number(target.targetPercent)) / 100 * 2) / 2).toFixed(1)
    : ""
  if (recorded) return <RecordedRow set={recorded} label={`Serie ${target.setNumber}`} editable={editable} onUpdate={onUpdate} />
  if (isNext) {
    return (
      <li className="ss-set" data-next>
        <div className="ss-set-line"><span className="ss-set-n">Serie {target.setNumber}</span><span className="wu-small">{targetText(target, perSide)}</span></div>
        <RecordSetForm
          sessionId={sessionId} athleteId={athleteId} sessionExerciseId={sessionExerciseId} sessionSetTargetId={target.id} setNumber={target.setNumber}
          defaultReps={target.targetReps?.toString() ?? ""} defaultWeight={defaultWeight} label="Registrar" onSave={onUpdate}
        />
      </li>
    )
  }
  return (
    <li className="ss-set" data-pending>
      <div className="ss-set-line"><span className="ss-set-n">Serie {target.setNumber}</span><span className="wu-small">{targetText(target, perSide)}</span></div>
    </li>
  )
}

function RecordedRow({ set, label, extra = false, editable, onUpdate }: { set: SetRecord; label: string; extra?: boolean; editable: boolean; onUpdate: () => void }) {
  const [editing, setEditing] = useState(false)
  const updateStatus = trpc.sessions.updateSetStatus.useMutation({ onSuccess: onUpdate })
  const invalid = set.status === "invalid"
  return (
    <li className="ss-set" data-invalid={invalid || undefined}>
      {editing ? (
        <>
          <div className="ss-set-line"><span className="ss-set-n">{label}</span></div>
          <EditSetForm setId={set.id} defaultReps={String(set.reps)} defaultWeight={set.weightLbs} onSave={() => { onUpdate(); setEditing(false) }} onCancel={() => setEditing(false)} />
        </>
      ) : (
        <div className="ss-set-line">
          <CheckIcon className="ss-check" aria-hidden />
          <span className="ss-set-n">{label}{extra ? " · extra" : ""}</span>
          <span className="wu-grow ss-set-val">{set.reps} reps · {set.weightLbs} lbs{invalid ? " · inválida" : ""}</span>
          {editable && (
            <>
              <button type="button" className="wu-iconbtn" aria-label={`Corregir ${label}`} onClick={() => setEditing(true)}><PencilIcon /></button>
              <button
                type="button" className="wu-iconbtn" data-danger={!invalid || undefined}
                aria-label={invalid ? `Validar ${label}` : `Invalidar ${label}`}
                disabled={updateStatus.isPending}
                onClick={() => updateStatus.mutate({ setId: set.id, status: invalid ? "valid" : "invalid" })}
              >
                {invalid ? <RotateCcwIcon /> : <BanIcon />}
              </button>
            </>
          )}
        </div>
      )}
    </li>
  )
}

function SetFields({ reps, weight, onReps, onWeight }: { reps: string; weight: string; onReps: (v: string) => void; onWeight: (v: string) => void }) {
  return (
    <>
      <label className="ss-numfield"><input className="wu-input" type="number" inputMode="numeric" min={0} value={reps} onChange={(e) => onReps(e.target.value)} placeholder="0" aria-label="Repeticiones" /><span>reps</span></label>
      <label className="ss-numfield"><input className="wu-input" type="number" inputMode="decimal" min={0} step={0.5} value={weight} onChange={(e) => onWeight(e.target.value)} placeholder="0" aria-label="Peso en libras" /><span>lbs</span></label>
    </>
  )
}

function EditSetForm({ setId, defaultReps, defaultWeight, onSave, onCancel }: { setId: string; defaultReps: string; defaultWeight: string; onSave: () => void; onCancel: () => void }) {
  const [reps, setReps] = useState(defaultReps)
  const [weight, setWeight] = useState(defaultWeight)
  const updateSet = trpc.sessions.updateSet.useMutation({ onSuccess: onSave })
  return (
    <form className="ss-setform" onSubmit={(e) => { e.preventDefault(); updateSet.mutate({ setId, reps: Number(reps), weightLbs: weight || "0" }) }}>
      <SetFields reps={reps} weight={weight} onReps={setReps} onWeight={setWeight} />
      <Button type="submit" disabled={updateSet.isPending || reps === ""}>{updateSet.isPending ? "…" : "Guardar"}</Button>
      <button type="button" className="wu-iconbtn" aria-label="Cancelar" onClick={onCancel}><XIcon /></button>
    </form>
  )
}

function RecordSetForm({ sessionId, athleteId, sessionExerciseId, sessionSetTargetId, setNumber, defaultReps, defaultWeight, label, onSave, onCancel }: {
  sessionId: string; athleteId: string; sessionExerciseId: string; sessionSetTargetId: string | null; setNumber: number
  defaultReps: string; defaultWeight: string; label: string; onSave: () => void; onCancel?: () => void
}) {
  const [reps, setReps] = useState(defaultReps)
  const [weight, setWeight] = useState(defaultWeight)
  useEffect(() => { if (defaultWeight && weight === "") setWeight(defaultWeight) }, [defaultWeight]) // eslint-disable-line react-hooks/exhaustive-deps
  const recordSet = trpc.sessions.recordSet.useMutation({ onSuccess: () => { onSave(); setReps(defaultReps); setWeight(defaultWeight) } })
  const base = { sessionId, athleteId, sessionExerciseId, sessionSetTargetId, setNumber }
  return (
    <form className="ss-setform" onSubmit={(e) => { e.preventDefault(); recordSet.mutate({ ...base, reps: Number(reps), weightLbs: weight || "0" }) }}>
      <SetFields reps={reps} weight={weight} onReps={setReps} onWeight={setWeight} />
      <Button type="submit" disabled={recordSet.isPending || reps === ""}>{recordSet.isPending ? "…" : label}</Button>
      <button
        type="button" className="wu-iconbtn" data-danger aria-label="Registrar como inválida" disabled={recordSet.isPending}
        onClick={() => recordSet.mutate({ ...base, reps: Number(reps) || 0, weightLbs: weight || "0", status: "invalid" })}
      >
        <BanIcon />
      </button>
      {onCancel && <button type="button" className="wu-iconbtn" aria-label="Cancelar" onClick={onCancel}><XIcon /></button>}
    </form>
  )
}

