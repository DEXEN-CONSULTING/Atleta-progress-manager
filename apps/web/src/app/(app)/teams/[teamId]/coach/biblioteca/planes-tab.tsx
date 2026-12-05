"use client"

// Biblioteca de plantillas (T3.2): lista + panel (V35 B), cambio a jerarquía (C), filtros disciplina/fase/duración
// con curva de carga mini (V34) y publicar/despublicar (V32). Sesiones = routines; semana/meso = training_plan.

import { Card, Pill } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { useMemo, useState } from "react"
import "./biblioteca.css"
import { AplicarDialog } from "../aplicar/aplicar-dialog"
import {
  DISCIPLINES, DURATIONS, LEVELS, PHASES, activeFilterCount, countByLevel, curveMinutes, curvePoints, disciplineLabel,
  emptyFilters, filterItems, formatMinutes, formatWeeks, phaseLabel, planToItem, pointsToPath, routineToItem, toggle, weekdayLabel,
  type Discipline, type Filters, type Level, type Scope, type TemplateItem,
} from "./logic"

type View = "list" | "tree"

const SCOPES: { key: Scope; label: string }[] = [
  { key: "all", label: "Todas" },
  { key: "mine", label: "Personales" },
  { key: "team", label: "Del equipo" },
]

export function BibliotecaView({ teamId }: { teamId: string }) {
  const plansQ = trpc.plans.library.useQuery({ teamId })
  const routinesQ = trpc.routines.list.useQuery({ teamId, category: "training" })
  const [filters, setFilters] = useState<Filters>(emptyFilters("meso"))
  const [view, setView] = useState<View>("list")
  const [selId, setSelId] = useState<string | null>(null)

  const items = useMemo<TemplateItem[]>(
    () => [...(plansQ.data?.plans ?? []).map(planToItem), ...(routinesQ.data ?? []).map(routineToItem)],
    [plansQ.data, routinesQ.data],
  )
  const counts = useMemo(() => countByLevel(items), [items])
  const shown = useMemo(() => filterItems(items, filters), [items, filters])
  const selected = items.find((i) => i.id === selId) ?? null
  const loading = plansQ.isLoading || routinesQ.isLoading
  // Sin el flag de planes las plantillas de sesión siguen siendo útiles: el error solo se muestra si fallan ambas
  const error = plansQ.isError && routinesQ.isError
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))

  return (
    <div className="bib">
      <div className="bib-bar">
        <div className="bib-seg" role="group" aria-label="Nivel">
          {LEVELS.map((l) => (
            <button key={l.key} type="button" aria-pressed={filters.level === l.key} onClick={() => set({ level: l.key })}>
              {l.label}
              <b>{counts[l.key]}</b>
            </button>
          ))}
        </div>
        <input
          className="bib-search"
          type="search"
          placeholder="Buscar por nombre"
          aria-label="Buscar plantillas"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
        />
        <div className="bib-seg bib-seg-end" role="group" aria-label="Vista">
          <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>Lista</button>
          <button type="button" aria-pressed={view === "tree"} onClick={() => setView("tree")}>Jerarquía</button>
        </div>
      </div>

      <Filters filters={filters} set={set} onClear={() => setFilters(emptyFilters(filters.level))} />

      {loading ? (
        <p className="bib-state" role="status">Cargando plantillas…</p>
      ) : error ? (
        <div className="bib-state" role="alert">
          No se pudo cargar la biblioteca.{" "}
          <Pill onClick={() => { void plansQ.refetch(); void routinesQ.refetch() }}>Reintentar</Pill>
        </div>
      ) : view === "list" ? (
        <div className="bib-split">
          <List items={shown} total={counts[filters.level]} selId={selId} onSelect={setSelId} filtered={activeFilterCount(filters) > 0} />
          <Detail teamId={teamId} item={selected} />
        </div>
      ) : (
        <Tree teamId={teamId} items={items} filters={filters} />
      )}
    </div>
  )
}

// ---------- Filtros ----------

