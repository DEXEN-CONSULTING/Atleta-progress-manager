"use client"

// Tarjeta de la vista Eventos: portada, nombre, fecha de inicio (rango si dura varios días), autor y etiquetas.

import { dateRangeLabel, eventTiming, tagLabel, visibilityLabel } from "@/lib/events"
import { CalendarDaysIcon, LockIcon, UsersIcon } from "lucide-react"
import { EventCover } from "./event-cover"
import type { EventSummary } from "./types"

const MAX_TAGS_SHOWN = 3

export function EventCard({ event, today, onOpen }: { event: EventSummary; today: string; onOpen: () => void }) {
  const shown = event.tags.slice(0, MAX_TAGS_SHOWN)
  const extra = event.tags.length - shown.length
  const when = dateRangeLabel(event.startDate, event.endDate, today)
  return (
    <button type="button" className="ev-card" onClick={onOpen} aria-label={`${event.name}, ${when}. Abrir detalle`}>
      <EventCover tags={event.tags} image={event.imageThumbDataUrl} />
      <span className="ev-card-body">
        <span className="ev-card-title">{event.name}</span>
        <span className="ev-card-date">
          <CalendarDaysIcon aria-hidden />
          <b>{when}</b>
          <span className="ev-card-timing">{eventTiming(event.startDate, event.endDate, today)}</span>
        </span>
        <span className="ev-card-author">
          Por <b>{event.authorName}</b> · {event.teamName}
        </span>
        <span className="ev-card-foot">
          {event.visibility !== "public" && <span className="ev-badge ev-badge-private"><LockIcon aria-hidden />{visibilityLabel(event.visibility)}</span>}
          {shown.map((t) => <span key={t} className="ev-badge">{tagLabel(t)}</span>)}
          {extra > 0 && <span className="ev-badge">+{extra}</span>}
          {event.enrolledCount > 0 && <span className="ev-enrolled" title="Atletas de tu equipo inscritos"><UsersIcon aria-hidden />{event.enrolledCount}</span>}
        </span>
      </span>
    </button>
  )
}
