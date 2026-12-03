import type { ElementType, ReactNode } from "react"

/** Tarjeta blanca (radio 24 px, sin sombra). */
export function Card({ as: Tag = "section", children, className, ...rest }: {
  as?: ElementType
  children: ReactNode
  className?: string
  "aria-label"?: string
  "aria-labelledby"?: string
}) {
  return (
    <Tag className={`cu-card-base${className ? ` ${className}` : ""}`} {...rest}>
      {children}
    </Tag>
  )
}
