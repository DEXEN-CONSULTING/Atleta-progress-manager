"use client"

import { ExercisePicker } from "@/components/exercise-picker"
import { useSession } from "@/lib/auth"
import { trpc } from "@/lib/trpc/client"
import { cn } from "@/lib/utils"
import { ChevronDownIcon, ChevronUpIcon, MessageCircleIcon, PencilIcon, PlusIcon, SparklesIcon, XIcon } from "lucide-react"
import { use, useEffect, useState } from "react"
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

const PCT_LEVELS = [90, 80, 75, 70]

export default function ProgresoPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
      <ProgresoContent teamId={teamId} />
  )
}

function ProgresoContent({ teamId }: { teamId: string }) {
  const { data: session } = useSession()
  const { data: teams } = trpc.teams.list.useQuery()

  const myRole = teams?.find((t) => t.team.id === teamId)?.role

  // Athletes see only their own progress, no selector
  if (myRole === "athlete" && session) {
    return (
      <div className="flex-1 overflow-y-auto p-6 max-w-2xl mx-auto w-full">
        <h1 className="font-semibold text-xl mb-6">Mi progreso</h1>
        <AthleteRms teamId={teamId} athleteId={session.user.id} isCoach={false} />
      </div>
    )
  }

  return <CoachProgresoView teamId={teamId} />
}

function CoachProgresoView({ teamId }: { teamId: string }) {
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null)
  const { data: athletes } = trpc.rms.athletes.useQuery({ teamId })

  const activeAthleteId = selectedAthleteId ?? athletes?.[0]?.id ?? null

  return (
    // h-full (alto de <main>) y no 100vh: ver la vista de sesión, mismo motivo.
    <div className="flex flex-col lg:flex-row h-full">
      <aside className="lg:w-48 lg:border-r lg:flex-col lg:overflow-y-auto lg:shrink-0 flex flex-row overflow-x-auto border-b lg:border-b-0 shrink-0">
        {athletes?.length === 0 && (
          <p className="px-4 py-3 text-xs text-muted-foreground">Sin atletas</p>
        )}
        {athletes?.map((a) => (
          <button
            key={a.id}
            onClick={() => setSelectedAthleteId(a.id)}
            className={cn(
              "shrink-0 text-left px-4 py-2.5 lg:py-3 text-sm border-r lg:border-r-0 lg:border-b last:border-0 hover:bg-muted/60 transition-colors whitespace-nowrap cursor-pointer",
              a.id === activeAthleteId ? "bg-primary/10 text-primary font-semibold border-l-2 border-l-primary lg:border-l-2 lg:border-l-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {a.name}
          </button>
        ))}
      </aside>
      <div className="flex-1 overflow-y-auto p-4 lg:p-6">
        {activeAthleteId ? (
          <AthleteRms teamId={teamId} athleteId={activeAthleteId} isCoach={true} />
        ) : (
          <p className="text-sm text-muted-foreground">Selecciona un atleta</p>
        )}
      </div>
    </div>
  )
}

type ReportStatus = { exerciseId: string; source: "ai" | "coach"; hasUnread: boolean }

function AthleteRms({ teamId, athleteId, isCoach }: { teamId: string; athleteId: string; isCoach: boolean }) {
  const { data: rmGroups, refetch } = trpc.rms.listByAthlete.useQuery({ teamId, athleteId })
  const { data: statuses, refetch: refetchStatuses } = trpc.rms.reportStatuses.useQuery({ teamId, athleteId })
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [addingManual, setAddingManual] = useState(false)

  if (!rmGroups) return <p className="text-sm text-muted-foreground">Cargando...</p>

  const existingExerciseIds = new Set(rmGroups.map((g) => g.exerciseId))
  const statusMap = new Map<string, ReportStatus>(statuses?.map((s) => [s.exerciseId, s]))

  return (
    <div className="space-y-2 max-w-2xl">
      <div className="flex items-center justify-between mb-4">
        {isCoach && <h2 className="font-semibold">PRs registrados</h2>}
        {isCoach && !addingManual && (
          <button
            onClick={() => setAddingManual(true)}
            className="flex items-center gap-1.5 text-sm border border-border px-3 py-1.5 rounded-lg hover:bg-muted/60 hover:border-primary/30 transition-all duration-200 cursor-pointer"
          >
            <PlusIcon className="w-4 h-4" />
            Agregar PR manualmente
          </button>
        )}
      </div>

      {isCoach && addingManual && (
        <AddManualRmForm
          teamId={teamId}
          athleteId={athleteId}
          excludeExerciseIds={existingExerciseIds}
          onSaved={() => { refetch(); setAddingManual(false) }}
          onCancel={() => setAddingManual(false)}
        />
      )}

      {rmGroups.length === 0 && !addingManual && (
        <p className="text-sm text-muted-foreground">Sin PRs registrados.</p>
      )}

      {rmGroups.map((group) => (
        <ExerciseRmRow
          key={group.exerciseId}
          teamId={teamId}
          athleteId={athleteId}
          group={group}
          isCoach={isCoach}
          expanded={expandedId === group.exerciseId}
          notification={statusMap.get(group.exerciseId)}
          onToggle={() => setExpandedId(expandedId === group.exerciseId ? null : group.exerciseId)}
          onSaved={refetch}
          onSeenReport={refetchStatuses}
        />
      ))}
    </div>
  )
}

function AddManualRmForm({
  teamId,
  athleteId,
  excludeExerciseIds,
  onSaved,
  onCancel,
}: {
  teamId: string
  athleteId: string
  excludeExerciseIds: Set<string>
  onSaved: () => void
  onCancel: () => void
}) {
  const { data: allExercises } = trpc.exercises.list.useQuery({ teamId })
  const [exerciseId, setExerciseId] = useState("")
  const [rmLbs, setRmLbs] = useState("")
  const setManual = trpc.rms.setManual.useMutation({ onSuccess: onSaved })

  const available = (allExercises ?? []).filter((e) => !excludeExerciseIds.has(e.id))

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!exerciseId || !rmLbs) return
    setManual.mutate({ teamId, athleteId, exerciseId, rmLbs })
  }

  return (
    <form onSubmit={handleSubmit} className="border rounded-lg px-4 py-3 bg-muted/10 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Registrar PR manual</p>
        <button type="button" onClick={onCancel} className="p-1 text-muted-foreground hover:text-foreground rounded">
          <XIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Exercise picker */}
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Ejercicio</label>
        <ExercisePicker
          exercises={available}
          value={exerciseId}
          onChange={setExerciseId}
          placeholder={available.length === 0 ? "Todos los ejercicios tienen PR" : "Seleccionar ejercicio..."}
        />
      </div>

      {/* PR input + actions */}
      <div className="flex items-end gap-3">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">PR (lbs)</label>
          <input
            type="number"
            min={0}
            step={0.5}
            value={rmLbs}
            onChange={(e) => setRmLbs(e.target.value)}
            placeholder="0"
            className="w-24 border border-border rounded-md px-2 py-1.5 text-sm bg-background focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <button
          type="submit"
          disabled={setManual.isPending || !exerciseId || !rmLbs}
          className="bg-primary text-primary-foreground text-sm px-3 py-1.5 rounded-md disabled:opacity-50"
        >
          {setManual.isPending ? "Guardando..." : "Guardar"}
        </button>
      </div>
    </form>
  )
}

