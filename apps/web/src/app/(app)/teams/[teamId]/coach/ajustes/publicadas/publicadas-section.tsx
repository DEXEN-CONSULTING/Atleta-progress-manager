"use client"

// Sección Plantillas publicadas de Ajustes (T2.4, V32/V43): lista de lo publicado al equipo (meso, semana, sesión),
// "quién la usa" (atletas con copia activa derivada; plans.usage / routines.usage) y despublicar con confirmación.
// Despublicar solo oculta la plantilla del equipo: lo ya asignado es copia y no cambia (V33).

import { Pill, toast, useConfirm } from "@/components/coach-ui"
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
        <ul className="cu-pub-users" data-stagger>
          {q.data.athletes.map((a) => (
            <li key={a.athleteId}><span>{a.name}</span><span>{usageLine(a)}</span></li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function PublicadasSection({ teamId }: { teamId: string }) {
  const utils = trpc.useUtils()
  const { items, isLoading, isError, refetch } = usePublished(teamId)
  const [open, setOpen] = useState<string | null>(null)
  const { confirm, node: confirmNode } = useConfirm()
  const unpubPlan = trpc.plans.unpublish.useMutation()
  const unpubRoutine = trpc.routines.unpublish.useMutation()
  const pubPlan = trpc.plans.publish.useMutation()
  const pubRoutine = trpc.routines.publish.useMutation()
  const refresh = () => { void utils.plans.library.invalidate({ teamId }); void utils.routines.list.invalidate({ teamId }) }
  const unpublish = async (it: TemplateItem) => {
    const isSession = it.level === "session"
    const usage = await (isSession ? utils.routines.usage.fetch({ id: it.id }) : utils.plans.usage.fetch({ planId: it.id })).catch(() => null)
    const ok = await confirm({
      title: `¿Despublicar «${it.name}»?`,
      body: unpublishWarning(it.name, usage),
      confirmLabel: "Despublicar",
      tone: "primary",
    })
    if (!ok) return
    try {
      if (isSession) await unpubRoutine.mutateAsync({ id: it.id }); else await unpubPlan.mutateAsync({ planId: it.id })
      setOpen(null)
      refresh()
      toast(`«${it.name}» despublicada`, { action: { label: "Deshacer", onClick: () => {
        const p = isSession ? pubRoutine.mutateAsync({ id: it.id }) : pubPlan.mutateAsync({ planId: it.id })
        void p.then(refresh).catch(() => toast("No se pudo deshacer", { tone: "error" }))
      } } })
    } catch { toast("No se pudo despublicar", { tone: "error" }) }
  }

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
            <ul className="cu-pub-list" data-stagger>
              {g.items.map((it) => (
                <li key={`${it.level}-${it.id}`} className="cu-pub-item">
                  <div className="cu-pub-row">
                    <div>
                      <div className="cu-pub-name">{it.name}</div>
                      <div className="cu-pub-meta">{LEVEL_ONE[it.level]}{it.weeks ? ` · ${it.weeks} ${it.weeks === 1 ? "semana" : "semanas"}` : ""}</div>
                    </div>
                    <div className="cu-pub-actions">
                      <Pill onClick={() => setOpen(open === it.id ? null : it.id)}>{open === it.id ? "Ocultar uso" : "Quién la usa"}</Pill>
                      <Pill onClick={() => void unpublish(it)}>Despublicar</Pill>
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
      {confirmNode}
    </>
  )
}
