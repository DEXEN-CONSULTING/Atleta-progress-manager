"use client"

// Barra de herramientas única de la Biblioteca (Entrenamientos, Planes, Ejercicios):
// [buscador] [filtros…] ····· [controles secundarios] [+ Nuevo …]. Solo cambia el contenido de cada ranura.

import { Button } from "@/components/coach-ui"
import { PlusIcon } from "lucide-react"
import type { ReactNode } from "react"
import "./biblioteca.css"

export type ToolbarSearch = { value: string; onChange: (v: string) => void; placeholder: string; label: string }

export function LibraryToolbar({ search, filters, trailing, action }: {
  search: ToolbarSearch
  /** FilterSelect / chips; las pestañas sin filtros pasan nada. */
  filters?: ReactNode
  /** Controles secundarios alineados a la derecha, antes del botón principal (p. ej. vista tarjetas/lista). */
  trailing?: ReactNode
  action: { label: string; onClick: () => void; pending?: boolean }
}) {
  return (
    <div className="bib-toolbar" role="toolbar" aria-label="Herramientas de la biblioteca">
      <input
        className="bib-search"
        type="search"
        placeholder={search.placeholder}
        aria-label={search.label}
        value={search.value}
        onChange={(e) => search.onChange(e.target.value)}
      />
      {filters}
      <span className="bib-toolbar-spacer" aria-hidden />
      {trailing}
      <Button className="bib-toolbar-cta" disabled={action.pending} onClick={action.onClick}>
        <PlusIcon width={16} height={16} aria-hidden /> {action.pending ? "Creando…" : action.label}
      </Button>
    </div>
  )
}
