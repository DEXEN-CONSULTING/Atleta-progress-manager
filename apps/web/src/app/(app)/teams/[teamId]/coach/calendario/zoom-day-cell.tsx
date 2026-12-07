"use client"

// Celda de un día: UN solo botón grande. Anillo segmentado (un arco por entrenamiento), fondo según el día, punto de
// comentario, RPE y "+" al pasar el cursor o enfocar cuando está vacío. Clic: acercar al día (o asignar si está vacío).

import { MessageSquareIcon, PlusIcon } from "lucide-react"
import { SegmentRing } from "./zoom-rings"
import { dayAriaLabel, daySummary, formatMinutes, weekdayShort, type WeekFlag, type ZoomSession } from "./zoom-logic"
import { addDays } from "@/lib/week"

export type CellSize = "lg" | "md"
const RING: Record<CellSize, [number, number]> = { lg: [92, 11], md: [44, 6] }

export function DayCell({ date, index, sessions, today, size, flag, onOpen, onAdd }: {
  date: string
  /** 0 = lunes … 6 = domingo (para el rótulo). */
  index: number
  sessions: readonly ZoomSession[]
  today: string
  size: CellSize
  flag?: WeekFlag
  onOpen: (date: string) => void
  onAdd: (date: string) => void
}) {
  const list = sessions.filter((s) => s.date === date)
  const sum = daySummary(sessions, date, today)
  const empty = list.length === 0
  const tone = empty ? "empty" : sum.tone
  const [ring, stroke] = RING[size]
  const label = dayAriaLabel(date, sessions, today) + (flag ? `. Competencia ${flag.priority}: ${flag.name}` : "")
  const foot = empty ? "Sin entrenamientos" : `${list.length} ${list.length === 1 ? "entrenamiento" : "entrenamientos"}${sum.minutes > 0 ? ` · ${formatMinutes(sum.minutes)}` : ""}`
  return (
    <button type="button" className="zm-dc" data-halo-day={date} data-size={size} data-tone={tone} data-today={sum.today} aria-label={label} onClick={() => (empty ? onAdd(date) : onOpen(date))}>
      <span className="zm-dc-top">
        <span className="zm-dc-n">{size === "lg" ? <><em>{weekdayShort(index)}</em> {Number(date.slice(8, 10))}</> : null}</span>
        <span className="zm-dc-corner" aria-hidden>
          {flag && <span className={`zm-flag zm-flag-${flag.priority}`}>{flag.priority}</span>}
          {sum.hasComment && <MessageSquareIcon className="zm-dc-cmt" />}
          {sum.rpe && size === "lg" ? <span className="zm-dc-rpe">{sum.rpe}</span> : null}
        </span>
      </span>
      <span className="zm-dc-ring">
        <SegmentRing sessions={list} size={ring} stroke={stroke} />
        <span className="zm-dc-center" aria-hidden>{Number(date.slice(8, 10))}</span>
      </span>
      {size === "lg" && <span className="zm-dc-foot" aria-hidden>{foot}</span>}
      {empty && <span className="zm-dc-plus" aria-hidden><PlusIcon /></span>}
    </button>
  )
}

export const weekDates = (week: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(week, i))