type RmEntry = {
  id: string
  rmLbs: string
  source: "auto" | "manual"
  sessionId: string | null
  recordedAt: string
}

type RmGroup = {
  exerciseId: string
  exerciseName: string
  current: RmEntry
  history: RmEntry[]
}

function ExerciseRmRow({
  teamId,
  athleteId,
  group,
  isCoach,
  expanded,
  notification,
  onToggle,
  onSaved,
  onSeenReport,
}: {
  teamId: string
  athleteId: string
  group: RmGroup
  isCoach: boolean
  expanded: boolean
  notification?: ReportStatus
  onToggle: () => void
  onSaved: () => void
  onSeenReport: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState("")
  const [editingReport, setEditingReport] = useState(false)
  const [reportEditValue, setReportEditValue] = useState("")

  const setManual = trpc.rms.setManual.useMutation({
    onSuccess: () => { setEditing(false); onSaved() },
  })
  const updateReport = trpc.rms.updateReport.useMutation({
    onSuccess: () => { setEditingReport(false); refetchReport() },
  })
  const markSeen = trpc.rms.markReportSeen.useMutation({
    onSuccess: onSeenReport,
  })

  const { data: report, isLoading: reportLoading, refetch: refetchReport } = trpc.rms.exerciseReport.useQuery(
    { teamId, athleteId, exerciseId: group.exerciseId },
    { enabled: expanded },
  )

  // Mark report as seen when athlete expands a row with unread content
  useEffect(() => {
    if (expanded && !isCoach && notification?.hasUnread) {
      markSeen.mutate({ teamId, athleteId, exerciseId: group.exerciseId })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded])

  const currentRm = Number(group.current.rmLbs)
  const showNotification = !isCoach && !!notification?.hasUnread

  // Chart data: history ordered chronologically (oldest → newest)
  const chartData = [...group.history]
    .reverse()
    .map((e) => ({
      date: new Date(e.recordedAt).toLocaleDateString("es", { day: "2-digit", month: "short", year: "2-digit" }),
      rm: Number(e.rmLbs),
      source: e.source,
    }))

  function handleEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!editValue) return
    setManual.mutate({ teamId, athleteId, exerciseId: group.exerciseId, rmLbs: editValue })
  }

  function handleReportEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!reportEditValue.trim()) return
    updateReport.mutate({ teamId, athleteId, exerciseId: group.exerciseId, content: reportEditValue.trim() })
  }

  function startEditingReport() {
    setReportEditValue(report?.content ?? "")
    setEditingReport(true)
  }

  return (
    <div className="border border-border rounded-xl overflow-hidden hover:border-border/80 transition-colors">
      {/* Header — whole row is the toggle */}
      <div
        className="flex items-center gap-3 px-4 py-3.5 bg-card/80 cursor-pointer select-none hover:bg-muted/30 transition-colors"
        onClick={!editing ? onToggle : undefined}
      >
        <div className="flex-1 min-w-0">
          <p className="font-medium text-sm truncate">{group.exerciseName}</p>
          <p className="text-xs text-muted-foreground">
            {group.history.length} registro{group.history.length !== 1 ? "s" : ""}
          </p>
        </div>

        {isCoach && editing ? (
          <form onSubmit={handleEdit} className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <input
              type="number"
              min={0}
              step={0.5}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              placeholder={group.current.rmLbs}
              className="w-20 border border-border rounded-md px-2 py-1 text-sm bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <span className="text-xs text-muted-foreground">lbs</span>
            <button
              type="submit"
              disabled={setManual.isPending || !editValue}
              className="text-xs px-2 py-1 rounded bg-primary text-primary-foreground disabled:opacity-50"
            >
              {setManual.isPending ? "..." : "Guardar"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="text-xs text-muted-foreground hover:text-foreground px-1"
            >
              Cancelar
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-2">
            <div className="flex items-baseline gap-1">
              <span className="text-xs text-muted-foreground">1RM</span>
              <span className="text-sm font-bold tabular-nums text-gold">{group.current.rmLbs}</span>
              <span className="text-xs text-muted-foreground">lbs</span>
            </div>
            {isCoach && (
              <button
                onClick={(e) => { e.stopPropagation(); setEditValue(""); setEditing(true) }}
                className="p-1 text-muted-foreground hover:text-foreground rounded"
              >
                <PencilIcon className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Notification badge — athlete only, visual only (row click handles toggle) */}
            {showNotification && (
              <span
                className={cn(
                  "p-1",
                  notification.source === "coach" ? "text-emerald-600" : "text-violet-500",
                )}
                title={notification.source === "coach" ? "Mensaje de tu entrenador" : "Análisis de progreso disponible"}
              >
                {notification.source === "coach"
                  ? <MessageCircleIcon className="w-4 h-4" />
                  : <SparklesIcon className="w-4 h-4" />
                }
              </span>
            )}

            <span className="p-1 text-muted-foreground">
              {expanded ? <ChevronUpIcon className="w-4 h-4" /> : <ChevronDownIcon className="w-4 h-4" />}
            </span>
          </div>
        )}
      </div>

      {expanded && (
        <div className="divide-y">
          {/* RM evolution chart */}
          <div className="px-4 py-4">
            <p className="text-xs font-medium text-muted-foreground mb-3 uppercase tracking-wide">Evolución del PR</p>
            {chartData.length < 2 ? (
              <p className="text-xs text-muted-foreground py-2">
                Se necesitan al menos 2 registros para mostrar la evolución.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={180}>
                <LineChart data={chartData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    domain={["auto", "auto"]}
                    unit=" lbs"
                  />
                  <Tooltip
                    contentStyle={{
                      fontSize: 12,
                      borderRadius: 6,
                      border: "1px solid hsl(var(--border))",
                      background: "hsl(var(--background))",
                      color: "hsl(var(--foreground))",
                    }}
                    formatter={(value, _, entry) => [
                      `${value ?? ""} lbs`,
                      (entry as { payload: { source: string } }).payload.source === "auto" ? "auto" : "manual",
                    ]}
                    labelStyle={{ color: "hsl(var(--muted-foreground))" }}
                  />
                  <ReferenceLine
                    y={currentRm}
                    stroke="hsl(var(--primary))"
                    strokeDasharray="4 4"
                    strokeOpacity={0.4}
                  />
                  <Line
                    type="monotone"
                    dataKey="rm"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    dot={(props) => {
                      const { cx, cy, payload } = props
                      return (
                        <circle
                          key={`dot-${cx}-${cy}`}
                          cx={cx}
                          cy={cy}
                          r={4}
                          fill={payload.source === "auto" ? "hsl(var(--primary))" : "hsl(43 96% 56%)"}
                          stroke="hsl(var(--background))"
                          strokeWidth={2}
                        />
                      )
                    }}
                    activeDot={{ r: 5 }}
                    name="RM"
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
            <div className="flex items-center gap-4 mt-2">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-primary inline-block" />
                <span className="text-xs text-muted-foreground">auto</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                <span className="text-xs text-muted-foreground">manual</span>
              </div>
            </div>
          </div>

          {/* Progress Report */}
          <div className="px-4 py-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Análisis de progreso
              </p>
              {isCoach && report && !editingReport && (
                <button
                  onClick={startEditingReport}
                  className="p-1 text-muted-foreground hover:text-foreground rounded"
                >
                  <PencilIcon className="w-3 h-3" />
                </button>
              )}
            </div>

            {reportLoading ? (
              <p className="text-xs text-muted-foreground animate-pulse">Cargando análisis...</p>
            ) : editingReport ? (
              <form onSubmit={handleReportEdit} className="space-y-2">
                <textarea
                  value={reportEditValue}
                  onChange={(e) => setReportEditValue(e.target.value)}
                  rows={4}
                  className="w-full border border-border rounded-md px-3 py-2 text-sm bg-background focus:outline-none focus:ring-1 focus:ring-ring resize-none"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={updateReport.isPending || !reportEditValue.trim()}
                    className="text-xs px-3 py-1.5 rounded bg-primary text-primary-foreground disabled:opacity-50"
                  >
                    {updateReport.isPending ? "Guardando..." : "Guardar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingReport(false)}
                    className="text-xs px-3 py-1.5 rounded border text-muted-foreground hover:text-foreground"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : report ? (
              <div>
                {/* Source badge */}
                <div className="flex items-center gap-1.5 mb-1.5">
                  {report.reportSource === "coach" ? (
                    <MessageCircleIcon className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <SparklesIcon className="w-3 h-3 text-violet-500" />
                  )}
                  <span className={cn(
                    "text-xs font-medium",
                    report.reportSource === "coach" ? "text-emerald-600" : "text-violet-500",
                  )}>
                    {report.reportSource === "coach" ? "Nota del entrenador" : "Asistente IA"}
                  </span>
                </div>
                <p className="text-sm leading-relaxed">{report.content}</p>
                <p className="text-xs text-muted-foreground mt-1.5">
                  {new Date(report.generatedAt).toLocaleDateString("es", { dateStyle: "medium" })}
                </p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                El análisis se generará automáticamente al registrar o actualizar un PR.
              </p>
            )}
          </div>

          {/* Percentages */}
          <div className="px-4 py-3">
            <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">Cargas por porcentaje</p>
            <div className="grid grid-cols-4 gap-2">
              {PCT_LEVELS.map((pct) => (
                <div key={pct} className="text-center border border-border rounded-lg py-2.5 px-1 bg-muted/10 hover:bg-muted/20 transition-colors">
                  <p className="text-[10px] font-semibold text-muted-foreground tracking-wider uppercase">{pct}%</p>
                  <p className="text-sm font-bold tabular-nums text-foreground mt-0.5">{(currentRm * pct / 100).toFixed(1)}</p>
                  <p className="text-[10px] text-muted-foreground">lbs</p>
                </div>
              ))}
            </div>
          </div>

          {/* History list */}
          <div className="px-4 py-3">
            <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">Historial</p>
            <div className="space-y-1">
              {group.history.map((entry) => (
                <div key={entry.id} className="flex items-center gap-3 text-xs">
                  <span className="tabular-nums font-medium">{entry.rmLbs} lbs</span>
                  <span className="font-bold">{entry.source}</span>
                  <span className="text-muted-foreground">
                    {new Date(entry.recordedAt).toLocaleDateString("es", { dateStyle: "medium" })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
