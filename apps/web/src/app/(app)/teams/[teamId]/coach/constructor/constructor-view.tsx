"use client"

// Constructor de plantillas (T3.3, V19–V24): curva de carga diaria arriba, tira de semanas, la semana L–D en grande,
// resumen de carga y panel lateral para editar la sesión. La carga solo informa (V21). Cada cambio se guarda al instante
// con `plans.update` (concurrencia optimista con `updatedAt`).

import { Button, Card, Reveal, Skeleton } from "@/components/coach-ui"
import { zoneColorVar, type ZoneCount } from "@/components/coach-ui/logic"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { DEFAULT_ZONE_COUNT, ZONE_COUNTS, type LoadModel } from "@atleta/endurance"
import { PlusIcon } from "lucide-react"
import { useEffect, useMemo, useState, type CSSProperties } from "react"
import "./constructor.css"
import { AplicarDialog } from "../aplicar/aplicar-dialog"
import { AddPanel, SessionPanel } from "./session-panel"
import {
  DISCIPLINE_NAMES, WEEKDAYS, addWorkoutInput, allWorkouts, canAddWeek, chartGeometry, dayPoints, describeError, findWorkout, formatLoad, formatMinutes,
  isEmptyPlan, loadUnit, moveWorkoutInput, removeWorkoutInput, sessionLoad, unitLabel, weekFocusInput, weekStats, workoutsOfDay, weekdayLong,
  type Discipline, type PlanWeek,
} from "./logic"

type Panel = { kind: "session"; workoutId: string } | { kind: "add"; week: number; weekday: number } | null

const zoneVar = (count: number, z: number) => zoneColorVar((ZONE_COUNTS.includes(count as ZoneCount) ? count : 5) as ZoneCount, Math.min(z, count))

