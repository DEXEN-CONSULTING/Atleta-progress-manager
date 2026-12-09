"use client"

import { routinePreviewHref } from "@/lib/workout-routes"
import { useRevealAfterEnter } from "@/components/page-transition"
import { EnduranceReadOnly } from "@/components/endurance-readonly"
import { isEndurance } from "@/lib/discipline"
import { afterNextPaint } from "@/lib/after-paint"
import { useFeature } from "@/lib/features"
import { usePublishTourSignal } from "@/lib/tour-signals"
import { trpc } from "@/lib/trpc/client"
import { cn } from "@/lib/utils"
import { getRoutineTypeConfig } from "@/lib/routine-types"
import { KindBadge, KindSelector, type RoutineKind } from "@/lib/routine-kinds"
import { firstOpenSlot, slotLabel, suggestSlot } from "@/lib/day-plan"
import { ZoneStripe } from "@/components/zone-profile"
import { InfoIcon, Link2Icon, SearchIcon, XIcon } from "lucide-react"
import { BackLink } from "@/components/workout-ui/smart-back"
import { WorkoutPage } from "@/components/workout-ui/workout-page"
import { useCoachPortal } from "@/lib/coach-portal"
import { use, useRef, useState, Suspense, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import type { RoutineContent } from "@atleta/db/schema"

const sc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
// Mismo criterio que el servidor: "hoy" en UTC
// Fecha local del navegador: es el día en que queda planeada una asignación "Ahora"
const localToday = (() => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
})()
const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0]

// ─── Template preview bottom sheet ───────────────────────────────────────────

const SHEET_MS = 250 // = duration-250 de la hoja

