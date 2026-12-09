"use client"

import { routinePreviewHref } from "@/lib/workout-routes"
import { EntrenamientosHeader } from "@/components/entrenamientos-header"
import { OnboardingReopen, useOnboardingHint } from "@/components/onboarding"
import { ConfirmDeleteDialog, RoutineActionsSheet, RowMenuButton, SwipeRow } from "@/components/routine-row-actions"
import { PageTransition, useRevealAfterEnter, type SlideDirection } from "@/components/page-transition"
import { ZoneLegend, ZoneStripe } from "@/components/zone-profile"
import { disciplineLabel, formatEstimateInline } from "@/lib/endurance-format"
import { isEndurance } from "@/lib/discipline"
import { consumeBackNavigation } from "@/lib/page-transition"
import { useFeature } from "@/lib/features"
import { KIND_LABEL, KindBadge, ROUTINE_KINDS, type RoutineKind } from "@/lib/routine-kinds"
import { getRoutineTypeConfig } from "@/lib/routine-types"
import { useBibliotecaRedirect } from "@/lib/use-biblioteca-redirect"
import { trpc } from "@/lib/trpc/client"
import { cn } from "@/lib/utils"
import { PlusIcon, SearchIcon } from "lucide-react"
import Link from "next/link"
import { use, useLayoutEffect, useState } from "react"
import { useRouter } from "next/navigation"

type Filter = "all" | RoutineKind | "evaluation"

const sc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()

export default function PlantillasPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  const legacy = useBibliotecaRedirect(teamId, "entrenamientos")
  return legacy ? <PlantillasLegacy teamId={teamId} /> : null
}

