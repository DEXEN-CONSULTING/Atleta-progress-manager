"use client"

// Biblioteca única del coach: Entrenamientos (sesiones), Planes (semana/mesociclo), Ejercicios (Catálogo | Propios | Guardados).
// La pestaña vive en `?tab=entrenamientos|planes|ejercicios` (router.replace); barra única LibraryToolbar en las tres.

import { FilterSelect, Tabs } from "@/components/coach-ui"
import { useFeature } from "@/lib/features"
import { useTeamSportMode } from "@/lib/team-mode"
import { trpc } from "@/lib/trpc/client"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import "./biblioteca.css"
import { EjerciciosView } from "../../ejercicios/ejercicios-view"
import { AttrFilterSelects } from "./attr-filters"
import { CatalogoView } from "./catalogo-view"
import { EntrenamientosTab, type SessionView } from "./entrenamientos-tab"
import { rememberLibraryUrl } from "./last-url"
import { LibraryToolbar } from "./library-toolbar"
import {
  BIB_TABS, DISCIPLINES, attrFilterCount, emptyAttrFilters, DURATIONS, KINDS, PHASES, emptyFilters, libraryParams, parseLibraryParams, parseTab, toggle, type AttrFilters, type ExerciseSource, type Level, type BibTab, type DurationBucket, type Discipline, type Filters, type Kind, type Phase, type Scope,
} from "./logic"
import { PlanesTab } from "./planes-tab"

const SCOPES: { key: Scope; label: string }[] = [
  { key: "all", label: "Todas" },
  { key: "mine", label: "Personales" },
  { key: "team", label: "Del equipo" },
]

const rawTabIsLegacy = (v: string | null) => v === "explorar"