function TemplatePreviewSheet({
  routineId,
  onClose,
  onSelect,
}: {
  routineId: string
  onClose: () => void
  onSelect: (id: string) => void
}) {
  const { data: loaded, isLoading } = trpc.routines.get.useQuery({ id: routineId })
  const [visible, setVisible] = useState(false)
  // La hoja sube, después muestra el esqueleto y recién entonces la plantilla: si los
  // datos llegan a mitad de la subida esperan, porque la hoja crece hacia arriba con su
  // contenido y cambiarlo en pleno movimiento hacía saltar el borde superior.
  const { onEntered, showContent, showSkeleton } = useRevealAfterEnter(!isLoading)
  const data = showContent ? loaded : undefined

  const closing = useRef(false)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })
  function leave() {
    if (closing.current) return
    closing.current = true
    setVisible(false)
    setTimeout(() => onCloseRef.current(), SHEET_MS)
  }
  // Entra deslizándose; Esc y el "atrás" del navegador la cierran (tiene su propia entrada en el historial)
  useEffect(() => {
    const cancelEnter = afterNextPaint(() => setVisible(true))
    window.history.pushState({ ...window.history.state, templatePreview: true }, "")
    const onPop = (e: PopStateEvent) => { if (!e.state?.templatePreview) leave() }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") handleClose() }
    window.addEventListener("popstate", onPop)
    document.addEventListener("keydown", onKey)
    return () => {
      cancelEnter()
      window.removeEventListener("popstate", onPop)
      document.removeEventListener("keydown", onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Red de seguridad por si `transitionend` no llega (pestaña en segundo plano, movimiento reducido…)
  useEffect(() => {
    if (!visible) return
    const t = setTimeout(onEntered, SHEET_MS + 80)
    return () => clearTimeout(t)
  }, [visible, onEntered])

  function handleClose() {
    if (closing.current) return
    if (window.history.state?.templatePreview) window.history.back()
    else leave()
  }

  function handleSelect() {
    onSelect(routineId)
    handleClose()
  }

  const cfg = data ? getRoutineTypeConfig(data.category) : null
  const Icon = cfg?.icon

  const endurance = !!data && isEndurance(data)
  const exercises = data && !endurance
    ? (data.content as RoutineContent).items.flatMap((item) =>
        item.type === "exercise"
          ? [{ id: item.id, exerciseId: item.exerciseId, sets: item.sets, perSide: item.perSide }]
          : item.exercises.map((e) => ({ id: e.id, exerciseId: e.exerciseId, sets: e.sets, perSide: e.perSide }))
      )
    : []

  return (
    <>
      {/* Backdrop */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-250",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={handleClose}
      />

      {/* Sheet */}
      <div
        className={cn(
          "fixed bottom-0 left-0 right-0 z-50 bg-popover border-t border-border rounded-t-2xl",
          "transition-transform duration-250 ease-out",
          visible ? "translate-y-0" : "translate-y-full",
        )}
        onTransitionEnd={(e) => {
          // Solo la subida de la propia hoja (las transiciones de los hijos también burbujean)
          if (visible && e.target === e.currentTarget) onEntered()
        }}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-3 pb-1">
          <div className="w-10 h-1 rounded-full bg-border" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between px-5 py-3 border-b border-border">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              {cfg && Icon && <Icon className={cn("w-4 h-4 shrink-0", cfg.text)} />}
              <h2 className="font-semibold text-base truncate">
                {data ? sc(data.name) : "Cargando…"}
              </h2>
            </div>
            {cfg && (
              <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full border mt-1 inline-block", cfg.bg, cfg.text, cfg.border)}>
                {cfg.label}
              </span>
            )}
          </div>
          <button
            onClick={handleClose}
            aria-label="Cerrar"
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg transition-colors cursor-pointer shrink-0 ml-2"
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Exercise list */}
        <div className="overflow-y-auto max-h-[45vh] px-5 py-3 space-y-1">
          {/* Misma fila que un ejercicio real (número, nombre, series). Durante la subida
              ocupa su lugar sin verse, para que la hoja no cambie de alto al aparecer. */}
          {!showContent && [0, 1, 2].map((i) => (
            <div key={i} aria-hidden="true" className={cn("flex items-center gap-3 px-3 py-2.5", !showSkeleton && "invisible")}>
              <span className="w-5 h-5 shrink-0 flex items-center justify-end">
                <span className="w-2.5 h-3 rounded-sm bg-muted/60 animate-pulse" />
              </span>
              <span className="flex-1 h-5 flex items-center">
                <span className="h-3.5 w-1/2 rounded bg-muted/50 animate-pulse" />
              </span>
              <span className="h-3 w-12 rounded bg-muted/40 animate-pulse shrink-0" />
            </div>
          ))}

          {showContent && endurance && data && (
            <EnduranceReadOnly discipline={data.discipline} lines={data.lines} estimate={data.estimate} environment={data.endurance?.environment} note="Se puede asignar. Los pasos y la duración se estiman con ritmos por defecto." />
          )}

          {showContent && !endurance && exercises.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">Este entrenamiento no tiene ejercicios aún.</p>
          )}

          {exercises.map((ex, idx) => {
            const name = data?.exerciseNames?.[ex.exerciseId] ?? "Ejercicio"
            const setCount = ex.sets.length
            const firstSet = ex.sets[0]
            const hint = (() => {
              if (!firstSet) return null
              if (firstSet.setType === "time" && firstSet.targetDurationSeconds)
                return `${firstSet.targetDurationSeconds}s${ex.perSide ? " por lado" : ""}`
              if (firstSet.targetReps) return `${firstSet.targetReps} reps${ex.perSide ? " por lado" : ""}`
              return null
            })()

            return (
              <div key={ex.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/30 transition-colors">
                <span className="text-xs font-medium text-muted-foreground w-5 text-right shrink-0">{idx + 1}</span>
                <span className="text-sm flex-1 truncate">{sc(name)}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
                  <span className="text-xs font-medium text-foreground">{setCount} serie{setCount !== 1 ? "s" : ""}</span>
                </div>
              </div>
            )
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-border">
          <button
            onClick={handleSelect}
            className="w-full bg-primary text-primary-foreground py-3 rounded-xl text-sm font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
          >
            Seleccionar este entrenamiento
          </button>
        </div>
      </div>
    </>
  )
}

// ─── Main form ────────────────────────────────────────────────────────────────

function NewSessionForm({ teamId }: { teamId: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const category = searchParams.get("category") as "evaluation" | "training" | null
  // Desde "Asignar" en la lista de entrenamientos llega ya elegido
  const preselectedId = searchParams.get("routineId")
  const hasEvaluation = useFeature("evaluation")
  const hasShareLinks = useFeature("share_links")
  const hasScheduling = useFeature("scheduled_sessions")
  const portal = useCoachPortal(teamId)
  const fallback = preselectedId
    ? routinePreviewHref(teamId, preselectedId)
    : portal.active ? `/teams/${teamId}/coach/calendario` : `/teams/${teamId}/rutinas`

  const [selectedRoutineId, setSelectedRoutineId] = useState<string | null>(preselectedId)
  // Con el entrenamiento preelegido se oculta el paso de elegirlo, salvo que se pida cambiarlo
  const [changingRoutine, setChangingRoutine] = useState(false)
  const [selectedAthleteIds, setSelectedAthleteIds] = useState<Set<string>>(new Set())
  const [startMode, setStartMode] = useState<"now" | "scheduled">("now")
  const [scheduledDate, setScheduledDate] = useState(tomorrow)
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState<"all" | "evaluation" | "training">(category ?? "all")
  const [previewId, setPreviewId] = useState<string | null>(null)
  // Invitado: no es un miembro del equipo, es un enlace que cualquiera puede abrir
  const [guestSelected, setGuestSelected] = useState(false)

  const { data: routines } = trpc.routines.list.useQuery({ teamId })
  const { data: members }  = trpc.teams.members.useQuery({ teamId })
  const createSession = trpc.sessions.create.useMutation()
  // Genera el enlace (o reutiliza el vigente); la navegación se decide en
  // handleSubmit una vez que todo lo que se pidió terminó de crearse.
  const createLink = trpc.share.createLink.useMutation()

  const athletes = members?.filter((m) => m.role === "athlete" || m.selfAthlete) ?? []
  // Le avisa al tutorial si ya se eligió a sí mismo
  usePublishTourSignal("assign.self", athletes.some((a) => a.selfAthlete && selectedAthleteIds.has(a.userId)))

  // Sin el flag `evaluation` el filtro por tipo no aplica (la API solo devuelve entrenamiento)
  const activeTypeFilter = hasEvaluation ? typeFilter : "all"
  const filtered = (routines ?? []).filter((r) => {
    if (activeTypeFilter !== "all" && r.category !== activeTypeFilter) return false
    if (search && !r.name.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const selectedRoutine = routines?.find((r) => r.id === selectedRoutineId)
  const showRoutinePicker = !preselectedId || !selectedRoutine || changingRoutine

  // Un routineId inválido o de otro equipo no debe quedar seleccionado
  useEffect(() => {
    if (routines && selectedRoutineId && !selectedRoutine) setSelectedRoutineId(null)
  }, [routines, selectedRoutineId, selectedRoutine])

  const isEvaluation = selectedRoutine?.category === "evaluation"
  const isTraining = selectedRoutine?.category === "training"

  // Tipo de la rutina; el coach puede cambiarlo solo para esta asignación
  const routineKind = ((selectedRoutine?.kind as RoutineKind | null | undefined) ?? "main") as RoutineKind
  const [kindOverride, setKindOverride] = useState<{ routineId: string; kind: RoutineKind } | null>(null)
  const kind = kindOverride && kindOverride.routineId === selectedRoutineId ? kindOverride.kind : routineKind

  // ¿Qué tienen ya esos atletas ese día? "Ahora" = hoy
  const assignDate = hasScheduling && startMode === "scheduled" ? scheduledDate : localToday
  const athleteIdList = Array.from(selectedAthleteIds).sort()
  const dayPlanQuery = trpc.sessions.dayPlan.useQuery(
    { teamId, athleteIds: athleteIdList, date: assignDate },
    { enabled: isTraining && athleteIdList.length > 0 },
  )
  const checkingDay = isTraining && athleteIdList.length > 0 && dayPlanQuery.isFetching
  const plan = isTraining && athleteIdList.length > 0 ? (dayPlanQuery.data ?? []) : []
  const needsSlot = plan.length > 0 && !checkingDay
  const openFrom = firstOpenSlot(plan)
  const suggested = suggestSlot(kind, plan)
  // La elección del coach vale mientras el día y la rutina no cambien
  const planKey = `${selectedRoutineId}|${assignDate}|${plan.map((p) => `${p.sessionId}:${p.status}`).join(",")}`
  const [picked, setPicked] = useState<{ key: string; slot: number } | null>(null)
  const slot = picked && picked.key === planKey && picked.slot >= openFrom && picked.slot <= plan.length ? picked.slot : suggested

  function toggleAthlete(id: string) {
    setSelectedAthleteIds((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function handleSelectAll() {
    setSelectedAthleteIds(
      selectedAthleteIds.size === athletes.length ? new Set() : new Set(athletes.map((a) => a.userId))
    )
  }

  // Una sola acción: crea la sesión para los atletas elegidos y/o el enlace del
  // invitado, y navega adonde corresponda según lo que se haya pedido. Antes
  // eran dos botones separados y, con ambos marcados, "Comenzar sesión" nunca
  // llegaba a generar el enlace.
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedRoutineId || !canSubmit) return
    try {
      const [session] = await Promise.all([
        selectedAthleteIds.size > 0
          ? createSession.mutateAsync({
              routineId: selectedRoutineId,
              teamId,
              athleteIds: Array.from(selectedAthleteIds),
              localDate: localToday,
              ...(hasScheduling && startMode === "scheduled" ? { scheduledDate } : {}),
              ...(isTraining && kind !== routineKind ? { kind } : {}),
              ...(needsSlot ? { insertIndex: slot } : {}),
            })
          : Promise.resolve(null),
        guestSelected ? createLink.mutateAsync({ routineId: selectedRoutineId }) : Promise.resolve(null),
      ])
      // El enlace manda: es la vista donde se comparte, se ve la asistencia y
      // se desactiva, así que si hay invitado se va ahí aunque también se
      // haya creado una sesión para atletas reales.
      if (guestSelected) {
        router.replace(`/teams/${teamId}/rutinas/enlace/${selectedRoutineId}`)
      } else if (session) {
        router.replace(`/teams/${teamId}/sesiones/${session.id}`)
      }
    } catch {
      // El error ya queda expuesto por createSession.error / createLink.error
    }
  }

  const isSubmitting = createSession.isPending || createLink.isPending
  const submitError = createSession.error?.message ?? createLink.error?.message ?? null

  // Una rutina de evaluación la registra el coach en persona, así que no se comparte
  const guestBlockedReason = !selectedRoutine
    ? "Elige primero un entrenamiento."
    : selectedRoutine.category !== "training"
      ? "Solo puedes compartir entrenamientos, no evaluaciones: las evaluaciones las registras tú en persona."
      : isEndurance(selectedRoutine)
        ? "Los entrenamientos de resistencia no se pueden compartir por enlace."
      : (selectedRoutine.content as RoutineContent).items.length === 0
        ? "Este entrenamiento todavía no tiene ejercicios."
        : null

  const canSubmit =
    !!selectedRoutineId &&
    (selectedAthleteIds.size > 0 || guestSelected) &&
    (!guestSelected || guestBlockedReason === null) &&
    !checkingDay &&
    !isSubmitting

  // Determine which type filters to show
  const availableCategories = [...new Set((routines ?? []).map((r) => r.category))]

  return (
    <WorkoutPage narrow>
      <BackLink fallback={fallback} />
      <header className="wu-head">
        <div className="wu-head-text">
          <p className="cu-eyebrow">Calendario</p>
          <h1 className="cu-title">Asignar entrenamiento</h1>
        </div>
      </header>

      <form onSubmit={handleSubmit} className="wu-stack as-form">
        {/* ── Entrenamiento ── */}
        <section className="wu-card wu-stack">
          <h2 className="wu-h">Entrenamiento</h2>

          {!showRoutinePicker && selectedRoutine && (
            <div className={cn("flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm", getRoutineTypeConfig(selectedRoutine.category).bg)}>
              <span className="font-medium text-foreground truncate">{sc(selectedRoutine.name)}</span>
              <button
                type="button"
                onClick={() => setChangingRoutine(true)}
                className="ml-auto text-xs text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
              >
                Cambiar
              </button>
            </div>
          )}

          {showRoutinePicker && <>

          {/* Search */}
          <div className="relative">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar entrenamiento…"
              aria-label="Buscar entrenamiento"
              className="wu-input"
              style={{ paddingLeft: 32, paddingRight: 32 }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <XIcon className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Type filter chips — only show if multiple categories exist */}
          {availableCategories.length > 1 && (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setTypeFilter("all")}
                className={cn(
                  "px-3 py-1 text-xs rounded-full border transition-colors cursor-pointer font-medium",
                  typeFilter === "all"
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                Todas
              </button>
              {availableCategories.map((cat) => {
                const cfg  = getRoutineTypeConfig(cat)
                const Icon = cfg.icon
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setTypeFilter(cat as "evaluation" | "training")}
                    className={cn(
                      "flex items-center gap-1 px-3 py-1 text-xs rounded-full border transition-colors cursor-pointer font-medium",
                      typeFilter === cat
                        ? cn(cfg.bg, cfg.text, cfg.border)
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon className="w-3 h-3" />
                    {cfg.label}
                  </button>
                )
              })}
            </div>
          )}

          {/* Template list — fixed height with internal scroll */}
          <div className="border border-border rounded-xl overflow-hidden">
            <div className="max-h-56 overflow-y-auto divide-y divide-border/60">
              {filtered.length === 0 && (
                <div className="px-4 py-8 text-center">
                  <p className="text-sm text-muted-foreground">
                    {search ? `Sin resultados para "${search}"` : "Sin entrenamientos disponibles."}
                  </p>
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      className="text-xs text-primary hover:underline mt-1 cursor-pointer"
                    >
                      Limpiar búsqueda
                    </button>
                  )}
                </div>
              )}

              {filtered.map((r) => {
                const cfg      = getRoutineTypeConfig(r.category)
                const Icon     = cfg.icon
                const isSelected = selectedRoutineId === r.id

                return (
                  <div
                    key={r.id}
                    className={cn(
                      "flex items-center gap-2.5 px-3 py-2.5 transition-colors duration-150",
                      isSelected ? "bg-card" : "bg-card/40 hover:bg-card/70",
                    )}
                  >
                    {/* Zonas que trabaja la plantilla, en proporción a sus series */}
                    <ZoneStripe profile={r.zoneProfile} className={cn("min-h-6", !isSelected && "opacity-60")} />

                    {/* Type icon */}
                    <Icon className={cn("w-3.5 h-3.5 shrink-0", cfg.text)} />

                    {/* Name — click to select */}
                    <button
                      type="button"
                      onClick={() => setSelectedRoutineId(r.id)}
                      className="flex-1 text-left text-sm font-medium truncate cursor-pointer"
                    >
                      {sc(r.name)}
                    </button>
                    <KindBadge kind={r.kind} category={r.category} />

                    {/* Info button */}
                    <button
                      type="button"
                      onClick={() => setPreviewId(r.id)}
                      className="p-1 text-muted-foreground/50 hover:text-muted-foreground transition-colors cursor-pointer shrink-0"
                      aria-label="Ver contenido del entrenamiento"
                    >
                      <InfoIcon className="w-3.5 h-3.5" />
                    </button>

                    {/* Radio indicator */}
                    <button
                      type="button"
                      onClick={() => setSelectedRoutineId(r.id)}
                      className={cn(
                        "w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors cursor-pointer",
                        isSelected ? cn("border-current", cfg.text) : "border-border",
                      )}
                    >
                      {isSelected && <div className={cn("w-2 h-2 rounded-full", cfg.dot)} />}
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Selected summary */}
          {selectedRoutine && (
            <div className={cn("flex items-center gap-2 px-3 py-2 rounded-lg text-xs", getRoutineTypeConfig(selectedRoutine.category).bg)}>
              {(() => {
                const cfg = getRoutineTypeConfig(selectedRoutine.category)
                const Icon = cfg.icon
                return <Icon className={cn("w-3.5 h-3.5 shrink-0", cfg.text)} />
              })()}
              <span className="text-muted-foreground">Seleccionado:</span>
              <span className="font-medium text-foreground truncate">{sc(selectedRoutine.name)}</span>
              <button
                type="button"
                onClick={() => setSelectedRoutineId(null)}
                className="ml-auto text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
              >
                <XIcon className="w-3 h-3" />
              </button>
            </div>
          )}
          </>}
        </section>

        {/* ── Atletas ── */}
        <section className="wu-card wu-stack">
          <div className="flex items-center justify-between">
            <h2 className="wu-h">Atletas</h2>
            {athletes.length > 0 && (
              <button type="button" onClick={handleSelectAll} className="wu-linkbtn">
                {selectedAthleteIds.size === athletes.length ? "Deseleccionar todos" : "Seleccionar todos"}
              </button>
            )}
          </div>
          {athletes.length === 0 && (
            <p className="text-sm text-muted-foreground">No hay atletas en este equipo.</p>
          )}
          <div className="space-y-1.5">
            {athletes.map((a) => {
              const checked = selectedAthleteIds.has(a.userId)
              return (
                <button
                  key={a.userId}
                  type="button"
                  data-tour={a.selfAthlete ? "assign-self" : undefined}
                  onClick={() => toggleAthlete(a.userId)}
                  className={cn(
                    "w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all duration-150 cursor-pointer",
                    checked ? "border-primary/40 bg-primary/5 ring-1 ring-primary/20" : "border-border bg-card/50 hover:bg-card/80",
                  )}
                >
                  <div className={cn(
                    "w-4 h-4 rounded border-2 shrink-0 flex items-center justify-center transition-colors",
                    checked ? "border-primary bg-primary" : "border-border",
                  )}>
                    {checked && (
                      <svg className="w-2.5 h-2.5 text-primary-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </div>
                  <span className="text-sm flex-1">{a.userName}{a.selfAthlete && " (Tú)"}</span>
                </button>
              )
            })}

            {/* Invitado: no ocupa lugar en el equipo, entrena con el enlace */}
            {hasShareLinks && <button
              type="button"
              onClick={() => setGuestSelected((v) => !v)}
              className={cn(
                "w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-dashed text-left transition-all duration-150 cursor-pointer",
                guestSelected ? "border-primary/50 bg-primary/5 ring-1 ring-primary/20" : "border-border bg-card/50 hover:bg-card/80",
              )}
            >
              <div className={cn(
                "w-4 h-4 rounded border-2 shrink-0 flex items-center justify-center transition-colors",
                guestSelected ? "border-primary bg-primary" : "border-border",
              )}>
                {guestSelected && (
                  <svg className="w-2.5 h-2.5 text-primary-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </div>
              <Link2Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block text-sm">Invitado</span>
                <span className="block text-xs text-muted-foreground">Cualquiera con el enlace, sin cuenta</span>
              </span>
            </button>}
          </div>

          {guestSelected && (
            <div className={cn(
              "rounded-xl border px-3 py-2.5 text-xs leading-relaxed",
              guestBlockedReason ? "border-border bg-muted/30 text-muted-foreground" : "border-primary/20 bg-primary/5",
            )}>
              {guestBlockedReason ?? (
                <>Se genera un enlace para hacer <strong>{sc(selectedRoutine!.name)}</strong> sin cuenta.
                Al terminar se invita a la persona a registrarse y su entrenamiento se guarda en su historial.</>
              )}
            </div>
          )}
        </section>

        {/* ── Cuándo ── */}
        {hasScheduling && <section className="wu-card wu-stack">
          <h2 className="wu-h" id="when-title">Cuándo</h2>
          <div className="wu-seg wu-seg-full" role="radiogroup" aria-labelledby="when-title">
            {(["now", "scheduled"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={startMode === mode}
                onClick={() => setStartMode(mode)}
              >
                {mode === "now" ? "Ahora" : "Programar fecha"}
              </button>
            ))}
          </div>
          {startMode === "scheduled" && (
            <input
              type="date"
              value={scheduledDate}
              min={tomorrow}
              onChange={(e) => setScheduledDate(e.target.value)}
              aria-label="Fecha"
              className="wu-input"
            />
          )}
        </section>}

        {/* ── ¿En qué parte del día? (solo si ya tienen rutinas ese día) ── */}
        {checkingDay && (
          <p className="text-xs text-muted-foreground" role="status">Revisando el día…</p>
        )}
        {needsSlot && selectedRoutine && (
          <section className="wu-card wu-stack" aria-labelledby="slot-title">
            <div className="space-y-1">
              <h2 id="slot-title" className="text-sm font-semibold">
                Este día ya tiene rutinas. ¿En qué parte del día va {sc(selectedRoutine.name)}?
              </h2>
              <p className="text-xs text-muted-foreground">
                {athleteIdList.length > 1 ? "Entre los atletas elegidos, esto es lo que ya tienen" : "Esto es lo que ya tiene"}{" "}
                {assignDate === localToday ? "hoy" : "ese día"}, en orden. Elige dónde se hace la nueva.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground shrink-0">Es de tipo</span>
              <div className="flex-1 min-w-0">
                <KindSelector value={kind} onChange={(k) => selectedRoutineId && setKindOverride({ routineId: selectedRoutineId, kind: k })} label="Tipo de esta rutina" />
              </div>
            </div>

            <div role="radiogroup" aria-labelledby="slot-title" className="space-y-1.5">
              {Array.from({ length: plan.length + 1 }, (_, i) => i).map((i) => {
                const item = plan[i]
                const available = i >= openFrom
                const checked = i === slot
                return (
                  <div key={i} className="space-y-1.5">
                    {available && (
                      // `relative`: el radio es sr-only (position: absolute); sin un ancestro
                      // posicionado queda fuera de <main> y, al enfocarse, el navegador desplaza
                      // el shell (overflow-hidden) y deja una franja negra abajo.
                      <label className="relative block cursor-pointer">
                        <input
                          type="radio"
                          name="day-slot"
                          className="peer sr-only"
                          checked={checked}
                          onChange={() => setPicked({ key: planKey, slot: i })}
                        />
                        <span className={cn(
                          "flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors",
                          "peer-focus-visible:ring-2 peer-focus-visible:ring-primary",
                          checked
                            ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary/20"
                            : "border-dashed border-border text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                        )}>
                          <span aria-hidden="true" className={cn("w-3.5 h-3.5 rounded-full border-2 shrink-0", checked ? "border-primary bg-primary" : "border-border")} />
                          {checked ? (
                            <span className="flex-1 min-w-0 flex items-center gap-2">
                              <span className="font-medium truncate">{sc(selectedRoutine.name)}</span>
                              <KindBadge kind={kind} />
                              <span className="text-[11px] text-primary shrink-0">Nueva · {slotLabel(plan, i).toLowerCase()}</span>
                            </span>
                          ) : (
                            <span className="flex-1 min-w-0 truncate">{slotLabel(plan, i)}</span>
                          )}
                        </span>
                      </label>
                    )}
                    {item && (
                      <div className={cn(
                        "flex items-center gap-2 rounded-xl border border-border bg-card/50 px-3 py-2.5",
                        item.status !== "pending" && "opacity-70",
                      )}>
                        <span className="w-5 h-5 shrink-0 rounded-full bg-muted text-[11px] font-semibold flex items-center justify-center" aria-hidden="true">{i + 1}</span>
                        <span className="flex-1 min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="text-sm font-medium truncate">{sc(item.routineName)}</span>
                            <KindBadge kind={item.kind} />
                          </span>
                          {athleteIdList.length > 1 && (
                            <span className="block text-xs text-muted-foreground truncate">{item.athleteNames.join(", ")}</span>
                          )}
                        </span>
                        {item.status !== "pending" && (
                          <span className="text-[11px] text-muted-foreground shrink-0">{item.status === "completed" ? "Ya completada" : "En curso"}</span>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            {openFrom > 0 && (
              <p className="text-xs text-muted-foreground">No se puede poner antes de lo que ya se hizo o está en curso.</p>
            )}
          </section>
        )}

        <div className="wu-stack as-submit">
          <button
            type="submit"
            data-tour="assign-submit"
            disabled={!canSubmit}
            className="cu-btn cu-btn-primary"
          >
            {guestSelected && <Link2Icon className="w-4 h-4" />}
            {isSubmitting
              ? "Asignando..."
              : guestSelected && selectedAthleteIds.size === 0
              ? "Compartir enlace"
              : hasScheduling && startMode === "scheduled"
              ? "Asignar"
              : "Asignar y comenzar"}
          </button>
          {submitError && (
            <p className="text-sm text-destructive text-center" role="alert">{submitError}</p>
          )}
        </div>
      </form>

      {/* Preview bottom sheet */}
      {previewId && (
        <TemplatePreviewSheet
          routineId={previewId}
          onClose={() => setPreviewId(null)}
          onSelect={(id) => setSelectedRoutineId(id)}
        />
      )}
    </WorkoutPage>
  )
}

export default function NewSessionPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
    <Suspense>
      <NewSessionForm teamId={teamId} />
    </Suspense>
  )
}
