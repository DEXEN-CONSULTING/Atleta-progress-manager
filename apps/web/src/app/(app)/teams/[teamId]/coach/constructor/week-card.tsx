"use client"

// Tarjeta de semana (reglas-ui §9.5) y resumen (§9.6): cabecera con enfoque en línea, estadísticas,
// ‹ › y WeekMenu; rejilla L–D de una sola superficie con columnas por día, tarjetas de sesión con borde
// de disciplina y "+ Añadir" al pie de cada columna.

import { Button, Card, MenuButton, type MenuEntry } from "@/components/coach-ui"
import { zoneColorVar, type ZoneCount } from "@/components/coach-ui/logic"
import { ZONE_COUNTS } from "@atleta/endurance"
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react"
import { useEffect, useRef, useState, type Ref } from "react"
import {
  DISCIPLINE_NAMES, WEEKDAYS, formatHM, formatLoad, sessionLoad, workoutsOfDay,
  type Discipline, type LoadUnit, type PlanWeek, type PlanWorkout, type WeekStats,
} from "./logic"
import type { LoadModel } from "@atleta/endurance"

const zoneVar = (count: number, z: number) => zoneColorVar((ZONE_COUNTS.includes(count as ZoneCount) ? count : 5) as ZoneCount, Math.min(z, count))
const discVar = (d: Discipline) => `var(--cu-${d})`

