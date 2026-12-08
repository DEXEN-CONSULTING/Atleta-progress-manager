"use client"

// Biblioteca única del coach: Entrenamientos (sesiones), Planes (semana/mesociclo), Ejercicios (Catálogo | Propios | Guardados).
// La pestaña vive en `?tab=`; filtros compartidos en una sola fila (disciplina solo en multisport + "Filtros").

import { Button, Tabs } from "@/components/coach-ui"
import { useTeamSportMode } from "@/lib/team-mode"
import { trpc } from "@/lib/trpc/client"
import { PlusIcon } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import "./biblioteca.css"
import { EjerciciosView } from "../../ejercicios/ejercicios-view"
import { CatalogoView } from "./catalogo-view"
import { EntrenamientosTab, type SessionView } from "./entrenamientos-tab"
import {
  BIB_TABS, DISCIPLINES, DURATIONS, KINDS, PHASES, emptyFilters, parseTab, toggle, type BibTab, type Filters, type Kind, type Scope,
} from "./logic"
import { PlanesTab } from "./planes-tab"

const SCOPES: { key: Scope; label: string }[] = [
  { key: "all", label: "Todas" },
  { key: "mine", label: "Personales" },
  { key: "team", label: "Del equipo" },
]

export function BibliotecaView({ teamId }: { teamId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const tab = parseTab(sp.get("tab"))
  const { isMultisport } = useTeamSportMode(teamId)

  const [filters, setFilters] = useState<Filters>(emptyFilters("meso"))
  const [kinds, setKinds] = useState<Kind[]>([])
  const [showFilters, setShowFilters] = useState(false)
  const [view, setView] = useState<SessionView>("grid")
  const [createNonce, setCreateNonce] = useState(0)
  const [exView, setExView] = useState<"catalog" | "propios" | "saved">("catalog")
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))

  const goTab = (t: BibTab, extra?: Record<string, string>) => {
    const q = new URLSearchParams({ tab: t, ...extra })
    router.replace(`${pathname}?${q.toString()}`, { scroll: false })
  }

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

  const listTab = tab === "entrenamientos" || tab === "planes"
  const isSessions = tab === "entrenamientos"
  const activeCount = filters.disciplines.length + (filters.scope !== "all" ? 1 : 0) + (isSessions ? kinds.length : filters.phases.length + filters.durations.length)

  return (
    <div className="bib">
      <div className="bib-head">
        {listTab && (
          <input
            className="bib-search"
            type="search"
            placeholder="Buscar por nombre"
            aria-label="Buscar en la biblioteca"
            value={filters.query}
            onChange={(e) => set({ query: e.target.value })}
          />
        )}
        <CreateMenu onPick={create} pending={createPlan.isPending} />
      </div>
      {createPlan.isError && <p className="bib-err" role="alert">No se pudo crear el mesociclo. Intenta de nuevo.</p>}

      <Tabs label="Secciones de la biblioteca" items={BIB_TABS} value={tab} onChange={(k) => goTab(k as BibTab)} />

      {listTab && (
        <div className="bib-filterbar">
          {isMultisport && (
            <div className="bib-chips" role="group" aria-label="Disciplina">
              {DISCIPLINES.map((d) => (
                <button key={d.key} type="button" className="bib-chip" aria-pressed={filters.disciplines.includes(d.key)} onClick={() => set({ disciplines: toggle(filters.disciplines, d.key) })}>
                  <span className={`bib-dot bib-d-${d.key}`} aria-hidden />
                  {d.label}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="bib-chip" aria-expanded={showFilters} aria-pressed={showFilters || activeCount > 0} onClick={() => setShowFilters((v) => !v)}>
            Filtros{activeCount > 0 ? ` · ${activeCount}` : ""}
          </button>
          {isSessions && (
            <div className="bib-seg bib-seg-end" role="group" aria-label="Vista">
              <button type="button" aria-pressed={view === "grid"} onClick={() => setView("grid")}>Tarjetas</button>
              <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>Lista</button>
            </div>
          )}
        </div>
      )}

      {listTab && showFilters && (
        <div className="bib-filters" role="group" aria-label="Filtros">
          <Chips label="Ámbito">
            {SCOPES.map((s) => (
              <button key={s.key} type="button" className="bib-chip" aria-pressed={filters.scope === s.key} onClick={() => set({ scope: s.key })}>{s.label}</button>
            ))}
          </Chips>
          {isSessions ? (
            <Chips label="Tipo">
              {KINDS.map((k) => (
                <button key={k.key} type="button" className="bib-chip" aria-pressed={kinds.includes(k.key)} onClick={() => setKinds(toggle(kinds, k.key))}>{k.label}</button>
              ))}
            </Chips>
          ) : (
            <>
              <Chips label="Fase">
                {PHASES.map((p) => (
                  <button key={p.key} type="button" className="bib-chip" aria-pressed={filters.phases.includes(p.key)} onClick={() => set({ phases: toggle(filters.phases, p.key) })}>{p.label}</button>
                ))}
              </Chips>
              <Chips label="Duración">
                {DURATIONS.map((d) => (
                  <button key={d.key} type="button" className="bib-chip" aria-pressed={filters.durations.includes(d.key)} onClick={() => set({ durations: toggle(filters.durations, d.key) })}>{d.label}</button>
                ))}
              </Chips>
            </>
          )}
          {activeCount > 0 && (
            <button type="button" className="bib-clear" onClick={() => { setFilters((f) => ({ ...emptyFilters(f.level), query: f.query })); setKinds([]) }}>Limpiar filtros</button>
          )}
        </div>
      )}

      <div role="tabpanel">
        {tab === "entrenamientos" && (
          <EntrenamientosTab
            teamId={teamId}
            filters={{ query: filters.query, scope: filters.scope, disciplines: filters.disciplines, kinds }}
            view={view}
            onCreate={() => create("entrenamiento")}
          />
        )}
        {tab === "planes" && <PlanesTab teamId={teamId} filters={filters} />}
        {tab === "ejercicios" && (
          <>
            <div className="bib-seg bib-segwrap" role="group" aria-label="Origen de ejercicios">
              {([["catalog", "Catálogo"], ["propios", "Propios"], ["saved", "Guardados"]] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={exView === k} onClick={() => setExView(k)}>{label}</button>
              ))}
            </div>
            {exView === "propios"
              ? <EjerciciosView teamId={teamId} embedded openCreateNonce={createNonce} fixedView="propios" />
              : <CatalogoView key={exView} scope={exView} />}
          </>
        )}
      </div>
    </div>
  )
}

function Chips({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bib-chips">
      <span className="bib-chips-l">{label}</span>
      {children}
    </div>
  )
}

function CreateMenu({ onPick, pending }: { onPick: (w: "entrenamiento" | "semana" | "mesociclo" | "ejercicio") => void; pending: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", off)
    document.addEventListener("keydown", esc)
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc) }
  }, [open])
  const item = (label: string, w: "entrenamiento" | "semana" | "mesociclo" | "ejercicio") => (
    <button type="button" role="menuitem" onClick={() => { setOpen(false); onPick(w) }}>{label}</button>
  )
  return (
    <div className="bib-menu bib-create" ref={ref}>
      <Button aria-haspopup="menu" aria-expanded={open} disabled={pending} onClick={() => setOpen((o) => !o)}>
        <PlusIcon width={16} height={16} aria-hidden /> {pending ? "Creando…" : "Crear"}
      </Button>
      {open && (
        <div className="bib-menu-pop" role="menu">
          {item("Entrenamiento", "entrenamiento")}
          {item("Semana", "semana")}
          {item("Mesociclo", "mesociclo")}
          {item("Ejercicio", "ejercicio")}
        </div>
      )}
    </div>
  )
}
