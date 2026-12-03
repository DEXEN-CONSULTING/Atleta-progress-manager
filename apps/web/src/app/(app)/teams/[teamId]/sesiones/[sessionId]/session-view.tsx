"use client"

import { FichaSesion } from "@/components/coach-ui/ficha-sesion/ficha-sesion"
import { EnduranceReadOnly } from "@/components/endurance-readonly"
import { isEndurance } from "@/lib/discipline"
import { YouTubePlayer, YouTubeThumb } from "@/components/youtube-player"
import { ZoneBar, ZoneLegend } from "@/components/zone-profile"
import { useFeature } from "@/lib/features"
import type { EnduranceContent } from "@atleta/db/schema"
import { trpc } from "@/lib/trpc/client"
import { cn } from "@/lib/utils"
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  BanIcon,
  CalendarIcon,
  CheckIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  RepeatIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useState } from "react"

// ─── Status config ─────────────────────────────────────────────────────────────

const STATUS_CONFIG = {
  scheduled: { label: "Programada", dot: "bg-amber-400",   badge: "bg-amber-500/10 text-amber-400 border-amber-500/20" },
  active:    { label: "En curso",   dot: "bg-green-400 animate-pulse", badge: "bg-green-500/10 text-green-400 border-green-500/20" },
  completed: { label: "Completada", dot: "bg-emerald-400", badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
  cancelled: { label: "Cancelada",  dot: "bg-rose-400",    badge: "bg-rose-500/10 text-rose-400 border-rose-500/20" },
} as const

type Props = { sessionId: string }

export function SessionView({ sessionId }: Props) {
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<"complete" | "cancel" | null>(null)
  const router = useRouter()
  const { teamId } = useParams<{ teamId: string }>()
  const hasEvaluation = useFeature("evaluation")
  const fichaOn = useFeature("coach_dashboard")

  const { data: session, refetch: refetchSession, isError } = trpc.sessions.get.useQuery({ id: sessionId }, { refetchInterval: 4000, retry: false })
  // Una sesión de evaluación sin el flag no existe para este usuario
  useEffect(() => { if (isError) router.replace(`/teams/${teamId}/rutinas`) }, [isError, router, teamId])
  const completeSession  = trpc.sessions.complete.useMutation({ onSuccess: () => { setConfirming(null); if (session) router.push(`/teams/${session.teamId}/rutinas`) } })
  const cancelSession    = trpc.sessions.cancel.useMutation({ onSuccess: () => { refetchSession(); setConfirming(null) } })
  const activateSession  = trpc.sessions.activate.useMutation({ onSuccess: () => refetchSession() })
  const cancelAthlete    = trpc.sessions.cancelAthlete.useMutation({ onSuccess: () => refetchSession() })
  const reactivateAthlete = trpc.sessions.reactivateAthlete.useMutation({ onSuccess: () => refetchSession() })

  if (!session) return <div className="p-8 text-muted-foreground">Cargando...</div>

  // Resistencia: sin registro de series ni ejecución en la web; solo lectura (el atleta cierra desde la app)
  if (isEndurance(session)) {
    return (
      <div className="max-w-2xl mx-auto w-full px-4 py-6 space-y-4">
        <Link href={`/teams/${session.teamId}/rutinas`} className="text-sm text-muted-foreground hover:text-foreground">← Entrenamientos</Link>
        {fichaOn ? (
          <FichaSesion name={session.routineName ?? "Entrenamiento"} discipline={session.discipline} endurance={session.endurance as EnduranceContent | null} estimate={session.estimate} />
        ) : <EnduranceReadOnly
          name={session.routineName ?? "Entrenamiento"}
          discipline={session.discipline}
          lines={session.lines}
          estimate={session.estimate}
          environment={session.endurance?.environment}
        />}
      </div>
    )
  }

  const statusCfg    = STATUS_CONFIG[session.status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.active
  const isActive     = session.status === "active"
  const isScheduled  = session.status === "scheduled"
  const canRecord    = isActive && hasEvaluation && session.routineCategory === "evaluation"
  const backHref     = `/teams/${session.teamId}/rutinas`

  const activeAthleteId = selectedAthleteId ?? session.athletes.find((a) => a.status === "active")?.athleteId ?? null

  return (
    // h-full = alto de <main> (que ya descuenta la barra superior y sigue a h-dvh). Con
    // 100vh la vista medía el viewport "grande" (sin barra del navegador) y desbordaba
    // <main>: le daba un scroll extra que el foco/teclado movía junto con la cabecera.
    <div className="flex flex-col h-full">
      {/* ── Header ── */}
      <div className="border-b px-4 lg:px-6 py-3 flex items-center gap-3 shrink-0">
        <Link href={backHref} className="p-1.5 text-muted-foreground hover:text-foreground transition-colors rounded-lg shrink-0">
          <ArrowLeftIcon className="w-4 h-4" />
        </Link>

        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-sm truncate">
            {session.routineName ?? "Entrenamiento"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {isScheduled && session.scheduledDate
              ? new Date(session.scheduledDate + "T12:00:00").toLocaleDateString("es", { dateStyle: "medium" })
              : new Date(session.startedAt).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}
          </p>
          <ZoneBar profile={session.zoneProfile} className="mt-1.5 max-w-60" />
          <ZoneLegend profile={session.zoneProfile} className="mt-1" />
        </div>

        <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1.5", statusCfg.badge)}>
          <span className={cn("w-1.5 h-1.5 rounded-full", statusCfg.dot)} />
          {statusCfg.label}
        </span>

        {isActive && (
          <div className="hidden lg:flex gap-2 shrink-0">
            <button onClick={() => setConfirming("complete")}
              className="flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg bg-primary text-primary-foreground cursor-pointer">
              <CheckIcon className="w-4 h-4" /> Completar
            </button>
            <button onClick={() => setConfirming("cancel")}
              className="flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg border text-destructive hover:bg-destructive/10 cursor-pointer">
              <XIcon className="w-4 h-4" /> Cancelar
            </button>
          </div>
        )}

        {isScheduled && (
          <button
            onClick={() => activateSession.mutate({ id: sessionId })}
            disabled={activateSession.isPending}
            className="hidden lg:flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg bg-primary text-primary-foreground cursor-pointer disabled:opacity-50 shrink-0"
          >
            <PlayIcon className="w-4 h-4" />
            {activateSession.isPending ? "Iniciando..." : "Iniciar ahora"}
          </button>
        )}
      </div>

      {/* ── Confirmation modal ── */}
      {confirming && (
        <div className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setConfirming(null)}>
          <div className="bg-popover border border-border rounded-t-2xl lg:rounded-xl shadow-2xl p-6 w-full lg:max-w-sm"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3 mb-5">
              <AlertTriangleIcon className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{confirming === "complete" ? "¿Completar entrenamiento?" : "¿Cancelar entrenamiento?"}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {confirming === "complete" && session.routineCategory === "training"
                    ? "Se guardará el progreso de todos los atletas hasta este punto. No se calcularán PRs."
                    : "Una vez cerrada, el entrenamiento no podrá modificarse."}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setConfirming(null)}
                className="flex-1 py-3 rounded-xl border text-sm font-medium cursor-pointer">
                Volver
              </button>
              <button
                onClick={() => confirming === "complete" ? completeSession.mutate({ id: sessionId }) : cancelSession.mutate({ id: sessionId })}
                disabled={completeSession.isPending || cancelSession.isPending}
                className={cn("flex-1 py-3 rounded-xl text-sm font-medium disabled:opacity-50 cursor-pointer",
                  confirming === "complete" ? "bg-primary text-primary-foreground" : "bg-destructive text-destructive-foreground")}>
                {completeSession.isPending || cancelSession.isPending ? "..." : "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Body ── */}
      {isScheduled ? (
        /* Scheduled view */
        <div className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-6">
          <div className="flex flex-col items-center justify-center py-10 gap-4 text-center">
            <div className="w-14 h-14 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
              <CalendarIcon className="w-7 h-7 text-amber-400" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                Entrenamiento asignado para el{" "}
                <span className="font-medium text-foreground">
                  {session.scheduledDate
                    ? new Date(session.scheduledDate + "T12:00:00").toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" })
                    : "—"}
                </span>
              </p>
            </div>
            <button
              onClick={() => activateSession.mutate({ id: sessionId })}
              disabled={activateSession.isPending}
              className="flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-50"
            >
              <PlayIcon className="w-4 h-4" />
              {activateSession.isPending ? "Iniciando..." : "Iniciar ahora"}
            </button>
          </div>

          {session.exercises.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Ejercicios planificados</p>
              {session.exercises.map((ex) => (
                <div key={ex.id} className="border border-border rounded-xl overflow-hidden bg-card/60">
                  <div className="px-4 py-3 flex items-center justify-between">
                    <p className="font-medium text-sm">{ex.exerciseName}</p>
                    <span className="text-xs text-muted-foreground">{ex.targets.length} series</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Active / completed / cancelled view */
        <div className="flex flex-1 overflow-hidden flex-col lg:flex-row">
          {/* Athlete strip */}
          <aside className="lg:w-48 lg:border-r lg:flex-col lg:overflow-y-auto lg:shrink-0 flex flex-row overflow-x-auto border-b lg:border-b-0 shrink-0">
            {session.athletes.map((a) => (
              <div key={a.athleteId}
                className={cn("shrink-0 flex items-center border-r lg:border-r-0 lg:border-b last:border-0",
                  a.status === "cancelled" && "opacity-40")}>
                <button
                  onClick={() => setSelectedAthleteId(a.athleteId)}
                  className={cn("flex-1 px-4 py-2.5 lg:py-3 text-sm hover:bg-muted/50 transition-colors whitespace-nowrap text-left cursor-pointer",
                    a.athleteId === activeAthleteId && "bg-muted font-medium",
                    a.status === "cancelled" && "line-through")}>
                  {a.athleteName}
                </button>
                {isActive && a.status === "active" && session.routineCategory === "evaluation" && (
                  <button onClick={() => cancelAthlete.mutate({ sessionId, athleteId: a.athleteId })}
                    className="p-2 mr-1 text-muted-foreground hover:text-destructive rounded shrink-0 cursor-pointer">
                    <XIcon className="w-3.5 h-3.5" />
                  </button>
                )}
                {isActive && a.status === "cancelled" && session.routineCategory === "evaluation" && (
                  <button onClick={() => reactivateAthlete.mutate({ sessionId, athleteId: a.athleteId })}
                    className="p-2 mr-1 text-muted-foreground hover:text-primary rounded shrink-0 cursor-pointer">
                    <RotateCcwIcon className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </aside>

          {/* Main area */}
          {/* scroll-pb: al enfocar un input (y abrirse el teclado) el navegador lo
              desplaza a la vista sin contar la barra fija de abajo; así no queda tapado. */}
          <div className={cn("flex-1 overflow-y-auto p-4 lg:p-6", isActive && "pb-24 scroll-pb-24 lg:pb-6 lg:scroll-pb-0")}>
            {(() => {
              if (!activeAthleteId) return <p className="text-muted-foreground text-sm">Selecciona un atleta</p>
              const activeAthlete = session.athletes.find((a) => a.athleteId === activeAthleteId)
              if (activeAthlete?.status === "cancelled") {
                return (
                  <div className="flex flex-col items-center justify-center h-40 gap-2 text-center">
                    <p className="text-muted-foreground text-sm">Entrenamiento cancelado para este atleta</p>
                  </div>
                )
              }
              return (
                <AthleteExercises
                  sessionId={sessionId}
                  athleteId={activeAthleteId}
                  exercises={session.exercises}
                  isActive={isActive}
                  canRecord={canRecord}
                  onSessionUpdate={refetchSession}
                />
              )
            })()}
          </div>
        </div>
      )}

      {/* ── Mobile sticky bottom bar ── */}
      {isActive && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 flex gap-3 px-4 py-3 bg-background/95 backdrop-blur-sm border-t border-border">
          <button onClick={() => setConfirming("cancel")}
            className="flex items-center justify-center gap-1.5 flex-1 py-3 rounded-xl border text-sm font-medium text-destructive hover:bg-destructive/10 cursor-pointer">
            <XIcon className="w-4 h-4" /> Cancelar
          </button>
          <button onClick={() => setConfirming("complete")}
            className="flex items-center justify-center gap-1.5 flex-[2] py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold cursor-pointer">
            <CheckIcon className="w-4 h-4" /> Completar entrenamiento
          </button>
        </div>
      )}

      {isScheduled && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 px-4 py-3 bg-background/95 backdrop-blur-sm border-t border-border">
          <button
            onClick={() => activateSession.mutate({ id: sessionId })}
            disabled={activateSession.isPending}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            <PlayIcon className="w-4 h-4" />
            {activateSession.isPending ? "Iniciando..." : "Iniciar ahora"}
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Types ────────────────────────────────────────────────────────────────────

type SessionSetTarget = { id: string; setNumber: number; targetReps: number | null; targetPercent: string | null }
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
type SetRecord = { id: string; setNumber: number; sessionSetTargetId: string | null; reps: number; weightLbs: string; status: "valid" | "invalid" }

// ─── Athlete exercises ────────────────────────────────────────────────────────

function AthleteExercises({ sessionId, athleteId, exercises, isActive, canRecord, onSessionUpdate }:
  { sessionId: string; athleteId: string; exercises: Exercise[]; isActive: boolean; canRecord: boolean; onSessionUpdate: () => void }) {
  const { data: sets, refetch } = trpc.sessions.athleteSets.useQuery({ sessionId, athleteId }, { refetchInterval: isActive ? 4000 : false })
  const { data: athleteRms } = trpc.sessions.athleteRms.useQuery({ sessionId, athleteId })
  const { data: cancelledExerciseIds, refetch: refetchCancelled } = trpc.sessions.athleteCancelledExercises.useQuery({ sessionId, athleteId }, { refetchInterval: isActive ? 4000 : false })

  function refetchAll() { refetch(); refetchCancelled() }

  return (
    <div className="space-y-4">
      {exercises.map((ex) => {
        const exSets = (sets ?? []).filter((s) => s.sessionExerciseId === ex.id) as SetRecord[]
        const rmLbs = athleteRms?.[ex.exerciseId] ?? null
        const isCancelled = (cancelledExerciseIds ?? []).includes(ex.id)
        return (
          <ExerciseCard key={ex.id} sessionId={sessionId} athleteId={athleteId} exercise={ex}
            sets={exSets} isActive={isActive} canRecord={canRecord} isCancelled={isCancelled} rmLbs={rmLbs}
            onUpdate={refetch} onToggleCancel={refetchAll} />
        )
      })}
    </div>
  )
}

// ─── Exercise card ────────────────────────────────────────────────────────────

function ExerciseCard({ sessionId, athleteId, exercise, sets, isActive, canRecord, isCancelled, rmLbs, onUpdate, onToggleCancel }:
  { sessionId: string; athleteId: string; exercise: Exercise; sets: SetRecord[]; isActive: boolean; canRecord: boolean; isCancelled: boolean; rmLbs: string | null; onUpdate: () => void; onToggleCancel: () => void }) {
  const [addingExtra, setAddingExtra] = useState(false)
  const [showVideo, setShowVideo]     = useState(false)
  const cancelExercise    =trpc.sessions.cancelAthleteExercise.useMutation({ onSuccess: onToggleCancel })
  const reactivateExercise = trpc.sessions.reactivateAthleteExercise.useMutation({ onSuccess: onToggleCancel })

  const nextSetNumber = (sets.at(-1)?.setNumber ?? 0) + 1
  const extraCount    = sets.filter((s) => s.sessionSetTargetId === null).length
  const nextTargetId  = exercise.targets.find((t) => !sets.find((s) => s.sessionSetTargetId === t.id))?.id ?? null

  if (isCancelled) {
    return (
      <div className="border rounded-xl overflow-hidden opacity-50">
        <div className="px-4 py-3 bg-muted/20 flex items-center justify-between">
          <div>
            <p className="font-medium text-sm line-through">{exercise.exerciseName}</p>
            <p className="text-xs text-muted-foreground">Cancelado</p>
          </div>
          {isActive && canRecord && (
            <button onClick={() => reactivateExercise.mutate({ sessionId, athleteId, sessionExerciseId: exercise.id })}
              disabled={reactivateExercise.isPending}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary px-2 py-1.5 rounded cursor-pointer">
              <RotateCcwIcon className="w-3.5 h-3.5" /> Reactivar
            </button>
          )}
        </div>
      </div>
    )
  }

  const doneCount   = sets.filter((s) => s.sessionSetTargetId !== null).length
  const totalTargets = exercise.targets.length

  return (
    <div className="border border-border rounded-xl overflow-hidden">
      <div className="px-4 py-3 bg-muted/20 flex items-center gap-3">
        {exercise.youtubeVideoId && (
          <button
            type="button"
            onClick={() => setShowVideo((v) => !v)}
            className="shrink-0 rounded-md overflow-hidden cursor-pointer"
            aria-label={showVideo ? "Ocultar video" : `Ver video de ${exercise.exerciseName}`}
          >
            <YouTubeThumb videoId={exercise.youtubeVideoId} alt={exercise.exerciseName} showPlay className="w-20 aspect-video" />
          </button>
        )}
        <div className="flex-1 min-w-0">
          {exercise.blockName && (
            <p className="text-xs text-primary flex items-center gap-1">
              <RepeatIcon className="w-3 h-3" /> {exercise.blockName}
              {exercise.roundNumber && ` · ronda ${exercise.roundNumber} de ${exercise.rounds}`}
            </p>
          )}
          <p className="font-semibold text-sm truncate">{exercise.exerciseName}</p>
          <p className="text-xs text-muted-foreground">{doneCount}/{totalTargets} series</p>
        </div>
        {isActive && canRecord && (
          <button onClick={() => cancelExercise.mutate({ sessionId, athleteId, sessionExerciseId: exercise.id })}
            disabled={cancelExercise.isPending}
            className="p-2 text-muted-foreground hover:text-destructive rounded-lg cursor-pointer">
            <XIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      {showVideo && exercise.youtubeVideoId && (
        <div className="p-3 border-b border-border bg-black/40">
          <YouTubePlayer
            videoId={exercise.youtubeVideoId}
            title={exercise.exerciseName}
            orientation={exercise.videoOrientation}
            autoStart
          />
        </div>
      )}

      <div className="divide-y divide-border">
        {exercise.targets.map((target) => {
          const recorded = sets.find((s) => s.sessionSetTargetId === target.id) ?? null
          const isNext   = isActive && canRecord && !recorded && target.id === nextTargetId
          const isPending = !recorded && !isNext
          return (
            <TargetSetRow key={target.id} sessionId={sessionId} athleteId={athleteId}
              sessionExerciseId={exercise.id} target={target} recorded={recorded}
              isActive={isActive} canRecord={canRecord} isNext={isNext} isPending={isPending}
              rmLbs={rmLbs} perSide={!!exercise.perSide} onUpdate={onUpdate} />
          )
        })}

        {sets.filter((s) => s.sessionSetTargetId === null).map((set) => (
          <SetRow key={set.id} set={set} isActive={isActive} canRecord={canRecord} onUpdate={onUpdate} />
        ))}

        {isActive && canRecord && (
          <div className="px-4 py-3">
            {addingExtra ? (
              <RecordSetForm sessionId={sessionId} athleteId={athleteId} sessionExerciseId={exercise.id}
                sessionSetTargetId={null} setNumber={nextSetNumber} defaultReps="" defaultWeight=""
                label={`Serie extra ${extraCount + 1}`}
                onSave={() => { onUpdate(); setAddingExtra(false) }} onCancel={() => setAddingExtra(false)} />
            ) : (
              <button onClick={() => setAddingExtra(true)}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer min-h-[44px]">
                <PlusIcon className="w-3.5 h-3.5" /> Agregar serie
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Edit set fields (shared by TargetSetRow + SetRow) ───────────────────────

function EditSetFields({ setId, defaultReps, defaultWeight, onSave, onCancel }:
  { setId: string; defaultReps: string; defaultWeight: string; onSave: () => void; onCancel: () => void }) {
  const [reps, setReps]           = useState(defaultReps)
  const [weightLbs, setWeightLbs] = useState(defaultWeight)
  const updateSet = trpc.sessions.updateSet.useMutation({ onSuccess: onSave })

  return (
    <form onSubmit={(e) => { e.preventDefault(); updateSet.mutate({ setId, reps: Number(reps), weightLbs: weightLbs || "0" }) }}
      className="flex items-center gap-2">
      <div className="flex items-center gap-1.5 flex-1">
        <input type="number" inputMode="numeric" min={0} value={reps}
          onChange={(e) => setReps(e.target.value)} placeholder="Reps"
          className="w-full min-w-0 h-11 border rounded-xl px-3 text-base bg-background focus:outline-none focus:ring-1 focus:ring-border text-center font-medium" />
        <span className="text-xs text-muted-foreground shrink-0">reps</span>
      </div>
      <div className="flex items-center gap-1.5 flex-1">
        <input type="number" inputMode="numeric" min={0} step={0.5} value={weightLbs}
          onChange={(e) => setWeightLbs(e.target.value)} placeholder="0"
          className="w-full min-w-0 h-11 border rounded-xl px-3 text-base bg-background focus:outline-none focus:ring-1 focus:ring-border text-center font-medium" />
        <span className="text-xs text-muted-foreground shrink-0">lbs</span>
      </div>
      <button type="submit" disabled={updateSet.isPending || reps === ""}
        className="h-11 px-4 bg-primary text-primary-foreground text-sm font-semibold rounded-xl disabled:opacity-50 active:scale-95 transition-transform cursor-pointer shrink-0">
        {updateSet.isPending ? "..." : "OK"}
      </button>
      <button type="button" onClick={onCancel}
        className="h-11 px-3 border border-border rounded-xl text-muted-foreground hover:text-foreground cursor-pointer shrink-0">
        <XIcon className="w-4 h-4" />
      </button>
    </form>
  )
}

// ─── Target set row ───────────────────────────────────────────────────────────

function TargetSetRow({ sessionId, athleteId, sessionExerciseId, target, recorded, isActive, canRecord, isNext, isPending, rmLbs, perSide = false, onUpdate }:
  { sessionId: string; athleteId: string; sessionExerciseId: string; target: SessionSetTarget; recorded: SetRecord | null; isActive: boolean; canRecord: boolean; isNext: boolean; isPending: boolean; rmLbs: string | null; perSide?: boolean; onUpdate: () => void }) {
  const [editing, setEditing] = useState(false)
  const repsLabel = (target.targetReps != null ? `${target.targetReps} reps` : "libre") + (perSide ? " por lado" : "")
  const pctLabel  = target.targetPercent != null ? `${target.targetPercent}% RM` : null
  const defaultWeight = target.targetPercent != null && rmLbs != null
    ? (Math.ceil(Number(rmLbs) * Number(target.targetPercent) / 100 * 2) / 2).toFixed(1)
    : ""

  if (recorded) {
    if (editing) {
      return (
        <div className={cn("px-4 py-3 space-y-2.5", recorded.status === "invalid" && "opacity-40")}>
          <div className="flex items-center gap-2">
            <CheckIcon className="w-4 h-4 text-primary shrink-0" />
            <span className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground"
              style={{ fontFamily: "var(--font-barlow-condensed, 'Barlow Condensed', sans-serif)" }}>
              Serie {target.setNumber}
            </span>
          </div>
          <EditSetFields setId={recorded.id}
            defaultReps={String(recorded.reps)} defaultWeight={recorded.weightLbs}
            onSave={() => { onUpdate(); setEditing(false) }} onCancel={() => setEditing(false)} />
        </div>
      )
    }
    return (
      <div className={cn("flex items-center gap-3 px-4 py-3 transition-opacity", recorded.status === "invalid" && "opacity-40")}>
        <CheckIcon className="w-4 h-4 text-primary shrink-0" />
        <span className="text-xs text-muted-foreground w-12 shrink-0">Serie {target.setNumber}</span>
        <span className="text-sm flex-1 font-medium">{recorded.reps} reps · {recorded.weightLbs} lbs</span>
        {isActive && canRecord && <SetActions set={recorded} onEdit={() => setEditing(true)} onUpdate={onUpdate} />}
      </div>
    )
  }

  if (isNext) {
    return (
      <div className="border-l-2 border-primary bg-primary/5 px-4 py-3 space-y-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary"
            style={{ fontFamily: "var(--font-barlow-condensed, 'Barlow Condensed', sans-serif)" }}>
            Serie {target.setNumber}
          </span>
          <span className="text-xs text-muted-foreground">{repsLabel}{pctLabel ? ` · ${pctLabel}` : ""}</span>
        </div>
        <RecordSetForm sessionId={sessionId} athleteId={athleteId} sessionExerciseId={sessionExerciseId}
          sessionSetTargetId={target.id} setNumber={target.setNumber}
          defaultReps={target.targetReps?.toString() ?? ""} defaultWeight={defaultWeight}
          label="Registrar" onSave={onUpdate} />
      </div>
    )
  }

  return (
    <div className={cn("flex items-center gap-3 px-4 py-3", isPending && "opacity-40")}>
      <span className="text-xs text-muted-foreground w-12 shrink-0">Serie {target.setNumber}</span>
      <span className="text-xs text-muted-foreground">{repsLabel}</span>
      {pctLabel && <span className="text-xs text-muted-foreground">{pctLabel}</span>}
    </div>
  )
}

// ─── Set row (extra) ──────────────────────────────────────────────────────────

function SetRow({ set, isActive, canRecord, onUpdate }: { set: SetRecord; isActive: boolean; canRecord: boolean; onUpdate: () => void }) {
  const [editing, setEditing] = useState(false)

  if (editing) {
    return (
      <div className={cn("px-4 py-3 space-y-2.5", set.status === "invalid" && "opacity-40")}>
        <div className="flex items-center gap-2">
          <CheckIcon className="w-4 h-4 text-primary/60 shrink-0" />
          <span className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground"
            style={{ fontFamily: "var(--font-barlow-condensed, 'Barlow Condensed', sans-serif)" }}>
            Serie {set.setNumber}
          </span>
        </div>
        <EditSetFields setId={set.id}
          defaultReps={String(set.reps)} defaultWeight={set.weightLbs}
          onSave={() => { onUpdate(); setEditing(false) }} onCancel={() => setEditing(false)} />
      </div>
    )
  }

  return (
    <div className={cn("flex items-center gap-3 px-4 py-3", set.status === "invalid" && "opacity-40")}>
      <CheckIcon className="w-4 h-4 text-primary/60 shrink-0" />
      <span className="text-xs text-muted-foreground w-12 shrink-0">Serie {set.setNumber}</span>
      <span className="text-sm flex-1 font-medium">{set.reps} reps · {set.weightLbs} lbs</span>
      {isActive && canRecord && <SetActions set={set} onEdit={() => setEditing(true)} onUpdate={onUpdate} />}
    </div>
  )
}

// ─── Set actions ──────────────────────────────────────────────────────────────

function SetActions({ set, onEdit, onUpdate }: { set: SetRecord; onEdit: () => void; onUpdate: () => void }) {
  const updateStatus = trpc.sessions.updateSetStatus.useMutation({ onSuccess: onUpdate })

  return (
    <div className="flex items-center gap-1">
      <button onClick={onEdit}
        className="p-2 text-muted-foreground hover:text-foreground rounded-lg cursor-pointer"
        aria-label="Corregir">
        <PencilIcon className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => updateStatus.mutate({ setId: set.id, status: set.status === "valid" ? "invalid" : "valid" })}
        className={cn("p-2 rounded-lg cursor-pointer",
          set.status === "valid" ? "text-muted-foreground hover:text-destructive" : "text-primary hover:text-primary/70")}
        aria-label={set.status === "valid" ? "Invalidar" : "Validar"}>
        <BanIcon className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

// ─── Record set form ──────────────────────────────────────────────────────────

function RecordSetForm({ sessionId, athleteId, sessionExerciseId, sessionSetTargetId, setNumber,
  defaultReps, defaultWeight, label, onSave, onCancel }:
  { sessionId: string; athleteId: string; sessionExerciseId: string; sessionSetTargetId: string | null;
    setNumber: number; defaultReps: string; defaultWeight: string; label: string; onSave: () => void; onCancel?: () => void }) {
  const [reps, setReps]           = useState(defaultReps)
  const [weightLbs, setWeightLbs] = useState(defaultWeight)

  useEffect(() => {
    if (defaultWeight && weightLbs === "") setWeightLbs(defaultWeight)
  }, [defaultWeight])

  const recordSet = trpc.sessions.recordSet.useMutation({
    onSuccess: () => { onSave(); setReps(defaultReps); setWeightLbs(defaultWeight) },
  })

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    recordSet.mutate({ sessionId, athleteId, sessionExerciseId, sessionSetTargetId, setNumber, reps: Number(reps), weightLbs: weightLbs || "0" })
  }

  function handleInvalidate() {
    recordSet.mutate({ sessionId, athleteId, sessionExerciseId, sessionSetTargetId, setNumber, reps: Number(reps) || 0, weightLbs: weightLbs || "0", status: "invalid" })
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-2">
      <div className="flex items-center gap-1.5 flex-1">
        <input type="number" inputMode="numeric" min={0} value={reps}
          onChange={(e) => setReps(e.target.value)} placeholder="Reps"
          className="w-full min-w-0 h-11 border rounded-xl px-3 text-base bg-background focus:outline-none focus:ring-2 focus:ring-primary text-center font-medium" />
        <span className="text-xs text-muted-foreground shrink-0">reps</span>
      </div>
      <div className="flex items-center gap-1.5 flex-1">
        <input type="number" inputMode="numeric" min={0} step={0.5} value={weightLbs}
          onChange={(e) => setWeightLbs(e.target.value)} placeholder="0"
          className="w-full min-w-0 h-11 border rounded-xl px-3 text-base bg-background focus:outline-none focus:ring-2 focus:ring-primary text-center font-medium" />
        <span className="text-xs text-muted-foreground shrink-0">lbs</span>
      </div>
      <button type="submit" disabled={recordSet.isPending || reps === ""}
        className="h-11 px-4 bg-primary text-primary-foreground text-sm font-semibold rounded-xl disabled:opacity-50 active:scale-95 transition-transform cursor-pointer shrink-0">
        {recordSet.isPending ? "..." : label}
      </button>
      <button type="button" onClick={handleInvalidate} disabled={recordSet.isPending}
        aria-label="Registrar como inválido"
        className="h-11 w-11 flex items-center justify-center border rounded-xl text-muted-foreground hover:text-destructive hover:border-destructive disabled:opacity-50 shrink-0 cursor-pointer">
        <BanIcon className="w-4 h-4" />
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}
          className="h-11 w-11 flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0 cursor-pointer">
          <XIcon className="w-4 h-4" />
        </button>
      )}
    </form>
  )
}