function Filters({ filters, set, onClear }: { filters: Filters; set: (p: Partial<Filters>) => void; onClear: () => void }) {
  const isSession = filters.level === "session"
  return (
    <div className="bib-filters" role="group" aria-label="Filtros">
      <Chips label="Ámbito">
        {SCOPES.map((s) => (
          <button key={s.key} type="button" className="bib-chip" aria-pressed={filters.scope === s.key} onClick={() => set({ scope: s.key })}>
            {s.label}
          </button>
        ))}
      </Chips>
      <Chips label="Disciplina">
        {DISCIPLINES.map((d) => (
          <button key={d.key} type="button" className="bib-chip" aria-pressed={filters.disciplines.includes(d.key)} onClick={() => set({ disciplines: toggle(filters.disciplines, d.key) })}>
            <span className={`bib-dot bib-d-${d.key}`} aria-hidden />
            {d.label}
          </button>
        ))}
      </Chips>
      {!isSession && (
        <>
          <Chips label="Fase">
            {PHASES.map((p) => (
              <button key={p.key} type="button" className="bib-chip" aria-pressed={filters.phases.includes(p.key)} onClick={() => set({ phases: toggle(filters.phases, p.key) })}>
                {p.label}
              </button>
            ))}
          </Chips>
          <Chips label="Duración">
            {DURATIONS.map((d) => (
              <button key={d.key} type="button" className="bib-chip" aria-pressed={filters.durations.includes(d.key)} onClick={() => set({ durations: toggle(filters.durations, d.key) })}>
                {d.label}
              </button>
            ))}
          </Chips>
        </>
      )}
      {activeFilterCount(filters) > 0 && (
        <button type="button" className="bib-clear" onClick={onClear}>Limpiar filtros</button>
      )}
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

// ---------- Lista ----------

function List({ items, total, selId, onSelect, filtered }: { items: TemplateItem[]; total: number; selId: string | null; onSelect: (id: string) => void; filtered: boolean }) {
  if (items.length === 0) {
    return (
      <Card className="bib-empty">
        <h2 className="bib-h">{total === 0 ? "Aún no hay plantillas de este nivel" : "Sin resultados"}</h2>
        <p className="bib-p">
          {total === 0
            ? "Las plantillas son los mesociclos, semanas y sesiones que guardas para reutilizar. Crea una en Rutinas o desde un plan."
            : filtered ? "Ninguna plantilla cumple los filtros. Prueba quitar alguno." : ""}
        </p>
      </Card>
    )
  }
  return (
    <ul className="bib-list" aria-label="Plantillas">
      {items.map((it) => (
        <li key={it.id}>
          <button type="button" className="bib-row" aria-current={selId === it.id ? "true" : undefined} onClick={() => onSelect(it.id)}>
            <span className="bib-row-main">
              <b>{it.name}</b>
              <small>
                <Dots disciplines={it.disciplines} />
                {it.weeks !== null ? formatWeeks(it.weeks) : formatMinutes(it.minutes)}
                {phaseLabel(it.phase) && ` · ${phaseLabel(it.phase)}`}
              </small>
            </span>
            {it.level !== "session" && <MiniCurve planId={it.id} />}
            <span className={`bib-badge${it.published ? " is-team" : ""}`}>{it.published ? "Equipo" : "Personal"}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function Dots({ disciplines }: { disciplines: Discipline[] }) {
  return (
    <span className="bib-dots">
      {disciplines.map((d) => (
        <span key={d} className={`bib-dot bib-d-${d}`} title={disciplineLabel(d)} role="img" aria-label={disciplineLabel(d)} />
      ))}
    </span>
  )
}

// ---------- Curva de carga ----------

function usePlanCurve(planId: string) {
  // Requiere el flag endurance: si falla o no hay resistencia se muestra "sin curva", no un error
  const q = trpc.plans.estimate.useQuery({ planId }, { staleTime: 60_000, retry: false })
  return { values: curveMinutes(q.data?.weeks), loading: q.isLoading }
}

function MiniCurve({ planId }: { planId: string }) {
  const { values } = usePlanCurve(planId)
  return <Curve values={values} w={72} h={30} className="bib-mini" />
}

function Curve({ values, w, h, className }: { values: number[]; w: number; h: number; className?: string }) {
  const pts = curvePoints(values, w, h)
  const hasLoad = values.some((v) => v > 0)
  return (
    <svg className={className} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={hasLoad ? "Curva de carga semanal" : "Sin curva de carga"} preserveAspectRatio="none">
      {pts.length > 0 && hasLoad ? (
        <>
          <path d={pointsToPath(pts)} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {pts.length <= 16 && pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={1.8} fill="currentColor" />)}
        </>
      ) : (
        <line x1={4} x2={w - 4} y1={h / 2} y2={h / 2} stroke="currentColor" strokeOpacity={0.25} strokeDasharray="3 3" />
      )}
    </svg>
  )
}

// ---------- Panel de detalle ----------

function Detail({ teamId, item }: { teamId: string; item: TemplateItem | null }) {
  const utils = trpc.useUtils()
  const done = () => { void utils.plans.library.invalidate({ teamId }); void utils.routines.list.invalidate({ teamId }) }
  const pubPlan = trpc.plans.publish.useMutation({ onSuccess: done })
  const unpubPlan = trpc.plans.unpublish.useMutation({ onSuccess: done })
  const pubRoutine = trpc.routines.publish.useMutation({ onSuccess: done })
  const unpubRoutine = trpc.routines.unpublish.useMutation({ onSuccess: done })
  const [applying, setApplying] = useState(false)

  if (!item) {
    return (
      <Card className="bib-detail bib-detail-empty" aria-label="Detalle">
        <p className="bib-p">Elige una plantilla para ver su curva de carga y publicarla al equipo.</p>
      </Card>
    )
  }
  const isSession = item.level === "session"
  const mutation = isSession ? (item.published ? unpubRoutine : pubRoutine) : (item.published ? unpubPlan : pubPlan)
  const toggleMut = () => {
    if (isSession) (item.published ? unpubRoutine : pubRoutine).mutate({ id: item.id })
    else (item.published ? unpubPlan : pubPlan).mutate({ planId: item.id })
  }
  const levelLabel = LEVELS.find((l) => l.key === item.level)?.label

  return (
    <Card className="bib-detail" aria-label={`Detalle de ${item.name}`}>
      <p className="bib-eyebrow">{levelLabel}</p>
      <h2 className="bib-title">{item.name}</h2>
      <div className="bib-tags">
        <span className={`bib-badge${item.published ? " is-team" : ""}`}>{item.published ? "Publicada al equipo" : "Personal"}</span>
        {phaseLabel(item.phase) && <span className="bib-badge">{phaseLabel(item.phase)}</span>}
        {item.levelText && <span className="bib-badge">Nivel {item.levelText}</span>}
      </div>
      <dl className="bib-stats">
        <div><dt>Disciplinas</dt><dd>{item.disciplines.length ? item.disciplines.map(disciplineLabel).join(", ") : "—"}</dd></div>
        <div><dt>{isSession ? "Duración" : "Semanas"}</dt><dd>{isSession ? formatMinutes(item.minutes) : formatWeeks(item.weeks)}</dd></div>
      </dl>
      {!isSession && <DetailCurve planId={item.id} />}
      <div className="bib-actions">
        <Pill variant={item.published ? "neutral" : "cta"} onClick={toggleMut} disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : item.published ? "Despublicar" : "Publicar al equipo"}
        </Pill>
        {isSession ? <Pill href={`/teams/${teamId}/plantillas/${item.id}`}>Abrir</Pill> : <><Pill href={`/teams/${teamId}/coach/constructor/${item.id}`}>Editar</Pill><Pill onClick={() => setApplying(true)}>Aplicar a atletas</Pill></>}
      </div>
      {applying && <AplicarDialog teamId={teamId} planId={item.id} onClose={() => setApplying(false)} />}
      {mutation.isError && <p className="bib-err" role="alert">No se pudo cambiar la publicación. Intenta de nuevo.</p>}
      <p className="bib-note">Editar una plantilla no cambia lo que ya asignaste: cada asignación es una copia.</p>
    </Card>
  )
}

function DetailCurve({ planId }: { planId: string }) {
  const { values, loading } = usePlanCurve(planId)
  return (
    <div className="bib-curve">
      <p className="bib-curve-h">Carga semanal estimada (min)</p>
      {loading ? <p className="bib-p" role="status">Calculando…</p> : values.some((v) => v > 0) ? (
        <>
          <Curve values={values} w={360} h={90} className="bib-big" />
          <div className="bib-curve-x" aria-hidden><span>S1</span><span>S{values.length}</span></div>
        </>
      ) : <p className="bib-p">Sin curva: la plantilla no tiene sesiones de resistencia con duración.</p>}
    </div>
  )
}

// ---------- Jerarquía meso → semana → sesión ----------

function Tree({ teamId, items, filters }: { teamId: string; items: TemplateItem[]; filters: Filters }) {
  const mesos = filterItems(items, { ...filters, level: "meso" })
  const [mesoId, setMesoId] = useState<string | null>(null)
  const [week, setWeek] = useState<number | null>(null)
  const planQ = trpc.plans.get.useQuery({ planId: mesoId ?? "" }, { enabled: !!mesoId })
  const schedule = planQ.data?.schedule ?? []
  const wk = schedule.find((w) => w.week === week) ?? null

  if (mesos.length === 0) {
    return (
      <Card className="bib-empty">
        <h2 className="bib-h">No hay mesociclos para mostrar</h2>
        <p className="bib-p">La jerarquía parte de un mesociclo; cuando guardes uno aparecerá aquí con sus semanas y sesiones.</p>
      </Card>
    )
  }
  return (
    <div className="bib-tree">
      <Card className="bib-col" aria-label="Mesociclos">
        <h2 className="bib-col-h">Mesociclos</h2>
        <ul>
          {mesos.map((m) => (
            <li key={m.id}>
              <button type="button" className="bib-node" aria-current={mesoId === m.id ? "true" : undefined} onClick={() => { setMesoId(m.id); setWeek(null) }}>
                <b>{m.name}</b>
                <small>{formatWeeks(m.weeks)}{phaseLabel(m.phase) && ` · ${phaseLabel(m.phase)}`}</small>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="bib-col" aria-label="Semanas">
        <h2 className="bib-col-h">Semanas</h2>
        {!mesoId ? <p className="bib-p">Elige un mesociclo.</p> : planQ.isLoading ? <p className="bib-p" role="status">Cargando…</p> : planQ.isError ? <p className="bib-err" role="alert">No se pudo cargar el mesociclo.</p> : (
          <ul>
            {schedule.map((w) => (
              <li key={w.week}>
                <button type="button" className="bib-node" aria-current={week === w.week ? "true" : undefined} onClick={() => setWeek(w.week)}>
                  <b>Semana {w.week}{w.name && ` · ${w.name}`}</b>
                  <small>{w.focus ?? `${w.days.reduce((s, d) => s + d.workouts.length, 0)} sesiones`}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="bib-col" aria-label="Sesiones">
        <h2 className="bib-col-h">Sesiones</h2>
        {!wk ? <p className="bib-p">Elige una semana.</p> : wk.days.length === 0 ? <p className="bib-p">Esta semana no tiene sesiones.</p> : (
          <ul>
            {wk.days.flatMap((d) => d.workouts.map((s) => (
              <li key={s.workoutId} className="bib-sess">
                <span className="bib-wd">{weekdayLabel(d.weekday)}</span>
                <span>
                  {s.routineId ? <a href={`/teams/${teamId}/plantillas/${s.routineId}`}>{s.routineName}</a> : s.routineName ?? "Sin rutina"}
                  <small>{s.discipline ? disciplineLabel(s.discipline) : ""}</small>
                </span>
              </li>
            )))}
          </ul>
        )}
      </Card>
    </div>
  )
}
