"use client"

// Detalle de un evento (hoja lateral): portada con la imagen de fondo, fechas, autor, descripción y la lista de
// atletas del equipo para inscribirlos (cada casilla inscribe o retira al instante). Editar y eliminar solo para el
// equipo que lo creó.

import { Button, Sheet, Skeleton, toast, useConfirm } from "@/components/coach-ui"
import { dateRangeLabel, describeEventError, eventLength, eventTiming, tagLabel, visibilityLabel } from "@/lib/events"
import { trpc } from "@/lib/trpc/client"
import { CalendarDaysIcon, CheckIcon, LockIcon, SearchIcon, UsersIcon } from "lucide-react"
import { useMemo, useState } from "react"
import { athleteChoices } from "../temporada/plantilla-logic"
import { EventCover } from "./event-cover"
import type { EventDetail } from "./types"
import "./eventos.css"

type Props = { teamId: string; eventId: string; today: string; onClose: () => void; onEdit: (e: EventDetail) => void; onDeleted: () => void }

export function EventDetailSheet({ teamId, eventId, today, onClose, onEdit, onDeleted }: Props) {
  const q = trpc.globalEvents.get.useQuery({ teamId, eventId })
  const e = q.data
  return (
    // El título del evento va sobre la portada: la cabecera de la hoja solo dice qué es
    <Sheet title={e?.name ?? "Evento"} heading={<h2 className="cu-sh-title">Evento</h2>} width={560} onClose={onClose}>
      {q.isLoading && <div className="ev-skel" aria-busy="true"><Skeleton width="100%" height={190} radius={16} /><Skeleton width="60%" height={18} /><Skeleton width="90%" height={14} /></div>}
      {q.isError && (
        <div className="ev-state" role="alert">
          <p>{describeEventError(q.error)}</p>
          <Button variant="secondary" onClick={() => { void q.refetch() }}>Reintentar</Button>
        </div>
      )}
      {e && <Body teamId={teamId} event={e} today={today} onEdit={() => onEdit(e)} onDeleted={onDeleted} />}
    </Sheet>
  )
}

function Body({ teamId, event, today, onEdit, onDeleted }: { teamId: string; event: EventDetail; today: string; onEdit: () => void; onDeleted: () => void }) {
  const utils = trpc.useUtils()
  const del = trpc.globalEvents.delete.useMutation()
  const { confirm, node: confirmNode } = useConfirm()
  const days = eventLength(event.startDate, event.endDate)

  const remove = async () => {
    const ok = await confirm({
      title: `¿Eliminar «${event.name}»?`,
      body: "Desaparece para todos los equipos y se quitan todas las inscripciones, también del calendario.",
      confirmLabel: "Eliminar evento",
    })
    if (!ok) return
    try {
      await del.mutateAsync({ teamId, eventId: event.id })
      await Promise.all([utils.globalEvents.list.invalidate(), utils.globalEvents.teamRange.invalidate()])
      toast(`«${event.name}» eliminado`)
      onDeleted()
    } catch (err) { toast(describeEventError(err), { tone: "error" }) }
  }

  return (
    <>
      <div className="ev-hero">
        <EventCover tags={event.tags} image={event.imageDataUrl} alt={event.name} className="ev-hero-cover" />
        <div className="ev-hero-shade" aria-hidden />
        <div className="ev-hero-text">
          <h3 className="ev-hero-title">{event.name}</h3>
          <p className="ev-hero-sub">{dateRangeLabel(event.startDate, event.endDate, today)}</p>
        </div>
      </div>

      <dl className="ev-meta">
        <div><dt><CalendarDaysIcon aria-hidden />Fechas</dt><dd>{dateRangeLabel(event.startDate, event.endDate, today)} · {days} {days === 1 ? "día" : "días"}<small>{eventTiming(event.startDate, event.endDate, today)}</small></dd></div>
        <div><dt><UsersIcon aria-hidden />Organiza</dt><dd>{event.authorName}<small>{event.teamName}</small></dd></div>
        <div><dt><LockIcon aria-hidden />Visible para</dt><dd>{visibilityLabel(event.visibility)}</dd></div>
      </dl>

      {event.tags.length > 0 && <ul className="ev-chips" aria-label="Etiquetas">{event.tags.map((t) => <li key={t}><span className="ev-badge">{tagLabel(t)}</span></li>)}</ul>}

      <section className="ev-sec" aria-labelledby="ev-d-desc">
        <h4 id="ev-d-desc" className="ev-sec-h">Descripción</h4>
        {event.description ? <p className="ev-desc">{event.description}</p> : <p className="ev-hint">Sin descripción.</p>}
      </section>

      <Enroll teamId={teamId} event={event} />

      {event.isOwnerTeam && (
        <div className="ev-owner">
          <Button variant="danger-ghost" disabled={del.isPending} onClick={() => void remove()}>Eliminar evento</Button>
          <Button variant="secondary" onClick={onEdit}>Editar</Button>
        </div>
      )}
      {confirmNode}
    </>
  )
}

