"use client"

import { CoachExerciseDetail } from "@/components/coach-ui/exercise-detail"
import { ExerciseTile } from "../coach/biblioteca/exercise-tile"
import { ExerciseDetailSheet, type ExerciseDetail } from "@/components/exercise-detail-sheet"
import { ExerciseFinderBar, FinderEmptyResults, finderFacets, type FinderFacetConfig, useExerciseFinder } from "@/components/exercise-finder"
import { toast, useConfirm } from "@/components/coach-ui"
import { YouTubeThumb } from "@/components/youtube-player"
import { trpc } from "@/lib/trpc/client"
import { cn } from "@/lib/utils"
import { deriveBodyZone, ZONE_CONFIG } from "@/lib/body-zones"
import {
  BookmarkIcon,
  FlameIcon,
  GlobeIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  UserIcon,
  VideoIcon,
  ZapIcon,
} from "lucide-react"
import { useSearchParams } from "next/navigation"
import { Suspense, useEffect, useState, type ReactNode } from "react"
import { EMPTY_FORM, ExerciseSheet, PATTERN_LABELS, type FormState, type Orientation } from "./exercise-sheet"

// ── Config ────────────────────────────────────────────────────────────────────

const DIFFICULTY_CONFIG = {
  beginner:     { label: "Principiante", pill: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" },
  intermediate: { label: "Intermedio",   pill: "bg-amber-500/10 text-amber-600 border-amber-500/20" },
  advanced:     { label: "Avanzado",     pill: "bg-red-500/10 text-red-600 border-red-500/20" },
} as const


// Pestañas de la colección; la búsqueda y los filtros viven en @/components/exercise-finder
type CollectionView = "todos" | "propios" | "guardados"

// ── Types ─────────────────────────────────────────────────────────────────────

type Exercise = {
  id: string
  name: string
  description: string | null
  difficulty: "beginner" | "intermediate" | "advanced" | null
  movementPatterns: string[]
  suitableFor: "warmup" | "evaluation" | null
  contraindications: string | null
  youtubeVideoId?: string | null
  youtubeTitle?: string | null
  videoOrientation?: Orientation
  isPublic: boolean
  ownerUserId: string | null
  ownerTeamId: string | null
  editable: boolean
  muscles: { muscleId: string; muscleName: string; role: string; muscleGroupId: string; muscleGroupName: string; bodyZone: "upper" | "lower" | "core" }[]
  equipment: { equipmentId: string; equipmentName: string }[]
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// ── Page ─────────────────────────────────────────────────────────────────────


/** Vista de ejercicios. `embedded` quita el título y el botón propio (la Biblioteca los aporta); `openCreateNonce` abre el alta al cambiar. */
export function EjerciciosView({ teamId, embedded = false, openCreateNonce = 0, fixedView, layout = "list", renderToolbar }: {
  teamId: string
  embedded?: boolean
  openCreateNonce?: number
  fixedView?: CollectionView
  /** Solo en la Biblioteca: "grid" pinta tarjetas con miniatura en vez de filas. */
  layout?: "grid" | "list"
  /** Biblioteca: sustituye la barra propia por la barra única (recibe el buscador y el botón de filtros). */
  renderToolbar?: (search: { value: string; onChange: (v: string) => void; placeholder: string; label: string }, bar: { facets: FinderFacetConfig[]; onClearAll: () => void }) => ReactNode
}) {
  // "Todos" por defecto: los guardados también cuentan para llegar a un ejercicio en ≤3 toques
  const [view, setView] = useState<CollectionView>(fixedView ?? "todos")

  const { data: exercises, refetch } = trpc.exercises.listAllOwned.useQuery()
  const { data: saved, refetch: refetchSaved } = trpc.exercises.listSaved.useQuery()
  const { data: teams } = trpc.teams.list.useQuery()
  const { data: muscleGroups } = trpc.exercises.listMuscleGroups.useQuery()
  const { data: equipmentList } = trpc.exercises.listEquipment.useQuery()

  const [form, setForm] = useState<FormState | null>(null)
  const { confirm, node: confirmNode } = useConfirm()
  const [detailExercise, setDetailExercise] = useState<ExerciseDetail | null>(null)

  const currentTeam = teams?.find((t) => t.team.id === teamId)
  const isCoach = currentTeam?.role === "coach"

  // Al guardar se desmonta el panel: el Sheet retira su entrada del historial y se queda en la lista
  const createMutation = trpc.exercises.create.useMutation({ onSuccess: () => { refetch(); setForm(null) } })
  const updateMutation = trpc.exercises.update.useMutation({ onSuccess: () => { refetch(); setForm(null) } })
  const deleteMutation = trpc.exercises.delete.useMutation({ onSuccess: () => { refetch() } })
  const unsaveMutation = trpc.exercises.unsaveExercise.useMutation({ onSuccess: () => refetchSaved() })

  const personal = exercises?.filter((ex) => ex.ownerUserId !== null) ?? []
  const teamExercises = exercises?.filter((ex) => ex.ownerTeamId === teamId) ?? []
  const savedList = saved ?? []

  const ownedIds = new Set([...personal, ...teamExercises].map((ex) => ex.id))
  const savedOnly = savedList.filter((ex) => !ownedIds.has(ex.id))

  const pool: EnrichedExercise[] =
    view === "propios"   ? [...personal, ...teamExercises] :
    view === "guardados" ? savedList :
                           [...personal, ...teamExercises, ...savedOnly]

  // Un solo buscador para las tres pestañas: los filtros no se pierden al cambiar de vista
  const finder = useExerciseFinder(pool)
  const results = finder.results

  const personalResults = results.filter((ex) => ex.ownerUserId !== null)
  const teamResults = results.filter((ex) => ex.ownerTeamId === teamId)
  const savedResults = view === "guardados" ? results : results.filter((ex) => !ownedIds.has(ex.id))

  const deleteHandler = async (ex: EnrichedExercise) => {
    const ok = await confirm({
      title: `¿Eliminar el ejercicio «${ex.name}»?`,
      body: "Dejará de estar disponible para nuevos entrenamientos y se quita de tus guardados.",
      note: "El historial de entrenamientos y los entrenamientos ya armados se conservan. No se puede deshacer.",
      confirmLabel: "Eliminar ejercicio",
    })
    if (!ok) return
    try { await deleteMutation.mutateAsync({ id: ex.id }); toast(`Ejercicio «${ex.name}» eliminado`) } catch { toast("No se pudo eliminar el ejercicio", { tone: "error" }) }
  }

  function openCreate() { createMutation.reset(); updateMutation.reset(); setForm({ ...EMPTY_FORM, ownerType: "user" }) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (openCreateNonce > 0) openCreate() }, [openCreateNonce])

  function openEdit(ex: Exercise) {
    createMutation.reset()
    updateMutation.reset()
    setForm({
      id: ex.id,
      name: ex.name,
      description: ex.description ?? "",
      difficulty: ex.difficulty ?? null,
      movementPatterns: ex.movementPatterns ?? [],
      suitableFor: ex.suitableFor ?? null,
      contraindications: ex.contraindications ?? "",
      youtubeVideoId: ex.youtubeVideoId ?? null,
      youtubeTitle: ex.youtubeTitle ?? null,
      videoOrientation: ex.videoOrientation ?? "horizontal",
      isPublic: ex.isPublic,
      ownerType: ex.ownerTeamId ? "team" : "user",
      muscles: ex.muscles.map((m) => ({ muscleId: m.muscleId, role: m.role as "primary" | "secondary" })),
      equipment: ex.equipment.map((e) => e.equipmentId),
    })
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form) return

    const patterns = form.movementPatterns as ("push" | "pull" | "squat" | "hinge" | "carry" | "rotation" | "isometric" | "mobility")[]

    if (form.id) {
      updateMutation.mutate({
        id: form.id,
        name: form.name,
        description: form.description || undefined,
        difficulty: form.difficulty ?? undefined,
        movementPatterns: patterns,
        suitableFor: form.suitableFor,
        youtubeVideoId: form.youtubeVideoId,   // null = quitar video
        youtubeTitle: form.youtubeTitle,
        videoOrientation: form.videoOrientation,
        isPublic: form.isPublic,
        muscles: form.muscles,
        equipment: form.equipment,
        contraindications: form.contraindications || null,
      })
    } else {
      createMutation.mutate({
        name: form.name,
        description: form.description || undefined,
        difficulty: form.difficulty ?? undefined,
        movementPatterns: patterns,
        suitableFor: form.suitableFor,
        youtubeVideoId: form.youtubeVideoId ?? undefined,
        youtubeTitle: form.youtubeTitle ?? undefined,
        videoOrientation: form.videoOrientation,
        isPublic: form.isPublic,
        muscles: form.muscles,
        equipment: form.equipment,
        contraindications: form.contraindications || undefined,
        ownerType: form.ownerType,
        teamId: form.ownerType === "team" ? teamId : undefined,
      })
    }
  }

  const toolbar = renderToolbar?.(
    { value: finder.filters.query, onChange: finder.setQuery, placeholder: "Buscar ejercicio propio", label: "Buscar ejercicio propio" },
    { facets: finderFacets(finder), onClearAll: finder.clearFacets },
  )

  const isPending = createMutation.isPending || updateMutation.isPending

  return (
    <div className={embedded ? "wu-light text-foreground space-y-4" : "max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-4"}>
      {!embedded && (
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Ejercicios</h1>
        <button
          onClick={openCreate}
          className="flex items-center gap-1.5 text-sm bg-primary text-primary-foreground px-4 h-11 rounded-xl cursor-pointer font-medium"
        >
          <PlusIcon className="w-4 h-4" />
          Nuevo
        </button>
      </div>
      )}

      {!fixedView && <CollectionTabs
        view={view}
        onChange={setView}
        counts={{
          todos: personal.length + teamExercises.length + savedOnly.length,
          propios: personal.length + teamExercises.length,
          guardados: savedList.length,
        }}
      />}

      {toolbar}

      {pool.length === 0 ? (
        <div className="text-center py-12 space-y-3">
          <p className="text-sm text-muted-foreground">
            {view === "todos" && "Aún no tienes ejercicios. Crea uno o guarda ejercicios desde Explorar."}
            {view === "propios" && "Aún no has creado ejercicios."}
            {view === "guardados" && "No tienes ejercicios guardados. Explora el catálogo para guardar."}
          </p>
          {view !== "guardados" && (
            <button onClick={openCreate} className="text-sm text-primary font-medium hover:underline cursor-pointer">
              Crear ejercicio
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-4 min-w-0">
            {/* Buscador + botón Filtros; los filtros se eligen en un panel aparte */}
            {!renderToolbar && <ExerciseFinderBar finder={finder} />}

            {results.length === 0 ? (
              <FinderEmptyResults finder={finder} />
            ) : (
              <div className="space-y-6">
                {view !== "guardados" && (
                  <>
                    <Section title="Personales" exercises={personalResults} onEdit={openEdit} onDelete={deleteHandler} onOpen={setDetailExercise} layout={layout} />
                    <Section title={currentTeam?.team.name ?? "Equipo"} exercises={teamResults} onEdit={openEdit} onDelete={deleteHandler} onOpen={setDetailExercise} layout={layout} />
                  </>
                )}
                {view !== "propios" && savedResults.length > 0 && (
                  <div className="space-y-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Guardados <span className="tabular-nums">· {savedResults.length}</span>
                    </h2>
                    <div className="space-y-1.5" data-stagger>
                      {savedResults.map((ex) => (
                        <ExerciseCard
                          key={ex.id}
                          exercise={ex}
                          onEdit={() => {}}
                          onDelete={() => {}}
                          onOpen={setDetailExercise}
                          savedBadge
                          onUnsave={() => unsaveMutation.mutate({ exerciseId: ex.id })}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Alta / edición: panel superpuesto */}
      {form && (
        <Suspense fallback={null}>
          <WhenUrlSettled>
            <div className="coach-ui wu-light ex-host">
              <ExerciseSheet
                key={form.id ?? "new"}
                form={form}
                setForm={setForm}
                onSubmit={handleSubmit}
                onClose={() => setForm(null)}
                isPending={isPending}
                isError={createMutation.isError || updateMutation.isError}
                isCoach={isCoach}
                currentTeamName={currentTeam?.team.name}
                muscleGroups={muscleGroups ?? []}
                equipmentList={equipmentList ?? []}
              />
            </div>
          </WhenUrlSettled>
        </Suspense>
      )}

      {/* Detail sheet (read-only, no bookmark) */}
      {detailExercise && (embedded
        ? <CoachExerciseDetail exercise={detailExercise} onClose={() => setDetailExercise(null)} />
        : <ExerciseDetailSheet exercise={detailExercise} onClose={() => setDetailExercise(null)} />)}

      {confirmNode && <div className="coach-ui wu-light ex-host">{confirmNode}</div>}
    </div>
  )
}

/** La Biblioteca abre el alta con `?nuevo=1` y lo quita con un replace: el panel se monta después, para que su
 *  entrada de historial (la que cierra con "atrás") no quede debajo de ese replace. */
function WhenUrlSettled({ children }: { children: ReactNode }) {
  const sp = useSearchParams()
  return sp.get("nuevo") === "1" ? null : <>{children}</>
}

// ── Section + Card ────────────────────────────────────────────────────────────

type EnrichedExercise = {
  id: string
  name: string
  description: string | null
  difficulty: "beginner" | "intermediate" | "advanced" | null
  movementPatterns: string[]
  suitableFor: "warmup" | "evaluation" | null
  contraindications: string | null
  youtubeVideoId: string | null
  youtubeTitle: string | null
  videoOrientation: Orientation
  isPublic: boolean
  ownerUserId: string | null
  ownerTeamId: string | null
  editable: boolean
  authorName: string | null
  muscles: { muscleId: string; muscleName: string; role: "primary" | "secondary"; muscleGroupId: string; muscleGroupName: string; bodyZone: "upper" | "lower" | "core" }[]
  equipment: { equipmentId: string; equipmentName: string }[]
}

function Section({ title, exercises, onEdit, onDelete, onOpen, layout = "list" }: {
  layout?: "grid" | "list"
  title: string
  exercises: EnrichedExercise[]
  onEdit: (ex: EnrichedExercise) => void
  onDelete: (ex: EnrichedExercise) => void
  onOpen: (ex: EnrichedExercise) => void
}) {
  if (exercises.length === 0) return null
  if (layout === "grid") {
    return (
      <div className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
        <div data-stagger className="bib-cards">
          {exercises.map((ex) => (
            <ExerciseTile
              key={ex.id}
              name={ex.name}
              youtubeVideoId={ex.youtubeVideoId}
              meta={[ex.movementPatterns.map((p) => PATTERN_LABELS[p] ?? p).join(", "), ex.muscles.filter((m) => m.role === "primary").map((m) => m.muscleName).slice(0, 2).join(", ")].filter(Boolean).join(" · ")}
              badge={ex.difficulty ? DIFFICULTY_CONFIG[ex.difficulty].label : null}
              onOpen={() => onOpen(ex)}
              actions={ex.editable ? (
                <>
                  <button type="button" className="bib-menu-btn" onClick={() => onEdit(ex)} aria-label={`Editar ${ex.name}`}><PencilIcon width={16} height={16} aria-hidden /></button>
                  <button type="button" className="bib-menu-btn" onClick={() => onDelete(ex)} aria-label={`Eliminar ${ex.name}`}><Trash2Icon width={16} height={16} aria-hidden /></button>
                </>
              ) : undefined}
            />
          ))}
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
      <div className="space-y-1.5" data-stagger>
        {exercises.map((ex) => (
          <ExerciseCard key={ex.id} exercise={ex} onEdit={onEdit} onDelete={onDelete} onOpen={onOpen} />
        ))}
      </div>
    </div>
  )
}

function ExerciseCard({ exercise: ex, onEdit, onDelete, onOpen, savedBadge, onUnsave }: {
  exercise: EnrichedExercise
  onEdit: (ex: EnrichedExercise) => void
  onDelete: (ex: EnrichedExercise) => void
  onOpen?: (ex: EnrichedExercise) => void
  savedBadge?: boolean
  onUnsave?: () => void
}) {
  const zone = deriveBodyZone(ex.muscles)
  const zoneConf = zone ? ZONE_CONFIG[zone] : null
  const primaryMuscles = ex.muscles.filter((m) => m.role === "primary")

  return (
    <div
      onClick={() => onOpen?.(ex)}
      className={cn("overflow-hidden border border-border rounded-xl hover:border-border/80 transition-colors", onOpen && "cursor-pointer")}
    >
      <div className="flex hover:bg-muted/10 transition-colors">
        <div className={cn("w-1 shrink-0", zoneConf?.bar ?? "bg-border")} />
        {ex.youtubeVideoId ? (
          <YouTubeThumb
            videoId={ex.youtubeVideoId}
            alt={ex.name}
            orientation={ex.videoOrientation}
            showPlay
            className="w-24 sm:w-28 aspect-video shrink-0 self-center ml-3 rounded-lg"
          />
        ) : (
          <div className="w-24 sm:w-28 aspect-video shrink-0 self-center ml-3 rounded-lg bg-muted/40 flex items-center justify-center">
            <VideoIcon className="w-4 h-4 text-muted-foreground/50" />
          </div>
        )}
        <div className="flex-1 min-w-0 px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium leading-snug">{ex.name}</p>
              {ex.authorName && (
                <p className="text-[10px] text-muted-foreground/70 flex items-center gap-0.5 mt-0.5">
                  <UserIcon className="w-2.5 h-2.5 shrink-0" />{ex.authorName}
                </p>
              )}
            </div>
            <div className="flex items-center shrink-0 -mt-2 -mr-2" onClick={(e) => e.stopPropagation()}>
              {savedBadge ? (
                <button
                  onClick={onUnsave}
                  className="w-11 h-11 flex items-center justify-center text-primary hover:text-muted-foreground rounded-lg cursor-pointer transition-colors"
                  title="Quitar de guardados"
                  aria-label={`Quitar ${ex.name} de guardados`}
                >
                  <BookmarkIcon className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <>
                  {ex.isPublic
                    ? <GlobeIcon className="w-3.5 h-3.5 text-muted-foreground mx-1" aria-label="Público" />
                    : <LockIcon className="w-3.5 h-3.5 text-muted-foreground mx-1" aria-label="Privado" />
                  }
                  {ex.editable && (
                    <>
                      <button
                        onClick={() => onEdit(ex)}
                        className="w-11 h-11 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-lg cursor-pointer"
                        aria-label={`Editar ${ex.name}`}
                      >
                        <PencilIcon className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onDelete(ex)}
                        className="w-11 h-11 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-lg cursor-pointer"
                        aria-label={`Eliminar ${ex.name}`}
                      >
                        <Trash2Icon className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
          {ex.description && <p className="text-xs text-muted-foreground truncate mt-0.5">{ex.description}</p>}
          {(primaryMuscles.length > 0 || ex.movementPatterns.length > 0 || ex.difficulty || ex.suitableFor) && (
            <div className="flex flex-wrap gap-1 mt-2">
              {zoneConf && (
                <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full border font-medium", zoneConf.pill)}>{zoneConf.label}</span>
              )}
              {primaryMuscles.slice(0, 2).map((m) => (
                <span key={m.muscleId} className="text-[10px] px-1.5 py-0.5 rounded-full border border-border bg-muted/30 text-muted-foreground">{m.muscleName}</span>
              ))}
              {primaryMuscles.length > 2 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full border border-border bg-muted/30 text-muted-foreground">+{primaryMuscles.length - 2}</span>
              )}
              {ex.difficulty && (
                <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full border font-medium", DIFFICULTY_CONFIG[ex.difficulty].pill)}>
                  {DIFFICULTY_CONFIG[ex.difficulty].label}
                </span>
              )}
              {ex.movementPatterns.slice(0, 2).map((p) => (
                <span key={p} className="text-[10px] px-1.5 py-0.5 rounded-full border border-border text-muted-foreground">{PATTERN_LABELS[p] ?? p}</span>
              ))}
              {ex.suitableFor === "warmup" && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full border border-orange-500/20 bg-orange-500/10 text-orange-600 flex items-center gap-0.5">
                  <FlameIcon className="w-2.5 h-2.5" /> Calentamiento
                </span>
              )}
              {ex.suitableFor === "evaluation" && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full border border-primary/20 bg-primary/10 text-primary flex items-center gap-0.5">
                  <ZapIcon className="w-2.5 h-2.5" /> Evaluación
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Buscador: componentes ─────────────────────────────────────────────────────

function CollectionTabs({ view, onChange, counts }: {
  view: CollectionView
  onChange: (v: CollectionView) => void
  counts: Record<CollectionView, number>
}) {
  const tabs: { key: CollectionView; label: string }[] = [
    { key: "todos", label: "Todos" },
    { key: "propios", label: "Propios" },
    { key: "guardados", label: "Guardados" },
  ]
  return (
    <div className="flex gap-1 p-1 bg-muted/40 rounded-xl border border-border" role="tablist">
      {tabs.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={view === key}
          onClick={() => onChange(key)}
          className={cn(
            "flex-1 flex items-center justify-center gap-1.5 text-sm h-11 rounded-lg transition-colors cursor-pointer font-medium",
            view === key
              ? "bg-background text-foreground shadow-sm border border-border"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
          <span className={cn(
            "text-xs px-1.5 py-0.5 rounded-full tabular-nums",
            view === key ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
          )}>
            {counts[key]}
          </span>
        </button>
      ))}
    </div>
  )
}

