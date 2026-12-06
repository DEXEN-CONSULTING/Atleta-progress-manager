"use client"

// Cajón para asignar un entrenamiento a uno o varios atletas en una fecha: rutina de la biblioteca del equipo
// (paginada, con búsqueda y filtro de disciplina), hora opcional y creación con `sessions.createMany`.

import { Button, FilterSelect, Skeleton } from "@/components/coach-ui"
import { formatEstimateInline } from "@/lib/endurance-format"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { CheckIcon, SearchIcon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { DISCIPLINE_NAME, dayTitle, filterAthletes, toggleId, type CalAthlete, type CalDiscipline } from "./logic"
import { Drawer } from "./modal"

export type AssignTarget = { date: string; athleteIds: string[]; multi: boolean }

export function AssignDrawer({ teamId, target, athletes, onClose, onSubmit }: {
  teamId: string
  target: AssignTarget
  athletes: CalAthlete[]
  onClose: () => void
  onSubmit: (p: { routineId: string; athleteIds: string[]; date: string; time: string | null }) => Promise<string | null>
}) {
  const endurance = useFeature("endurance")
  const [query, setQuery] = useState("")
  const [debounced, setDebounced] = useState("")
  const [discipline, setDiscipline] = useState<string | null>(null)
  const [routineId, setRoutineId] = useState<string | null>(null)
  const [time, setTime] = useState("")
  const [ids, setIds] = useState<string[]>(target.athleteIds)
  const [athleteQuery, setAthleteQuery] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250)
    return () => clearTimeout(t)
  }, [query])

  const q = trpc.routines.page.useInfiniteQuery(
    { teamId, limit: 30, query: debounced || undefined, disciplines: discipline ? [discipline as CalDiscipline] : undefined },
    { getNextPageParam: (last) => last.nextCursor ?? undefined, placeholderData: (prev) => prev },
  )
  const routines = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data])
  const names = athletes.filter((a) => ids.includes(a.athleteId)).map((a) => a.name)
  const can = routineId !== null && ids.length > 0 && !busy

  async function submit() {
    if (!routineId || ids.length === 0) return
    setBusy(true)
    setError(null)
    const err = await onSubmit({ routineId, athleteIds: ids, date: target.date, time: time || null })
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <Drawer
      title="Asignar entrenamiento"
      subtitle={<>{dayTitle(target.date)}{!target.multi && names[0] ? <> · {names[0]}</> : null}</>}
      onClose={onClose}
      footer={
        <>
          {error && <p className="cal-error" role="alert">{error}</p>}
          <div className="cal-foot-row">
            <Button variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button disabled={!can} onClick={() => void submit()}>{busy ? "Asignando…" : ids.length > 1 ? `Asignar a ${ids.length} atletas` : "Asignar"}</Button>
          </div>
        </>
      }
    >
      {target.multi && (
        <section className="cal-section" aria-label="Atletas">
          <h3 className="cal-h3">Atletas <span className="cal-muted">{ids.length} de {athletes.length}</span></h3>
          <div className="cal-row-tools">
            <label className="cal-search"><SearchIcon aria-hidden /><input type="search" placeholder="Buscar atleta" aria-label="Buscar atleta" value={athleteQuery} onChange={(e) => setAthleteQuery(e.target.value)} /></label>
            <button type="button" className="cal-link" onClick={() => setIds(ids.length === athletes.length ? [] : athletes.map((a) => a.athleteId))}>{ids.length === athletes.length ? "Ninguno" : "Todos"}</button>
          </div>
          <ul className="cal-pick-list">
            {filterAthletes(athletes, athleteQuery).map((a) => (
              <li key={a.athleteId}>
                <label className="cal-check">
                  <input type="checkbox" checked={ids.includes(a.athleteId)} onChange={() => setIds(toggleId(ids, a.athleteId))} />
                  <span className="cal-check-box" aria-hidden><CheckIcon /></span>
                  <span className="cal-clip">{a.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="cal-section" aria-label="Rutina">
        <h3 className="cal-h3">Rutina</h3>
        <div className="cal-row-tools">
          <label className="cal-search"><SearchIcon aria-hidden /><input data-autofocus type="search" placeholder="Buscar rutina" aria-label="Buscar rutina" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          {endurance && (
            <FilterSelect label="Disciplina" value={discipline} allLabel="Todas" onChange={setDiscipline}
              options={(Object.keys(DISCIPLINE_NAME) as CalDiscipline[]).map((d) => ({ value: d, label: DISCIPLINE_NAME[d] }))} />
          )}
        </div>
        {q.isLoading ? (
          <div className="cal-pick-list" aria-busy="true" aria-label="Cargando rutinas">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={52} />)}</div>
        ) : q.isError ? (
          <p className="cal-muted" role="alert">No se pudieron cargar las rutinas. <button type="button" className="cal-link" onClick={() => void q.refetch()}>Reintentar</button></p>
        ) : routines.length === 0 ? (
          <p className="cal-muted">{debounced || discipline ? "Ninguna rutina cumple la búsqueda." : "Aún no hay rutinas en la biblioteca del equipo."}</p>
        ) : (
          <ul className="cal-pick-list" role="radiogroup" aria-label="Rutinas">
            {routines.map((r) => {
              const d = (r.discipline ?? "strength") as CalDiscipline
              const est = formatEstimateInline(r.estimate)
              const on = routineId === r.id
              return (
                <li key={r.id}>
                  <button type="button" role="radio" aria-checked={on} className="cal-routine" data-on={on} style={{ "--d": `var(--cu-${d})` } as React.CSSProperties} onClick={() => setRoutineId(r.id)}>
                    <span className="cal-routine-bar" aria-hidden />
                    <span className="cal-routine-main"><b className="cal-clip">{r.name}</b><small>{[DISCIPLINE_NAME[d], r.category === "evaluation" ? "Evaluación" : null, est].filter(Boolean).join(" · ")}</small></span>
                    {on && <CheckIcon aria-hidden />}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {q.hasNextPage && <Button variant="secondary" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{q.isFetchingNextPage ? "Cargando…" : "Cargar más"}</Button>}
      </section>

      <section className="cal-section" aria-label="Hora">
        <label className="cal-field">
          <span className="cal-h3">Hora <span className="cal-muted">(opcional)</span></span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </section>
    </Drawer>
  )
}