function Enroll({ teamId, event }: { teamId: string; event: EventDetail }) {
  const utils = trpc.useUtils()
  const membersQ = trpc.teams.members.useQuery({ teamId })
  const enroll = trpc.globalEvents.enroll.useMutation()
  const unenroll = trpc.globalEvents.unenroll.useMutation()
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState<Set<string>>(new Set())

  const athletes = useMemo(() => athleteChoices(membersQ.data ?? []), [membersQ.data])
  const enrolled = useMemo(() => new Set(event.enrolledAthleteIds), [event.enrolledAthleteIds])
  const shown = useMemo(() => {
    const k = query.trim().toLowerCase()
    return k ? athletes.filter((a) => a.name.toLowerCase().includes(k)) : athletes
  }, [athletes, query])
  // En un evento para un solo atleta la inscripción va con el evento: solo se lista a ese atleta, sin casilla
  const solo = event.visibility === "athlete"
  const pool = solo ? shown.filter((a) => a.userId === event.athleteId) : shown

  const refresh = () => Promise.all([utils.globalEvents.get.invalidate({ teamId, eventId: event.id }), utils.globalEvents.list.invalidate(), utils.globalEvents.teamRange.invalidate()])
  const mark = (ids: string[], on: boolean) => setBusy((s) => { const n = new Set(s); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n })

  const change = async (ids: string[], enrollThem: boolean) => {
    if (ids.length === 0) return
    mark(ids, true)
    try {
      await (enrollThem ? enroll : unenroll).mutateAsync({ teamId, eventId: event.id, athleteIds: ids })
      await refresh()
    } catch (err) { toast(describeEventError(err), { tone: "error" }) }
    finally { mark(ids, false) }
  }

  const missing = pool.filter((a) => !enrolled.has(a.userId)).map((a) => a.userId)
  const total = solo ? 1 : athletes.length
  const count = solo ? 1 : athletes.filter((a) => enrolled.has(a.userId)).length

  return (
    <section className="ev-sec" aria-labelledby="ev-d-enroll">
      <div className="ev-sec-top">
        <h4 id="ev-d-enroll" className="ev-sec-h">Atletas inscritos <span className="ev-count">{count} de {total}</span></h4>
        {!solo && missing.length > 1 && <Button variant="ghost" onClick={() => void change(missing, true)}>Inscribir a todos</Button>}
      </div>
      {!solo && <p className="ev-hint">Inscribir a un atleta pone el evento en su calendario.</p>}
      {membersQ.isLoading && <Skeleton width="100%" height={44} />}
      {!membersQ.isLoading && athletes.length === 0 && <p className="ev-hint">Aún no hay atletas en tu equipo.</p>}
      {!solo && athletes.length > 8 && (
        <label className="ev-search">
          <SearchIcon aria-hidden />
          <input type="search" placeholder="Buscar atleta" aria-label="Buscar atleta" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      )}
      <ul className="ev-athletes">
        {pool.map((a) => {
          const on = enrolled.has(a.userId)
          const working = busy.has(a.userId)
          return (
            <li key={a.userId}>
              <label className="ev-ath" data-on={on} data-busy={working}>
                <input type="checkbox" checked={on} disabled={working || solo} onChange={() => void change([a.userId], !on)} />
                <span className="ev-ath-box" aria-hidden><CheckIcon /></span>
                <span className="ev-ath-name">{a.name}</span>
                <span className="ev-ath-state">{solo ? "Del evento" : on ? "Inscrito" : "Inscribir"}</span>
              </label>
            </li>
          )
        })}
        {!membersQ.isLoading && athletes.length > 0 && pool.length === 0 && <li className="ev-hint">Ningún atleta coincide.</li>}
      </ul>
    </section>
  )
}
