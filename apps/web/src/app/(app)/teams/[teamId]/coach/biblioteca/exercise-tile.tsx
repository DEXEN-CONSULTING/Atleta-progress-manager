"use client"

// Tarjeta de ejercicio de la Biblioteca (vista Tarjetas): miniatura de YouTube arriba, nombre, metadatos y acciones.

import { VideoIcon } from "lucide-react"
import type { ReactNode } from "react"
import { coverGradient } from "./logic"

export function ExerciseTile({ name, youtubeVideoId, meta, badge, actions, onOpen }: {
  name: string
  youtubeVideoId: string | null
  /** Línea tenue bajo el nombre (patrón · músculo). */
  meta?: string
  badge?: string | null
  /** Botones de la esquina (guardar, editar…); no abren la ficha. */
  actions?: ReactNode
  onOpen: () => void
}) {
  return (
    <div className="bib-card bib-ex-card">
      <button type="button" className="bib-cover bib-ex-cover" style={{ background: coverGradient("strength") }} onClick={onOpen} aria-label={`Abrir ${name}`}>
        {youtubeVideoId
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={`https://i.ytimg.com/vi/${youtubeVideoId}/mqdefault.jpg`} alt="" loading="lazy" decoding="async" />
          : <VideoIcon width={28} height={28} aria-hidden />}
      </button>
      <div className="bib-card-body">
        <div className="bib-card-top">
          <button type="button" className="bib-card-title bib-ex-title" onClick={onOpen}>{name}</button>
          {actions && <div className="bib-ex-actions">{actions}</div>}
        </div>
        {meta && <small className="bib-card-meta">{meta}</small>}
        {badge && <span className="bib-badge bib-kind">{badge}</span>}
      </div>
    </div>
  )
}