export function ConstructorView({ teamId, planId }: { teamId: string; planId: string }) {
  const endurance = useFeature("endurance")
  const utils = trpc.useUtils()
  const planQ = trpc.plans.get.useQuery({ planId }, { retry: false })
  const modelQ = trpc.loadModel.get.useQuery({ teamId }, { enabled: endurance, retry: false })
  const update = trpc.plans.update.useMutation({ onSuccess: () => utils.plans.get.invalidate({ planId }) })

  const [week, setWeek] = useState(1)
  const [panel, setPanel] = useState<Panel>(null)
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)

  const plan = planQ.data
  const model = (modelQ.data?.model ?? null) as LoadModel | null
  const zoneCount = model?.zoneCount ?? DEFAULT_ZONE_COUNT
  const schedule = useMemo(() => (plan?.schedule ?? []) as unknown as PlanWeek[], [plan])
  const weeks = plan?.weeks ?? 0
  const unit = loadUnit(model)

  useEffect(() => { if (weeks > 0 && week > weeks) setWeek(weeks) }, [weeks, week])
  // Modo enfoque (V24): con el panel abierto la barra lateral se encoge (ver constructor.css)

  const points = useMemo(() => dayPoints(schedule, weeks, model), [schedule, weeks, model])
  const stats = useMemo(() => Array.from({ length: weeks }, (_, i) => weekStats(schedule.find((w) => w.week === i + 1), i + 1, model)), [schedule, weeks, model])
  const current = schedule.find((w) => w.week === week)

  // Aplica un cambio al plan; devuelve true si se guardó
  const apply = async (patch: Parameters<typeof update.mutateAsync>[0] extends infer T ? Omit<Extract<T, object>, "planId" | "expectedUpdatedAt"> : never): Promise<boolean> => {
    if (!plan) return false
    setError(null)
    try {
      await update.mutateAsync({ planId, expectedUpdatedAt: plan.updatedAt, ...patch } as never)
      return true
    } catch (e) {
      setError(describeError(e).message)
      return false
    }
  }

  if (planQ.isLoading) return <ConstructorSkeleton />
  if (planQ.isError || !plan) {
    const e = describeError(planQ.error)
    return (
      <div className="cons-state" role="alert">
        {e.code === "NOT_FOUND" || e.code === "FORBIDDEN" ? e.message : "No se pudo cargar el plan."}{" "}
        {e.code !== "NOT_FOUND" && <Button variant="secondary" onClick={() => void planQ.refetch()}>Reintentar</Button>}
        <Button variant="secondary" href={`/teams/${teamId}/coach/biblioteca`}>Volver a la biblioteca</Button>
      </div>
    )
  }

  const selected = panel?.kind === "session" ? findWorkout(schedule, panel.workoutId) : null
  const busy = update.isPending

  return (
    <div className="cons">
      <div className="cons-bar">
        <Button variant="ghost" href={`/teams/${teamId}/coach/biblioteca`}>← Biblioteca</Button>
        <PlanName key={plan.updatedAt + plan.name} name={plan.name} disabled={busy} onSave={(name) => void apply({ name })} />
        <span className="cons-muted">{weeks} {weeks === 1 ? "semana" : "semanas"}{busy ? " · Guardando…" : ""}</span>
        <Button onClick={() => setApplying(true)}>Aplicar a atletas</Button>
        {applying && <AplicarDialog teamId={teamId} planId={planId} onClose={() => setApplying(false)} />}
      </div>

      <p className="cons-desktop-note" role="note">Edita desde escritorio: en el móvil el constructor es solo de consulta.</p>

      {error && (
        <div className="cons-err cons-banner" role="alert">
          {error}{" "}
          <Button variant="secondary" onClick={() => { setError(null); void planQ.refetch() }}>Recargar plan</Button>
        </div>
      )}

      <div className={`cons-main${panel ? " has-panel" : ""}`}>
        <div className="cons-col">
          <Reveal index={0}><Card className="cons-card" aria-label="Curva de carga diaria">
            <div className="cons-card-head">
              <h2 className="cons-h2">Carga diaria</h2>
              <span className="cons-muted">{unit === "eco" ? "ECOs por día" : "Minutos por día (sin modelo de ECOs)"} · línea: media de 7 días</span>
            </div>
            <LoadCurve points={points} week={week} weeks={weeks} unit={unit} onPick={setWeek} />
          </Card></Reveal>

          <Reveal index={1}><div className="cons-strip" role="group" aria-label="Semanas">
            {stats.map((s) => (
              <button key={s.week} type="button" className="cons-weekbtn" aria-pressed={s.week === week} onClick={() => setWeek(s.week)}>
                <b>S{s.week}</b>
                <span>{s.value > 0 ? formatLoad(s.value, unit) : "—"}</span>
                <small>{s.minutes > 0 ? formatMinutes(s.minutes) : "0 min"} · {s.sessions} ses.</small>
              </button>
            ))}
            {canAddWeek(weeks) && (
              <button type="button" className="cons-weekbtn cons-weekadd" disabled={busy} aria-label="Agregar semana" onClick={() => void apply({ weeks: weeks + 1 }).then((ok) => ok && setWeek(weeks + 1))}>
                <PlusIcon aria-hidden />
              </button>
            )}
          </div></Reveal>

          <Reveal index={2}><Card className="cons-card" aria-label={`Semana ${week}`}>
            <div className="cons-card-head">
              <h2 className="cons-h2">Semana {week}</h2>
              <WeekFocus key={`${week}-${plan.updatedAt}`} focus={current?.focus ?? ""} disabled={busy} onSave={(f) => void apply(weekFocusInput(week, f))} />
            </div>
            {isEmptyPlan(schedule) && (
              <p className="cons-muted">Este plan aún no tiene sesiones. Agrega la primera con el + de cualquier día.</p>
            )}
            <div className="cons-days">
              {WEEKDAYS.map((d) => {
                const list = workoutsOfDay(current, d.n)
                return (
                  <section key={d.n} className="cons-day" aria-label={d.long}>
                    <header><b>{d.short}</b><span>{d.long}</span></header>
                    <ul>
                      {list.map((s) => {
                        const l = sessionLoad(s, model)
                        const disc = (s.discipline ?? "strength") as Discipline
                        return (
                          <li key={s.workoutId}>
                            <button type="button" className="cons-sess" aria-current={panel?.kind === "session" && panel.workoutId === s.workoutId ? "true" : undefined}
                              onClick={() => setPanel({ kind: "session", workoutId: s.workoutId })}>
                              <span className={`cons-dot cons-d-${disc}`} role="img" aria-label={DISCIPLINE_NAMES[disc]} />
                              <span className="cons-sess-main">
                                <b>{s.routineName ?? "Sin rutina"}</b>
                                <small>{l.kind === "none" ? DISCIPLINE_NAMES[disc] : l.kind === "eco" ? `${formatLoad(l.value, "eco")}${l.estimated ? " aprox." : ""}` : `${formatMinutes(l.value)}${l.estimated ? " aprox." : ""}`}</small>
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                    <button type="button" className="cons-add" aria-label={`Agregar sesión el ${d.long.toLowerCase()}`} disabled={busy} onClick={() => setPanel({ kind: "add", week, weekday: d.n })}>
                      <PlusIcon aria-hidden />
                    </button>
                  </section>
                )
              })}
            </div>
          </Card></Reveal>

          <Reveal index={3}><WeekSummary stats={stats[week - 1]} unit={unit} zoneCount={zoneCount} hasModel={unit === "eco"} /></Reveal>
        </div>

        {panel?.kind === "session" && selected && (
          <SessionPanel
            key={selected.workout.workoutId}
            teamId={teamId}
            schedule={schedule}
            weeks={weeks}
            at={selected}
            model={model}
            zoneCount={zoneCount}
            busy={busy}
            onClose={() => setPanel(null)}
            onMove={async (to) => {
              const input = moveWorkoutInput(selected, to)
              if (input && (await apply(input))) { setWeek(to.week); setPanel(null) }
            }}
            onRemove={async () => { if (await apply(removeWorkoutInput(selected.workout.workoutId))) setPanel(null) }}
          />
        )}
        {panel?.kind === "session" && !selected && (
          <Card className="cons-panel" aria-label="Sesión">
            <p className="cons-muted">Esta sesión ya no está en el plan.</p>
            <Button variant="secondary" onClick={() => setPanel(null)}>Cerrar</Button>
          </Card>
        )}
        {panel?.kind === "add" && (
          <AddPanel
            teamId={teamId}
            week={panel.week}
            weekday={panel.weekday}
            busy={busy}
            onClose={() => setPanel(null)}
            onPick={async (routineId) => {
              const ok = await apply(addWorkoutInput(panel.week, panel.weekday, routineId))
              if (!ok) return
              // Abre la sesión recién agregada (la última del día) para editarla
              const fresh = await utils.plans.get.fetch({ planId })
              const day = (fresh.schedule as unknown as PlanWeek[]).find((w) => w.week === panel.week)
              const added = workoutsOfDay(day, panel.weekday).filter((s) => s.routineId === routineId).pop()
              setPanel(added ? { kind: "session", workoutId: added.workoutId } : null)
            }}
          />
        )}
      </div>
    </div>
  )
}

// ---------- Piezas ----------

function ConstructorSkeleton() {
  return (
    <div className="cons" role="status" aria-busy="true" aria-label="Cargando plan">
      <div className="cons-bar"><Skeleton width={110} height={38} radius={10} /><Skeleton width={260} height={36} radius={10} /></div>
      <Card className="cons-card"><Skeleton width={140} height={22} /><Skeleton height={120} radius={10} /></Card>
      <div className="cons-strip">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} width={112} height={64} radius={10} />)}</div>
      <Card className="cons-card"><Skeleton width={120} height={22} /><div className="cons-days">{Array.from({ length: 7 }, (_, i) => <Skeleton key={i} height={150} radius={10} />)}</div></Card>
    </div>
  )
}

