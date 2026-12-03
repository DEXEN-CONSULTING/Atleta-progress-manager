import { ArrowRightIcon } from "lucide-react"
import Link from "next/link"
import type { ButtonHTMLAttributes, ReactNode } from "react"

export type PillVariant = "neutral" | "active" | "cta"

type Common = { variant?: PillVariant; children: ReactNode; className?: string }
type AsButton = Common & { href?: undefined } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">
type AsLink = Common & { href: string; onClick?: () => void; "aria-current"?: "page" }

/** Píldora interactiva. Neutra, activa (acento) o CTA negro con flecha. Con `href` es un enlace. */
export function Pill(props: AsButton | AsLink) {
  const { variant = "neutral", children, className } = props
  const cls = `cu-pill cu-pill-${variant}${className ? ` ${className}` : ""}`
  const inner = (
    <>
      {children}
      {variant === "cta" && <ArrowRightIcon aria-hidden />}
    </>
  )
  if (props.href !== undefined) {
    return (
      <Link href={props.href} className={cls} onClick={props.onClick} aria-current={props["aria-current"]}>
        {inner}
      </Link>
    )
  }
  const { variant: _v, children: _c, className: _cn, href: _h, ...rest } = props
  return (
    <button type="button" {...rest} className={cls} aria-pressed={variant === "active" ? true : rest["aria-pressed"]}>
      {inner}
    </button>
  )
}
