"use client"

// Sección Plantillas publicadas de Ajustes (T2.4, V32/V43): lista de lo publicado al equipo (meso, semana, sesión),
// "quién la usa" (atletas con copia activa derivada; plans.usage / routines.usage) y despublicar con confirmación.
// Despublicar solo oculta la plantilla del equipo: lo ya asignado es copia y no cambia (V33).

import { Pill } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { useState } from "react"
import { type TemplateItem, planToItem, routineToItem } from "../../biblioteca/logic"
import { LEVEL_ONE, groupByLevel, publishedItems, unpublishWarning, usageLine, usageSummary } from "./logic"
import "./publicadas.css"

/** Plantillas publicadas del equipo (planes + rutinas). Lo comparten la sección y la tarjeta de estado. */
export function usePublished(teamId: string) {
  const plans = trpc.plans.library.useQuery({ teamId, published: true })
  const routines = trpc.routines.list.useQuery({ teamId, published: true })
  const items = publishedItems([
    ...(plans.data?.plans ?? []).map(planToItem),
    ...(routines.data ?? []).map((r) => routineToItem(r as Parameters<typeof routineToItem>[0])),
  ])
  return { items, isLoading: plans.isLoading || routines.isLoading, isError: plans.isError || routines.isError, refetch: () => { void plans.refetch(); void routines.refetch() } }
}

function UsageBox({ item }: { item: TemplateItem }) {
  const isSession = item.level === "session"
  const plan = trpc.plans.usage.useQuery({ planId: item.id }, { enabled: !isSession })
  const routine = trpc.routines.usage.useQuery({ id: item.id }, { enabled: isSession })
  const q = isSession ? routine : plan
  if (q.isLoading) return <p className="cu-pub-hint">Revisando quién la usa…</p>
  if (q.isError || !q.data) return <p className="cu-pub-err" role="alert">No se pudo leer quién la usa.</p>
  return (
    <div className="cu-pub-usage">
      <span>{usageSummary(q.data)}</span>
      {q.data.athletes.length > 0 && (
        <ul className="cu-pub-users">
          {q.data.athletes.map((a) => (
            <li key={a.athleteId}><span>{a.name}</span><span>{usageLine(a)}</span></li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ConfirmDialog({ item, onClose, onDone }: { item: TemplateItem; onClose: () => void; onDone: () => void }) {
  const isSession = item.level === "session"
  const plan = trpc.plans.usage.useQuery({ planId: item.id }, { enabled: !isSession })
  const routine = trpc.routines.usage.useQuery({ id: item.id }, { enabled: isSession })
  const usage = (isSession ? routine : plan).data
  const opts = { onSuccess: onDone }
  const unpubPlan = trpc.plans.unpublish.useMutation(opts)
  const unpubRoutine = trpc.routines.unpublish.useMutation(opts)
  const m = isSession ? unpubRoutine : unpubPlan
  const confirm = () => (isSession ? unpubRoutine.mutate({ id: item.id }) : unpubPlan.mutate({ planId: item.id }))
  return (
    <div className="cu-pub-backdrop">
      <div className="cu-pub-dialog" role="dialog" aria-modal="true" aria-labelledby="pub-dlg-t">
        <h3 className="cu-ajustes-h" id="pub-dlg-t">Despublicar plantilla</h3>
        <p className="cu-ajustes-p">{unpublishWarning(item.name, usage)}</p>
        {m.isError && <p className="cu-pub-err" role="alert">{m.error.message}</p>}
        <div className="cu-pub-actions">
          <Pill variant="cta" disabled={m.isPending} onClick={confirm}>{m.isPending ? "Despublicando…" : "Despublicar"}</Pill>
          <Pill disabled={m.isPending} onClick={onClose}>Cancelar</Pill>
        </div>
      </div>
    </div>
  )
}

export function PublicadasSection({ teamId }: { teamId: string }) {
  const utils = trpc.useUtils()
  const { items, isLoading, isError, refetch } = usePublished(teamId)
  const [open, setOpen] = useState<string | null>(null)
  const [target, setTarget] = useState<TemplateItem | null>(null)

  if (isLoading) return <p className="cu-ajustes-p">Cargando…</p>
  if (isError) {
    return (
      <>
        <h2 className="cu-ajustes-h">Plantillas publicadas</h2>
        <p className="cu-pub-err" role="alert">No se pudieron leer las plantillas publicadas.</p>
        <div><Pill onClick={refetch}>Reintentar</Pill></div>
      </>
    )
  }

  const onDone = () => {
    setTarget(null)
    setOpen(null)
    void utils.plans.library.invalidate({ teamId })
    void utils.routines.list.invalidate({ teamId })
  }

  return (
    <>
      <h2 className="cu-ajustes-h">Plantillas publicadas</h2>
      <p className="cu-ajustes-p">Lo que el equipo ve en la biblioteca. Despublicar no cambia lo ya asignado: cada atleta tiene su propia copia.</p>
      {items.length === 0 ? (
        <div className="cu-pub-item">
          <b>Aún no hay plantillas publicadas</b>
          <p className="cu-ajustes-p">Publica una desde la biblioteca para que todo el equipo pueda usarla.</p>
        </div>
      ) : (
        groupByLevel(items).map((g) => (
          <section key={g.level} className="cu-pub-group" aria-label={g.label}>
            <h3 className="cu-pub-h3">{g.label} ({g.items.length})</h3>
            <ul className="cu-pub-list">
              {g.items.map((it) => (
                <li key={`${it.level}-${it.id}`} className="cu-pub-item">
                  <div className="cu-pub-row">
                    <div>
                      <div className="cu-pub-name">{it.name}</div>
                      <div className="cu-pub-meta">{LEVEL_ONE[it.level]}{it.weeks ? ` · ${it.weeks} ${it.weeks === 1 ? "semana" : "semanas"}` : ""}</div>
                    </div>
                    <div className="cu-pub-actions">
                      <Pill onClick={() => setOpen(open === it.id ? null : it.id)}>{open === it.id ? "Ocultar uso" : "Quién la usa"}</Pill>
                      <Pill onClick={() => setTarget(it)}>Despublicar</Pill>
                    </div>
                  </div>
                  {open === it.id && <UsageBox item={it} />}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      {items.length > 0 && <p className="cu-pub-hint">"Quién la usa" cuenta atletas con sesiones pendientes (programadas o activas) derivadas de la plantilla; se rastrea por su origen.</p>}
      {target && <ConfirmDialog item={target} onClose={() => setTarget(null)} onDone={onDone} />}
    </>
  )
}