function PlanName({ name, disabled, onSave }: { name: string; disabled: boolean; onSave: (name: string) => void }) {
  const [text, setText] = useState(name)
  const commit = () => { const t = text.trim(); if (t && t !== name) onSave(t); else setText(name) }
  return (
    <input className="cons-name" aria-label="Nombre del plan" value={text} maxLength={120} disabled={disabled}
      onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur() }} />
  )
}

function WeekFocus({ focus, disabled, onSave }: { focus: string; disabled: boolean; onSave: (focus: string) => void }) {
  const [text, setText] = useState(focus)
  return (
    <input className="cons-focus" aria-label="Enfoque de la semana" placeholder="Enfoque de la semana (opcional)" value={text} maxLength={120} disabled={disabled}
      onChange={(e) => setText(e.target.value)} onBlur={() => { if (text.trim() !== focus.trim()) onSave(text) }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur() }} />
  )
}

function LoadCurve({ points, week, weeks, unit, onPick }: { points: ReturnType<typeof dayPoints>; week: number; weeks: number; unit: "eco" | "min"; onPick: (w: number) => void }) {
  const W = Math.max(weeks * 70, 280)
  const H = 120
  const g = chartGeometry(points, W, H)
  const hasLoad = points.some((p) => p.value > 0)
  return (
    <div className="cons-curve">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="group" aria-label="Carga diaria por semana">
        {Array.from({ length: weeks }, (_, i) => (
          <g key={i} role="button" tabIndex={0} aria-label={`Ir a la semana ${i + 1}`} aria-pressed={i + 1 === week} className="cons-curve-week"
            onClick={() => onPick(i + 1)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(i + 1) } }}>
            <rect x={i * g.weekWidth} y={0} width={g.weekWidth} height={H} className={i + 1 === week ? "is-sel" : ""} />
          </g>
        ))}
        {g.bars.map((b) => {
          const p = points[b.index]!
          return b.h > 0 ? (
            <rect key={b.index} x={b.x} y={b.y} width={b.w} height={b.h} rx={1.5} className={`cu-bar ${p.week === week ? "cons-bar-sel" : "cons-bar-off"}`} style={{ "--i": Math.min(Math.floor(b.index / 7), 24) } as CSSProperties} pointerEvents="none">
              <title>{`S${p.week} ${weekdayLong(p.weekday)}: ${formatLoad(p.value, unit)}`}</title>
            </rect>
          ) : null
        })}
        {hasLoad && <path d={g.avgPath} className="cons-avg" fill="none" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
      </svg>
      {!hasLoad && <p className="cons-muted cons-curve-empty">Sin carga estimada todavía: aparece al agregar sesiones de resistencia con duración.</p>}
      <div className="cons-curve-x" aria-hidden>
        {Array.from({ length: weeks }, (_, i) => <span key={i} style={{ width: `${100 / weeks}%` }}>S{i + 1}</span>)}
      </div>
    </div>
  )
}

