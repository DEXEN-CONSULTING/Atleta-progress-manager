"use client"

// Pestaña "Planes" de la Biblioteca (T3.2): lista + panel (V35 B), cambio a jerarquía (C), filtros disciplina/fase/duración
// con curva de carga mini (V34) y publicar/despublicar (V32). Sesiones = routines; semana/meso = training_plan.

import { Button, Card, Pill, Skeleton } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { useMemo, useState } from "react"
import "./biblioteca.css"
import { AplicarDialog } from "../aplicar/aplicar-dialog"
import {
  activeFilterCount, countByLevel, defaultPlanLevel, paginate, curveMinutes, curvePoints, disciplineLabel,
  curveDays, filterItems, formatMinutes, formatWeeks, phaseLabel, planToItem, pointsToPath, WEEKDAYS, weekdayLabel,
  LEVELS, type Discipline, type Filters, type Level, type TemplateItem,
} from "./logic"

type View = "list" | "tree"
const PLAN_LEVELS = LEVELS.filter((l) => l.key !== "session")

export function PlanesTab({ teamId, filters }: { teamId: string; filters: Filters }) {
  const plansQ = trpc.plans.library.useQuery({ teamId })
  const [userLevel, setUserLevel] = useState<Level | null>(null)
  const [view, setView] = useState<View>("list")
  const [selId, setSelId] = useState<string | null>(null)
  const [pages, setPages] = useState(1)

  const items = useMemo<TemplateItem[]>(() => (plansQ.data?.plans ?? []).map(planToItem), [plansQ.data])
  const counts = useMemo(() => countByLevel(items), [items])
  const level = userLevel ?? defaultPlanLevel(counts)
  const f = useMemo(() => ({ ...filters, level }), [filters, level])
  const shown = useMemo(() => filterItems(items, f), [items, f])
  const page = paginate(shown, pages)
  const selected = items.find((i) => i.id === selId) ?? null
  const loading = plansQ.isLoading

  return (
    <div className="bib">
      <div className="bib-bar">
        <div className="bib-seg" role="group" aria-label="Nivel">
          {PLAN_LEVELS.map((l) => (
            <button key={l.key} type="button" aria-pressed={level === l.key} onClick={() => { setUserLevel(l.key); setPages(1) }}>
              {l.label}
              <b>{counts[l.key]}</b>
            </button>
          ))}
        </div>
        <div className="bib-seg bib-seg-end" role="group" aria-label="Vista">
          <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>Lista</button>
          <button type="button" aria-pressed={view === "tree"} onClick={() => setView("tree")}>Jerarquía</button>
        </div>
      </div>

      {loading ? (
        <div className="bib-list" aria-busy="true" aria-label="Cargando planes">
          {[0, 1, 2, 3].map((i) => <div key={i} className="bib-row"><Skeleton width="50%" height={16} /></div>)}
        </div>
      ) : plansQ.isError ? (
        <div className="bib-state" role="alert">
          No se pudieron cargar los planes.{" "}
          <Pill onClick={() => { void plansQ.refetch() }}>Reintentar</Pill>
        </div>
      ) : view === "list" ? (
        <div className={`bib-split${selected ? "" : " bib-split-solo"}`}>
          <div>
            <List items={page.shown} total={counts[level]} selId={selId} onSelect={setSelId} filtered={activeFilterCount(filters) > 0} teamId={teamId} />
            {page.hasMore && (
              <div className="bib-more"><Button variant="secondary" onClick={() => setPages((p) => p + 1)}>Cargar más ({shown.length - page.shown.length})</Button></div>
            )}
          </div>
          {selected && <Detail teamId={teamId} item={selected} onClose={() => setSelId(null)} />}
        </div>
      ) : (
        <Tree teamId={teamId} items={items} filters={filters} />
      )}
    </div>
  )
}

// ---------- Lista ----------

function List({ items, total, selId, onSelect, filtered, teamId }: { items: TemplateItem[]; total: number; selId: string | null; onSelect: (id: string) => void; filtered: boolean; teamId: string }) {
  if (items.length === 0) {
    return (
      <Card className="bib-empty">
        <h2 className="bib-h">{total === 0 ? "Aún no hay planes de este nivel" : "Sin resultados"}</h2>
        <p className="bib-p">
          {total === 0
            ? "Los planes son los mesociclos y semanas que guardas para reutilizar. Crea uno con el botón Crear."
            : filtered ? "Ningún plan cumple los filtros. Prueba quitar alguno." : ""}
        </p>
        {total === 0 && <Button href={`/teams/${teamId}/coach/constructor`} variant="secondary">Ir al constructor</Button>}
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
  // Requiere el flag endurance: si falla o no hay resistencia se muestra "sin curva", no un error.
  // Un plan de una semana se dibuja por días (lun–dom) en vez de un único punto.
  const q = trpc.plans.estimate.useQuery({ planId }, { staleTime: 60_000, retry: false })
  const days = curveDays(q.data?.weeks)
  return { values: days ?? curveMinutes(q.data?.weeks), byDay: days !== null, loading: q.isLoading }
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

function Detail({ teamId, item, onClose }: { teamId: string; item: TemplateItem; onClose: () => void }) {
  const utils = trpc.useUtils()
  const done = () => { void utils.plans.library.invalidate({ teamId }); void utils.routines.list.invalidate({ teamId }) }
  const pubPlan = trpc.plans.publish.useMutation({ onSuccess: done })
  const unpubPlan = trpc.plans.unpublish.useMutation({ onSuccess: done })
  const pubRoutine = trpc.routines.publish.useMutation({ onSuccess: done })
  const unpubRoutine = trpc.routines.unpublish.useMutation({ onSuccess: done })
  const [applying, setApplying] = useState(false)

  const isSession = item.level === "session"
  const mutation = isSession ? (item.published ? unpubRoutine : pubRoutine) : (item.published ? unpubPlan : pubPlan)
  const toggleMut = () => {
    if (isSession) (item.published ? unpubRoutine : pubRoutine).mutate({ id: item.id })
    else (item.published ? unpubPlan : pubPlan).mutate({ planId: item.id })
  }
  const levelLabel = LEVELS.find((l) => l.key === item.level)?.label

  return (
    <Card className="bib-detail" aria-label={`Detalle de ${item.name}`}>
      <div className="bib-detail-top">
        <p className="bib-eyebrow">{levelLabel}</p>
        <button type="button" className="bib-clear" onClick={onClose} aria-label="Cerrar detalle">Cerrar</button>
      </div>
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
  const { values, byDay, loading } = usePlanCurve(planId)
  return (
    <div className="bib-curve">
      <p className="bib-curve-h">{byDay ? "Carga diaria estimada (min)" : "Carga semanal estimada (min)"}</p>
      {loading ? <p className="bib-p" role="status">Calculando…</p> : values.some((v) => v > 0) ? (
        <>
          <Curve values={values} w={360} h={90} className="bib-big" />
          <div className="bib-curve-x" aria-hidden>{byDay ? WEEKDAYS.map((d) => <span key={d}>{d}</span>) : <><span>S1</span><span>S{values.length}</span></>}</div>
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
