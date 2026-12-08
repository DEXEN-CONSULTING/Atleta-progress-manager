// Portada de un evento: su imagen si la tiene; si no, el degradado del deporte con sus iconos (igual que las rutinas
// con el icono de disciplina). Las combinaciones (triatlón…) llevan varios iconos y su propio color.

import { DisciplineIcon, EventFlagIcon } from "@/components/discipline-icon"
import { coverBackground, coverFor } from "@/lib/events"
import type { CSSProperties } from "react"

export function EventCover({ tags, image, className, alt = "" }: { tags: readonly string[]; image?: string | null; className?: string; alt?: string }) {
  const cover = coverFor(tags)
  const style: CSSProperties = { background: coverBackground(cover) }
  const many = cover.sports.length > 1
  return (
    <div className={`ev-cover${className ? ` ${className}` : ""}`} style={style} data-image={!!image}>
      {image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={image} alt={alt} className="ev-cover-img" loading="lazy" decoding="async" />
        : (
          <span className="ev-cover-icons" aria-hidden>
            {cover.sports.length > 0
              ? cover.sports.map((s) => <DisciplineIcon key={s} d={s} size={many ? 40 : 60} />)
              : <EventFlagIcon size={60} />}
          </span>
        )}
    </div>
  )
}