function WeekSummary({ stats, unit, zoneCount, hasModel }: { stats: ReturnType<typeof weekStats> | undefined; unit: "eco" | "min"; zoneCount: number; hasModel: boolean }) {
  if (!stats) return null
  const zoneTotal = stats.zoneMinutes.reduce((a, z) => a + z.minutes, 0)
  return (
    <Card className="cons-card cons-summary" aria-label="Resumen de la semana">
      <div>
        <p className="cons-eyebrow">Carga de la semana {stats.week}</p>
        <p className="cons-hero cu-num">{stats.value > 0 ? Math.round(stats.value).toLocaleString("es-MX") : "—"}<small> {unitLabel(unit)}</small></p>
        <p className="cons-muted">{stats.minutes > 0 ? formatMinutes(stats.minutes) : "Sin tiempo estimado"} · {stats.sessions} {stats.sessions === 1 ? "sesión" : "sesiones"}</p>
        {!hasModel && <p className="cons-note">Sin modelo de ECOs: se muestran minutos. El equipo lo captura en Ajustes › Carga.</p>}
        {stats.withoutLoad > 0 && <p className="cons-note">{stats.withoutLoad} {stats.withoutLoad === 1 ? "sesión no suma" : "sesiones no suman"} carga (fuerza o sin pasos).</p>}
      </div>
      <div>
        <p className="cons-eyebrow">Disciplinas</p>
        {stats.byDiscipline.length === 0 ? <p className="cons-muted">—</p> : (
          <ul className="cons-disc">
            {stats.byDiscipline.map((d) => (
              <li key={d.discipline}><span className={`cons-dot cons-d-${d.discipline}`} aria-hidden />{DISCIPLINE_NAMES[d.discipline]}<b>{d.minutes > 0 ? formatMinutes(d.minutes) : `${d.sessions} ses.`}</b></li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="cons-eyebrow">Zonas</p>
        {zoneTotal === 0 ? <p className="cons-muted">Sin zonas en la semana.</p> : (
          <>
            <div className="cons-zbar" role="img" aria-label={`Minutos por zona: ${stats.zoneMinutes.map((z) => `Z${z.zone} ${Math.round(z.minutes)} min`).join(", ")}`}>
              {stats.zoneMinutes.map((z) => (
                <span key={z.zone} style={{ flex: `${z.minutes} 1 0`, background: zoneVar(zoneCount, z.zone) }} title={`Z${z.zone}: ${Math.round(z.minutes)} min`}>Z{z.zone}</span>
              ))}
            </div>
            <p className="cons-muted">Rangos genéricos, sin zonas de un atleta.</p>
          </>
        )}
      </div>
    </Card>
  )
}