export function WeekCard({
  week, weeks, isMeso, current, stats, unit, model, empty, editable, headingRef,
  onFocusSave, onPrev, onNext, weekMenu, sessionMenu, onOpenSession, onAdd, onInsertFromLibrary,
}: {
  week: number
  weeks: number
  isMeso: boolean
  current: PlanWeek | undefined
  stats: WeekStats | undefined
  unit: LoadUnit
  model: LoadModel | null
  /** El plan entero no tiene sesiones. */
  empty: boolean
  editable: boolean
  headingRef: Ref<HTMLHeadingElement>
  onFocusSave: (focus: string) => void
  onPrev: () => void
  onNext: () => void
  weekMenu: MenuEntry[] | null
  sessionMenu: (weekday: number, w: PlanWorkout) => MenuEntry[]
  onOpenSession: (workoutId: string) => void
  onAdd: (weekday: number) => void
  onInsertFromLibrary: () => void
}) {
  return (
    <section className="cu-card-base cons-card" id="cons-week-card" role={isMeso ? "tabpanel" : undefined} aria-label={isMeso ? `Semana ${week}` : "Semana"}>
      <div className="cons-week-h">
        <h2 ref={headingRef} tabIndex={-1} className="cons-h2">{isMeso ? `Semana ${week}` : "Semana"}</h2>
        <WeekFocus key={week} focus={current?.focus ?? ""} disabled={!editable} onSave={onFocusSave} />
        {stats && (
          <p className="cons-wstats">
            <span><b>{stats.sessions}</b> {stats.sessions === 1 ? "sesión" : "sesiones"}</span>
            {stats.minutes > 0 && <span><b>{formatHM(stats.minutes)}</b></span>}
            {stats.value > 0 && unit === "eco" && <span><b>{Math.round(stats.value).toLocaleString("es-MX")}</b> ECO</span>}
          </p>
        )}
        <span className="cons-spacer" />
        {isMeso && weeks > 1 && (
          <span className="cons-wknav">
            <button type="button" className="cu-icon-btn" aria-label="Semana anterior" disabled={week <= 1} onClick={onPrev}><ChevronLeftIcon aria-hidden /></button>
            <button type="button" className="cu-icon-btn" aria-label="Semana siguiente" disabled={week >= weeks} onClick={onNext}><ChevronRightIcon aria-hidden /></button>
          </span>
        )}
        {weekMenu && <MenuButton label={isMeso ? `Opciones de la semana ${week}` : "Opciones de la semana"} items={weekMenu} />}
      </div>

      {empty && (
        <div className="cons-empty">
          <div>
            <b>{isMeso ? "Este mesociclo aún no tiene sesiones." : "Esta plantilla de semana aún no tiene sesiones."}</b>
            <p>Agrega la primera con <i>Añadir</i> en cualquier día{editable ? ", o trae una semana ya armada." : "."}</p>
          </div>
          {editable && <Button variant="secondary" className="cu-btn-sm" onClick={onInsertFromLibrary}>Insertar semana desde la biblioteca</Button>}
        </div>
      )}

      <div className="cons-days-scroll">
        <div className="cons-days">
          {WEEKDAYS.map((d) => {
            const list = workoutsOfDay(current, d.n)
            const total = list.reduce((a, s) => a + (s.estimate ? s.estimate.durationSeconds / 60 : 0), 0)
            const long = d.long.toLowerCase()
            return (
              <section key={d.n} className={`cons-day${empty ? " is-open" : ""}`} aria-label={d.long}>
                <header className="cons-day-h"><b>{d.long.slice(0, 3)}</b>{total > 0 && <span>{formatHM(total)}</span>}</header>
                {list.map((s) => (
                  <SessionCard key={s.workoutId} w={s} model={model} menu={editable ? sessionMenu(d.n, s) : null} onOpen={() => onOpenSession(s.workoutId)} />
                ))}
                {list.length === 0 && !empty && <p className="cons-rest">Descanso</p>}
                {editable && (
                  <button type="button" className="cons-add" aria-label={`Agregar sesión el ${long}`} onClick={() => onAdd(d.n)}>
                    <PlusIcon aria-hidden />Añadir
                  </button>
                )}
              </section>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function SessionCard({ w, model, menu, onOpen }: { w: PlanWorkout; model: LoadModel | null; menu: MenuEntry[] | null; onOpen: () => void }) {
  const disc = (w.discipline ?? "strength") as Discipline
  const l = sessionLoad(w, model)
  const minutes = w.estimate ? w.estimate.durationSeconds / 60 : null
  const approx = l.kind !== "none" && l.estimated ? " aprox." : ""
  const line =
    l.kind === "none" ? (disc === "strength" ? "Fuerza · sin carga" : DISCIPLINE_NAMES[disc])
      : l.kind === "eco" ? `${minutes ? `${formatHM(minutes)} · ` : ""}${formatLoad(l.value, "eco")}${approx}`
        : `${formatHM(l.value)}${approx}`
  const name = w.routineName ?? "Sin entrenamiento"
  return (
    <div className="cons-sess-wrap">
      <button type="button" className="cons-sess" style={{ borderTopColor: discVar(disc) }} onClick={onOpen}
        aria-label={`${DISCIPLINE_NAMES[disc]}: ${name}, ${line}`}>
        <b>{name}</b>
        <small>{line}</small>
      </button>
      {menu && <MenuButton label={`Opciones de «${name}»`} className="cu-icon-btn cons-more" items={menu} />}
    </div>
  )
}

function WeekFocus({ focus, disabled, onSave }: { focus: string; disabled: boolean; onSave: (focus: string) => void }) {
  const [text, setText] = useState(focus)
  useEffect(() => setText(focus), [focus])
  const skip = useRef(false)
  return (
    <input className="cons-focus" aria-label="Enfoque de la semana" placeholder={disabled ? "Sin enfoque" : "Añadir enfoque de la semana…"} value={text} maxLength={120} disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { if (skip.current) { skip.current = false; return } if (text.trim() !== focus.trim()) onSave(text) }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur()
        else if (e.key === "Escape") { skip.current = true; setText(focus); e.currentTarget.blur() }
      }} />
  )
}

export function WeekSummary({ stats, zoneCount }: { stats: WeekStats | undefined; zoneCount: number }) {
  if (!stats) return null
  const zoneTotal = stats.zoneMinutes.reduce((a, z) => a + z.minutes, 0)
  const maxDisc = Math.max(1, ...stats.byDiscipline.map((d) => d.minutes))
  return (
    <Card className="cons-card cons-summary" aria-label="Resumen de la semana">
      <div>
        <h3 className="cons-sec-h">Disciplinas</h3>
        {stats.byDiscipline.length === 0 ? <p className="cons-muted">Sin sesiones esta semana.</p> : (
          <ul className="cons-dl">
            {stats.byDiscipline.map((d) => (
              <li key={d.discipline}>
                <span className="cons-dot" style={{ background: discVar(d.discipline) }} aria-hidden />
                <span>{DISCIPLINE_NAMES[d.discipline]}</span>
                <span className="cons-dbar" aria-hidden><i style={{ width: `${(d.minutes / maxDisc) * 100}%`, background: discVar(d.discipline) }} /></span>
                <b>{d.minutes > 0 ? formatHM(d.minutes) : `${d.sessions} ses.`}</b>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <h3 className="cons-sec-h">Tiempo por zona</h3>
        {zoneTotal === 0 ? <p className="cons-muted">Sin zonas en la semana.</p> : (
          <>
            <div className="cons-zbar" role="img" aria-label={`Minutos por zona: ${stats.zoneMinutes.map((z) => `Z${z.zone} ${Math.round(z.minutes)} min`).join(", ")}`}>
              {stats.zoneMinutes.map((z) => (
                <span key={z.zone} style={{ flex: `${z.minutes} 1 0`, background: zoneVar(zoneCount, z.zone) }}>Z{z.zone}</span>
              ))}
            </div>
            <p className="cons-muted">{stats.zoneMinutes.map((z) => `Z${z.zone} ${formatHM(z.minutes)}`).join(" · ")}</p>
            <p className="cons-note">Rangos genéricos, sin zonas de un atleta.</p>
          </>
        )}
      </div>
    </Card>
  )
}
