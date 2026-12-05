import Link from "next/link"
import type { ButtonHTMLAttributes, ReactNode } from "react"

export type ButtonVariant = "primary" | "secondary" | "ghost"

type Common = { variant?: ButtonVariant; children: ReactNode; className?: string }
type AsButton = Common & { href?: undefined } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">
type AsLink = Common & { href: string; onClick?: () => void }

/** Botón rectangular (radio 10 px): primario = relleno de acento, secundario = borde, ghost = sin marco. */
export function Button(props: AsButton | AsLink) {
  const { variant = "primary", children, className } = props
  const cls = `cu-btn cu-btn-${variant}${className ? ` ${className}` : ""}`
  if (props.href !== undefined) {
    return <Link href={props.href} className={cls} onClick={props.onClick}>{children}</Link>
  }
  const { variant: _v, children: _c, className: _cn, href: _h, ...rest } = props
  return <button type="button" {...rest} className={cls}>{children}</button>
}
