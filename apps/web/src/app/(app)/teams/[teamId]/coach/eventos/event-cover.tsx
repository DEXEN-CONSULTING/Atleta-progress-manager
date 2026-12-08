// Portada de un evento: su imagen si la tiene; si no, el degradado del deporte con sus emojis (igual que las rutinas
// con el icono de disciplina). Las combinaciones (triatlón…) llevan varios emojis y su propio color.

import { coverBackground, coverFor } from "@/lib/events"
import type { CSSProperties } from "react"

export function EventCover({ tags, image, className, alt = "" }: { tags: readonly string[]; image?: string | null; className?: string; alt?: string }) {
  const cover = coverFor(tags)
  const style: CSSProperties = { background: coverBackground(cover) }
  return (
    <div className={`ev-cover${className ? ` ${className}` : ""}`} style={style} data-image={!!image}>
      {image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={image} alt={alt} className="ev-cover-img" loading="lazy" decoding="async" />
        : <span className="ev-cover-emoji" data-many={cover.emojis.length > 4} aria-hidden>{cover.emojis}</span>}
    </div>
  )
}
