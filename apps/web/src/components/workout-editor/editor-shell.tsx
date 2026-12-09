"use client"

// Esqueleto del editor a pantalla completa (docs/diseno/editor-entrenamientos.md §2.0.2). Sin el riel del portal, el
// catálogo es la barra lateral izquierda: 312 px abierta, 56 px plegada, con una fila superior con Salir y el botón de
// plegar/desplegar (Ctrl/⌘+B). La rejilla reacomoda el contenido (312px → 56px, 200 ms): el catálogo nunca se
// superpone al flujo. Estado en `localStorage` (catalog-state.ts), leído antes del primer pintado. Bajo 1024 px no hay
// barra: el catálogo es la hoja y Salir va al inicio del encabezado.

import { ArrowLeftIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, PlusIcon } from "lucide-react"
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react"
import { CatalogResizer } from "./catalog-resizer"
import { getCatalogServerSnapshot, getCatalogSnapshot, setCatalogState, subscribeCatalog, toggledCatalogState, type CatalogState } from "./catalog-state"

export const DESKTOP_QUERY = "(min-width: 1024px)"
const isDesktop = () => typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches

export function useCatalogState(): CatalogState {
  return useSyncExternalStore(subscribeCatalog, getCatalogSnapshot, getCatalogServerSnapshot)
}

/**
 * Despliega el catálogo y enfoca su búsqueda (los "+" del flujo y el estado vacío). Bajo 1024 px no hay barra:
 * abre la hoja con `openSheet`.
 */
export function useRevealCatalog(searchRef: RefObject<HTMLInputElement | null>, openSheet: () => void) {
  const state = useCatalogState()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (tick === 0 || state !== "open") return
    const t = setTimeout(() => searchRef.current?.focus(), 0)
    return () => clearTimeout(t)
  }, [tick, state, searchRef])
  return useCallback(() => {
    if (isDesktop()) { setCatalogState("open"); setTick((n) => n + 1) } else openSheet()
  }, [openSheet])
}

export function ExitButton({ onExit, className }: { onExit: () => void; className?: string }) {
  return (
    <button type="button" className={className ?? "we-iconbtn"} aria-label="Salir del editor" title="Salir del editor" data-tour="editor-exit" onClick={onExit}>
      <ArrowLeftIcon aria-hidden />
    </button>
  )
}

export function EditorShell({ label, catalog, header, children, onExit, readOnly, onReveal, fab }: {
  /** Nombre accesible del catálogo ("Catálogo de ejercicios" / "Catálogo de piezas"). */
  label: string
  catalog: ReactNode
  header: ReactNode
  children: ReactNode
  onExit?: () => void
  readOnly: boolean
  /** "+" de la franja plegada: despliega el catálogo y enfoca la búsqueda. */
  onReveal: () => void
  /** Botón flotante de la hoja (bajo 1024 px). */
  fab?: ReactNode
}) {
  const state = useCatalogState()
  const open = state === "open"
  const toggle = useCallback(() => setCatalogState(toggledCatalogState(getCatalogSnapshot())), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "b" && isDesktop()) { e.preventDefault(); toggle() }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [toggle])

  const toggleLabel = open ? "Ocultar catálogo" : "Mostrar catálogo"
  return (
    <div className="we-root" data-catalog={state}>
      <aside id="we-catalog" className="we-catalog" aria-label={label} data-tour="editor-add" data-state={state}
        onClick={(e) => { if (!open && !(e.target as HTMLElement).closest("button")) setCatalogState("open") }}>
        <div className="we-cat-top">
          {onExit && <ExitButton onExit={onExit} />}
          <button type="button" className="we-iconbtn" aria-label={toggleLabel} title={`${toggleLabel} (Ctrl+B)`} aria-expanded={open} aria-controls="we-catalog-panel" onClick={toggle}>
            {open ? <PanelLeftCloseIcon aria-hidden /> : <PanelLeftOpenIcon aria-hidden />}
          </button>
          {!open && !readOnly && (
            <button type="button" className="we-plus we-plus-strip" aria-label="Agregar" title="Agregar" onClick={onReveal}><PlusIcon aria-hidden /></button>
          )}
        </div>
        <div id="we-catalog-panel" className="we-cat-panel" inert={!open}>{catalog}</div>
        {open && <CatalogResizer />}
      </aside>
      <div className="we-main">
        {onExit && <div className="we-exit-bar"><ExitButton onExit={onExit} /></div>}
        <div className="we-head">{header}</div>
        {children}
      </div>
      {fab}
    </div>
  )
}