export function BibliotecaView({ teamId }: { teamId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const tab = parseTab(sp.get("tab"))
  const { isMultisport } = useTeamSportMode(teamId)
  const endurance = useFeature("endurance")

  // Filtros, búsqueda, nivel de planes y origen de ejercicios se leen de la URL al entrar y se reflejan en ella
  // (replaceState): al volver desde un detalle (plan, entrenamiento, ejercicio) todo queda como estaba.
  const [initial] = useState(() => parseLibraryParams((k) => sp.get(k)))
  const [filters, setFilters] = useState<Filters>(initial.filters)
  const [kinds, setKinds] = useState<Kind[]>(initial.kinds)
  const [planLevel, setPlanLevel] = useState<Level | null>(initial.level)
  const [attrs, setAttrs] = useState<AttrFilters>(initial.attrs ?? emptyAttrFilters())
  const [showFilters, setShowFilters] = useState(false)
  const [view, setView] = useState<SessionView>("grid")
  const [createNonce, setCreateNonce] = useState(0)
  const [exView, setExView] = useState<ExerciseSource>(initial.source)
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))

  const goTab = (t: BibTab, extra?: Record<string, string>) => {
    const q = new URLSearchParams({ tab: t, ...extra })
    router.replace(`${pathname}?${q.toString()}`, { scroll: false })
  }

  useEffect(() => {
    if (rawTabIsLegacy(sp.get("tab")) || sp.get("nuevo") === "1") return
    const q = libraryParams(tab, { filters, kinds, source: exView, level: planLevel, attrs: endurance ? attrs : undefined })
    const next = `${pathname}?${q.toString()}`
    if (next !== `${pathname}?${sp.toString()}`) window.history.replaceState(window.history.state, "", next)
    rememberLibraryUrl(teamId, next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, filters, kinds, exView, planLevel, attrs, endurance, pathname])

  // Enlaces viejos ?tab=explorar → Ejercicios
  const rawTab = sp.get("tab")
  useEffect(() => {
    if (rawTab === "explorar") goTab("ejercicios")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawTab])

  // ?nuevo=1 (desde el menú Crear → Ejercicio) abre el alta de ejercicio una sola vez
  const nuevo = sp.get("nuevo")
  useEffect(() => {
    if (nuevo === "1" && tab === "ejercicios") {
      setExView("propios")
      setCreateNonce((n) => n + 1)
      goTab("ejercicios")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nuevo, tab])

  const createPlan = trpc.plans.create.useMutation({
    onSuccess: (res) => router.push(`/teams/${teamId}/coach/constructor/${(res as { planId?: string; id?: string }).planId ?? (res as { id?: string }).id}`),
  })
  const create = (what: "entrenamiento" | "semana" | "mesociclo" | "ejercicio") => {
    if (what === "entrenamiento") router.push(`/teams/${teamId}/plantillas/nueva`)
    else if (what === "ejercicio") goTab("ejercicios", { nuevo: "1" })
    else if (what === "semana") createPlan.mutate({ teamId, name: "Nueva semana", weeks: 1, workouts: [] })
    else createPlan.mutate({ teamId, name: "Nuevo mesociclo", weeks: 4, workouts: [] })
  }

  const isSessions = tab === "entrenamientos"
  const activeCount = filters.disciplines.length + (filters.scope !== "all" ? 1 : 0) + (isSessions ? kinds.length : filters.phases.length + filters.durations.length) + (endurance ? attrFilterCount(attrs) : 0)
  const clear = () => { setFilters((f) => ({ ...emptyFilters(f.level), query: f.query })); setKinds([]); setAttrs(emptyAttrFilters()) }
  const one = <T extends string>(arr: T[]) => arr[0] ?? null
  const pick = <T extends string>(v: string | null): T[] => (v ? [v as T] : [])

  // Filtros de las pestañas de lista: mismos FilterSelect, solo cambian las opciones
  const listFilters = (
    <>
      {isMultisport && (
        <FilterSelect label="Disciplina" value={one(filters.disciplines)} onChange={(v) => set({ disciplines: pick<Discipline>(v) })} options={DISCIPLINES.map((d) => ({ value: d.key, label: d.label }))} />
      )}
      <FilterSelect label="Ámbito" value={filters.scope === "all" ? null : filters.scope} onChange={(v) => set({ scope: (v ?? "all") as Scope })} options={SCOPES.filter((s) => s.key !== "all").map((s) => ({ value: s.key, label: s.label }))} />
      {isSessions ? (
        <FilterSelect label="Tipo" value={one(kinds)} onChange={(v) => setKinds(pick<Kind>(v))} options={KINDS.map((k) => ({ value: k.key, label: k.label }))} />
      ) : (
        <>
          <FilterSelect label="Fase" value={one(filters.phases)} onChange={(v) => set({ phases: pick<Phase>(v) })} options={PHASES.map((p) => ({ value: p.key, label: p.label }))} />
          <FilterSelect label="Duración" value={one(filters.durations)} onChange={(v) => set({ durations: pick<DurationBucket>(v) })} options={DURATIONS.map((d) => ({ value: d.key, label: d.label }))} />
        </>
      )}
      {endurance && <AttrFilterSelects value={attrs} onChange={(patch) => setAttrs((a) => ({ ...a, ...patch }))} />}
      {activeCount > 0 && <button type="button" className="bib-clear" onClick={clear}>Limpiar</button>}
    </>
  )

  const exAction = { label: "Nuevo ejercicio", onClick: () => { setExView("propios"); setCreateNonce((n) => n + 1) } }
  const exSeg = (
    <div className="bib-seg" role="group" aria-label="Origen de ejercicios">
      {([["catalog", "Catálogo"], ["propios", "Propios"], ["saved", "Guardados"]] as const).map(([k, label]) => (
        <button key={k} type="button" aria-pressed={exView === k} onClick={() => setExView(k)}>{label}</button>
      ))}
    </div>
  )

  return (
    <div className="bib">
      <Tabs label="Secciones de la biblioteca" items={BIB_TABS} value={tab} onChange={(k) => goTab(k as BibTab)} />
      {createPlan.isError && <p className="bib-err" role="alert">No se pudo crear el plan. Intenta de nuevo.</p>}

      {tab === "entrenamientos" && (
        <LibraryToolbar
          search={{ value: filters.query, onChange: (query) => set({ query }), placeholder: "Buscar entrenamiento", label: "Buscar entrenamiento" }}
          filters={listFilters}
          trailing={
            <div className="bib-seg" role="group" aria-label="Vista">
              <button type="button" aria-pressed={view === "grid"} onClick={() => setView("grid")}>Tarjetas</button>
              <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>Lista</button>
            </div>
          }
          action={{ label: "Nuevo entrenamiento", onClick: () => create("entrenamiento") }}
        />
      )}
      {tab === "planes" && (
        <LibraryToolbar
          search={{ value: filters.query, onChange: (query) => set({ query }), placeholder: "Buscar plan", label: "Buscar plan" }}
          filters={listFilters}
          action={planLevel === "week"
            ? { label: "Nueva semana", onClick: () => create("semana"), pending: createPlan.isPending }
            : { label: "Nuevo mesociclo", onClick: () => create("mesociclo"), pending: createPlan.isPending }}
        />
      )}

      <div role="tabpanel">
        {tab === "entrenamientos" && (
          <EntrenamientosTab
            teamId={teamId}
            filters={{ query: filters.query, scope: filters.scope, disciplines: filters.disciplines, kinds }}
            attrs={endurance ? attrs : undefined}
            view={view}
            onCreate={() => create("entrenamiento")}
          />
        )}
        {tab === "planes" && <PlanesTab teamId={teamId} filters={filters} attrs={endurance ? attrs : undefined} level={planLevel} onLevelChange={setPlanLevel} />}
        {tab === "ejercicios" && (
          exView === "propios"
            ? <EjerciciosView teamId={teamId} embedded openCreateNonce={createNonce} fixedView="propios" renderToolbar={(search, filtersNode) => (
                <LibraryToolbar search={search} filters={<>{exSeg}{filtersNode}</>} action={exAction} />
              )} />
            : <CatalogoView key={exView} scope={exView} leading={exSeg} action={exAction} />
        )}
      </div>
    </div>
  )
}
