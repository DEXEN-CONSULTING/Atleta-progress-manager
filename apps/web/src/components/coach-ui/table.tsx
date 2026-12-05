import type { ReactNode } from "react"

/** Tabla con líneas finas, encabezado fijo y tinte al pasar el cursor. Envuelve un `<table>` con thead/tbody normales. */
export function Table({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div className={`cu-table-wrap${className ? ` ${className}` : ""}`}>
      <table className="cu-table" aria-label={label}>{children}</table>
    </div>
  )
}