function PlantillasLegacy({ teamId }: { teamId: string }) {
  const router = useRouter()

  const hasEvaluation = useFeature("evaluation")
  const [filter, setFilter]       = useState<Filter>("all")
  const [search, setSearch]       = useState("")
  const [deleting, setDeleting]   = useState<{ id: string; name: string } | null>(null)
  const [menuFor, setMenuFor]     = useState<{ id: string; name: string } | null>(null)
  // Si se vuelve desde "Nueva plantilla" o desde el editor, entra deslizándose desde la
  // izquierda; en una carga directa no hay animación.
  const [direction, setDirection] = useState<SlideDirection | null>(null)
  useLayoutEffect(() => { if (consumeBackNavigation()) setDirection("back") }, [])

  const { assignRoutineId } = useOnboardingHint(teamId)
  const { data: routines, refetch } = trpc.routines.list.useQuery({ teamId })
  // Mientras carga no hay lista que filtrar: sin esto se mostraba "Sin plantillas"
  // (a veces en pleno deslizamiento de vuelta) y luego saltaba a la lista real.
  const { onEntered, showContent, showSkeleton } = useRevealAfterEnter(routines !== undefined)
  const deleteRoutine = trpc.routines.delete.useMutation({ onSuccess: () => { refetch(); setDeleting(null) } })
  const assigned = trpc.routines.pendingAssignments.useQuery({ id: deleting?.id ?? "" }, { enabled: !!deleting, gcTime: 0 })
  const duplicateRoutine = trpc.routines.duplicate.useMutation({ onSuccess: () => refetch() })

  const filtered = (routines ?? []).filter((r) => {
    if (filter === "evaluation" ? r.category !== "evaluation" : filter !== "all" && r.kind !== filter) return false
    if (search && !r.name.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  function goToCreate() {
    router.push(`/teams/${teamId}/plantillas/nueva`)
  }

  return (
    <PageTransition direction={direction} onEntered={onEntered}>
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <EntrenamientosHeader
        teamId={teamId}
        active="mis-entrenamientos"
        action={
          <div className="flex items-center gap-1 shrink-0">
            <OnboardingReopen teamId={teamId} />
            <button
              onClick={goToCreate}
              data-tour="create"
              className="flex items-center gap-1.5 text-sm bg-primary text-primary-foreground px-3.5 py-2 rounded-xl font-medium hover:bg-primary/90 transition-colors cursor-pointer shrink-0"
            >
              <PlusIcon className="w-4 h-4" />
              Crear
            </button>
          </div>
        }
      />

      {/* Search + filter */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar entrenamiento..."
            className="w-full pl-8 pr-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary text-foreground placeholder:text-muted-foreground"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto -mx-1 px-1" role="group" aria-label="Filtrar por tipo">
          {(["all", ...ROUTINE_KINDS, ...(hasEvaluation ? ["evaluation"] : [])] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={cn(
                "px-3 py-2 text-xs rounded-lg border transition-colors cursor-pointer font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                filter === f ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {f === "all" ? "Todas" : f === "evaluation" ? "Evaluaciones" : KIND_LABEL[f]}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {showSkeleton && (
        // Misma fila que una plantilla real: franja de zonas, ícono del tipo y nombre.
        <div className="space-y-2" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center border border-border rounded-xl bg-card/60">
              <div className="w-1 self-stretch ml-2 my-2.5 rounded-full bg-border" />
              <div className="flex-1 flex items-center gap-3 pl-3 pr-4 py-3.5 min-w-0">
                <span className="w-4 h-4 rounded bg-muted/60 animate-pulse shrink-0" />
                <span className="h-4 w-2/5 rounded bg-muted/50 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      )}

      {showContent && (
      <div className="space-y-2" data-stagger>
        {filtered.map((r) => {
          const cfg  = getRoutineTypeConfig(r.category)
          const Icon = cfg.icon

          const assign = () => router.push(`/teams/${teamId}/sesiones/new?routineId=${r.id}`)
          const askDelete = () => setDeleting({ id: r.id, name: r.name })
          const endurance = isEndurance(r)
          const estimateText = endurance ? formatEstimateInline(r.estimate) : ""

          return (
            <SwipeRow key={r.id} onAssign={assign} onDelete={askDelete}>
              <div className="flex items-center border border-border rounded-xl">
                {!endurance && <ZoneStripe profile={r.zoneProfile} className="ml-2 my-2.5" />}
                <Link href={routinePreviewHref(teamId, r.id)} className="flex-1 flex items-center gap-3 pl-3 pr-2 py-3.5 min-w-0">
                  <Icon className={cn("w-4 h-4 shrink-0", cfg.text)} />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-start gap-2">
                      <span className="flex-1 min-w-0 font-medium text-sm line-clamp-2 break-words">{sc(r.name)}</span>
                      <KindBadge kind={r.kind} category={r.category} className="mt-0.5" />
                    </span>
                    {endurance
                      ? (
                        <span className="block mt-0.5 text-xs text-muted-foreground">
                          {disciplineLabel(r.discipline)}{estimateText ? ` · ${estimateText}` : ""}
                        </span>
                      )
                      : <ZoneLegend profile={r.zoneProfile} className="mt-0.5" />}
                  </span>
                  <span className="text-xs text-muted-foreground shrink-0 hidden sm:block">
                    {new Date(r.createdAt).toLocaleDateString("es", { day: "numeric", month: "short" })}
                  </span>
                </Link>
                <RowMenuButton
                  onClick={() => setMenuFor({ id: r.id, name: r.name })}
                  data-tour={r.id === assignRoutineId ? "assign-btn" : undefined}
                />
              </div>
            </SwipeRow>
          )
        })}

        {filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 border border-dashed border-border rounded-xl gap-3 text-center">
            <p className="text-sm text-muted-foreground">
              {search || filter !== "all" ? "Sin resultados. Prueba con otro filtro." : "Sin entrenamientos. Crea el primero."}
            </p>
            {!search && filter === "all" && (
              <button
                onClick={goToCreate}
                className="flex items-center gap-1.5 text-sm bg-primary text-primary-foreground px-4 py-2 rounded-lg font-medium hover:bg-primary/90 transition-colors cursor-pointer"
              >
                <PlusIcon className="w-4 h-4" />
                Crear entrenamiento
              </button>
            )}
          </div>
        )}
      </div>
      )}

      {deleting && (
        <ConfirmDeleteDialog
          name={sc(deleting.name)}
          pending={deleteRoutine.isPending || assigned.isLoading}
          assignedAthletes={assigned.data?.athletes ?? 0}
          onCancel={() => setDeleting(null)}
          onConfirm={() => deleteRoutine.mutate({ id: deleting.id })}
        />
      )}

      {menuFor && (
        <RoutineActionsSheet
          name={sc(menuFor.name)}
          onClose={() => setMenuFor(null)}
          onAssign={() => router.push(`/teams/${teamId}/sesiones/new?routineId=${menuFor.id}`)}
          onDuplicate={() => duplicateRoutine.mutate({ id: menuFor.id })}
          onDelete={() => setDeleting(menuFor)}
        />
      )}
    </div>
    </PageTransition>
  )
}
