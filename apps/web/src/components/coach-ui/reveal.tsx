import type { CSSProperties, ElementType, ReactNode } from "react"

/**
 * Entrada de contenido: aparece con fundido y 6 px de subida, escalonada 40 ms por `index`.
 * Con `prefers-reduced-motion` no anima (ver coach-ui.css).
 */
export function Reveal({ as: Tag = "div", index = 0, children, className }: {
  as?: ElementType
  index?: number
  children: ReactNode
  className?: string
}) {
  return (
    <Tag className={`cu-reveal${className ? ` ${className}` : ""}`} style={{ "--i": index } as CSSProperties}>
      {children}
    </Tag>
  )
}
