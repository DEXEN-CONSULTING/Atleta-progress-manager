"use client"

// Pestaña "Planes" de la Biblioteca: lista (clic = abre el constructor del plan), jerarquía, curva de carga mini
// y acciones rápidas por fila (editar, duplicar, aplicar a atletas, publicar/despublicar). Semana/meso = training_plan.

import { Button, Card, Pill, Skeleton } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { MoreHorizontalIcon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import "./biblioteca.css"
import { AplicarDialog } from "../aplicar/aplicar-dialog"
import {
  activeFilterCount, countByLevel, defaultPlanLevel, paginate, curveMinutes, curvePoints, disciplineLabel,
  filterItems, formatMinutes, formatWeeks, phaseLabel, planToItem, pointsToPath, weekdayLabel,
  LEVELS, type Discipline, type Filters, type Level, type TemplateItem,
} from "./logic"

type View = "list" | "tree"
const PLAN_LEVELS = LEVELS.filter((l) => l.key !== "session")

export function PlanesTab({ teamId, filters, level: userLevel, onLevelChange: setUserLevel }: { teamId: string; filters: Filters; level: Level | null; onLevelChange: (l: Level) => void }) {
  const plansQ = trpc.plans.library.useQuery({ teamId })
  const [view, setView] = useState<View>("list")
  const [applyingId, setApplyingId] = useState<string | null>(null)
  const [pages, setPages] = useState(1)

  const items = useMemo<TemplateItem[]>(() => (plansQ.data?.plans ?? []).map(planToItem), [plansQ.data])
  const counts = useMemo(() => countByLevel(items), [items])
  const level = userLevel ?? defaultPlanLevel(counts)
  const f = useMemo(() => ({ ...filters, level }), [filters, level])
  const shown = useMemo(() => filterItems(items, f), [items, f])
  const page = paginate(shown, pages)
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
        <div>
          <List items={page.shown} total={counts[level]} onApply={setApplyingId} filtered={activeFilterCount(filters) > 0} teamId={teamId} />
          {page.hasMore && (
            <div className="bib-more"><Button variant="secondary" onClick={() => setPages((p) => p + 1)}>Cargar más ({shown.length - page.shown.length})</Button></div>
          )}
        </div>
      ) : (
        <Tree teamId={teamId} items={items} filters={filters} />
      )}
      {applyingId && <AplicarDialog teamId={teamId} planId={applyingId} onClose={() => setApplyingId(null)} />}
    </div>
  )
}

// ---------- Lista ----------

function List({ items, total, onApply, filtered, teamId }: { items: TemplateItem[]; total: number; onApply: (id: string) => void; filtered: boolean; teamId: string }) {
  if (items.length === 0) {
    return (
      <Card className="bib-empty">
        <h2 className="bib-h">{total === 0 ? "Aún no hay planes de este nivel" : "Sin resultados"}</h2>
        <p className="bib-p">
          {total === 0
            ? "Los planes son los mesociclos y semanas que guardas para reutilizar. Crea uno con el botón Nuevo plan."
            : filtered ? "Ningún plan cumple los filtros. Prueba quitar alguno." : ""}
        </p>
      </Card>
    )
  }
  return (
    <ul className="bib-list" aria-label="Planes">
      {items.map((it) => (
        <li key={it.id} className="bib-prow">
          <Link href={`/teams/${teamId}/coach/constructor/${it.id}`} className="bib-row">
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
          </Link>
          <PlanMenu teamId={teamId} item={it} onApply={() => onApply(it.id)} />
        </li>
      ))}
    </ul>
  )
}

/** Acciones rápidas de una fila de plan. */
function PlanMenu({ teamId, item, onApply }: { teamId: string; item: TemplateItem; onApply: () => void }) {
  const router = useRouter()
  const utils = trpc.useUtils()
  const done = () => { void utils.plans.library.invalidate({ teamId }) }
  const publish = trpc.plans.publish.useMutation({ onSuccess: done })
  const unpublish = trpc.plans.unpublish.useMutation({ onSuccess: done })
  const duplicate = trpc.plans.duplicate.useMutation({ onSuccess: done })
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
  const item_ = (label: string, fn: () => void) => (
    <button type="button" role="menuitem" onClick={() => { setOpen(false); fn() }}>{label}</button>
  )
  return (
    <div className="bib-menu" ref={ref}>
      <button type="button" className="bib-menu-btn" aria-label={`Acciones de ${item.name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MoreHorizontalIcon width={18} height={18} aria-hidden />
      </button>
      {open && (
        <div className="bib-menu-pop" role="menu">
          {item_("Editar", () => router.push(`/teams/${teamId}/coach/constructor/${item.id}`))}
          {item_("Duplicar", () => duplicate.mutate({ planId: item.id }))}
          {item_("Aplicar a atletas", onApply)}
          {item_(item.published ? "Despublicar" : "Publicar al equipo", () => (item.published ? unpublish : publish).mutate({ planId: item.id }))}
        </div>
      )}
    </div>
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
