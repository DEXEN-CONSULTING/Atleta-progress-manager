"use client"

// Barra de filtros de la Biblioteca ("Chips de faceta"), compartida por Entrenamientos, Planes y Ejercicios.
// Fila 1 (ancho fijo): buscador · faceta principal como chips · "+ Filtro" · controles de la derecha.
// Fila 2 (alto reservado): un chip por faceta secundaria activa + "Limpiar todo". El popover flota (absolute), nunca empuja el layout.

import { Button } from "@/components/coach-ui"
import { CheckIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react"
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { LibraryToolbar, type ToolbarSearch } from "./library-toolbar"
import "./filter-bar.css"

export type FacetOption = { value: string; label: string }
/** Punto de color de disciplina (`--cu-swim|bike|run|strength`). */
export type Dot = "swim" | "bike" | "run" | "strength"

type FacetBase = { key: string; label: string; options: FacetOption[]; searchable?: boolean }
export type Facet =
  | (FacetBase & { type: "single"; value: string | null; onChange: (v: string | null) => void })
  | (FacetBase & { type: "multi"; value: string[]; onChange: (v: string[]) => void })
  /** Una opción por fila (p. ej. nivel por deporte): cada fila conserva su valor único. */
  | (FacetBase & { type: "matrix"; rows: { key: string; label: string; dot?: Dot; value: string | null; onChange: (v: string | null) => void }[] })

export type PrimaryFacet = { label: string; options: (FacetOption & { dot?: Dot })[]; value: string[]; onChange: (v: string[]) => void }

const labelOf = (f: FacetBase, v: string) => f.options.find((o) => o.value === v)?.label ?? v

/** Valores activos ya como texto: "Primero" + resto en "+N". */
function facetValues(f: Facet): string[] {
  if (f.type === "single") return f.value ? [labelOf(f, f.value)] : []
  if (f.type === "multi") return f.value.map((v) => labelOf(f, v))
  return f.rows.filter((r) => r.value).map((r) => `${r.label} ${labelOf(f, r.value!)}`)
}
const facetClear = (f: Facet) => {
  if (f.type === "single") f.onChange(null)
  else if (f.type === "multi") f.onChange([])
  else f.rows.forEach((r) => r.value && r.onChange(null))
}
const summary = (vals: string[]) => (vals.length > 1 ? `${vals[0]} +${vals.length - 1}` : (vals[0] ?? ""))
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()

export function FilterBar({ search, primary, leading, facets, onClearAll, trailing, action, resultCount }: {
  search: ToolbarSearch
  primary?: PrimaryFacet
  /** Control principal propio de la pestaña (p. ej. Catálogo / Propios / Guardados). */
  leading?: ReactNode
  facets: Facet[]
  /** Limpia todo lo que no es búsqueda (facetas + chips principales). */
  onClearAll: () => void
  trailing?: ReactNode
  action: { label: string; onClick: () => void; pending?: boolean }
  /** Solo si la pestaña ya lo conoce; si no, se omite. */
  resultCount?: number
}) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState(facets[0]?.key ?? "")
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const addWrap = useRef<HTMLDivElement>(null)
  const [alignRight, setAlignRight] = useState(false)
  const id = useId()

  const active = useMemo(() => facets.map((f) => ({ f, vals: facetValues(f) })).filter((a) => a.vals.length > 0), [facets])
  const anyActive = active.length > 0 || (primary?.value.length ?? 0) > 0

  const close = (restoreFocus = true) => {
    setOpen(false)
    if (restoreFocus) trigger.current?.focus()
  }
  const openOn = (key?: string) => {
    if (key) setCurrent(key)
    setOpen(true)
  }

  // Si el popover no cabe hacia la derecha desde el botón, se ancla por el borde derecho (sigue siendo absolute)
  useLayoutEffect(() => {
    if (!open) return
    const left = addWrap.current?.getBoundingClientRect().left ?? 0
    const width = Math.min(520, window.innerWidth - 32)
    setAlignRight(left + width > window.innerWidth - 16)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onFocusIn = (e: FocusEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("focusin", onFocusIn)
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("focusin", onFocusIn) }
  }, [open])

  const onPopKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close() }
  }

  return (
    <div className="fb" ref={root}>
      <LibraryToolbar
        search={search}
        filters={
          <>
            {leading}
            {primary && (
              <div className="fb-primary" role="group" aria-label={primary.label}>
                {primary.options.map((o) => {
                  const on = primary.value.includes(o.value)
                  return (
                    <button
                      key={o.value}
                      type="button"
                      className="fb-pchip"
                      aria-pressed={on}
                      onClick={() => primary.onChange(on ? primary.value.filter((x) => x !== o.value) : [...primary.value, o.value])}
                    >
                      {o.dot && <span className={`bib-dot bib-d-${o.dot}`} aria-hidden />}
                      {o.label}
                    </button>
                  )
                })}
              </div>
            )}
            {facets.length > 0 && (
              <div className="fb-addwrap" ref={addWrap}>
                <button
                  ref={trigger}
                  type="button"
                  className="fb-add"
                  aria-haspopup="dialog"
                  aria-expanded={open}
                  aria-controls={open ? `${id}-pop` : undefined}
                  onClick={() => (open ? close(false) : openOn())}
                >
                  <PlusIcon width={14} height={14} aria-hidden /> Filtro
                </button>
                {open && <button type="button" className="fb-backdrop" tabIndex={-1} aria-label="Cerrar filtros" onClick={() => close()} />}
                {open && (
                  <Popover id={`${id}-pop`} align={alignRight ? "right" : "left"} facets={facets} current={current} setCurrent={setCurrent} onDone={() => close()} onKeyDown={onPopKey} />
                )}
              </div>
            )}
          </>
        }
        trailing={trailing}
        action={action}
      />

      <div className="fb-active" aria-label="Filtros activos">
        <div className="fb-scroll">
          {active.length === 0 && !anyActive && <span className="fb-hint">Sin filtros</span>}
          {active.map(({ f, vals }) => (
            <span key={f.key} className="fb-achip">
              <button type="button" className="fb-achip-body" onClick={() => openOn(f.key)} aria-haspopup="dialog" title={`${f.label}: ${vals.join(", ")}`}>
                <span className="fb-achip-text">{f.label}: <b>{summary(vals)}</b></span>
              </button>
              <button type="button" className="fb-achip-x" aria-label={`Quitar filtro ${f.label}`} onClick={() => facetClear(f)}>
                <XIcon width={12} height={12} aria-hidden />
              </button>
            </span>
          ))}
          {anyActive && <button type="button" className="fb-clear" onClick={onClearAll}>Limpiar todo</button>}
        </div>
        {resultCount !== undefined && <span className="fb-count" aria-live="polite">{resultCount} {resultCount === 1 ? "resultado" : "resultados"}</span>}
      </div>
    </div>
  )
}

function Popover({ id, align, facets, current, setCurrent, onDone, onKeyDown }: {
  id: string
  align: "left" | "right"
  facets: Facet[]
  current: string
  setCurrent: (k: string) => void
  onDone: () => void
  onKeyDown: (e: KeyboardEvent) => void
}) {
  const facet = facets.find((f) => f.key === current) ?? facets[0]!
  const tabs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [q, setQ] = useState("")
  useEffect(() => { setQ("") }, [facet.key])
  useEffect(() => { tabs.current[facet.key]?.focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const onTabKey = (e: KeyboardEvent) => {
    const i = facets.findIndex((f) => f.key === facet.key)
    let n = -1
    if (e.key === "ArrowDown") n = Math.min(facets.length - 1, i + 1)
    else if (e.key === "ArrowUp") n = Math.max(0, i - 1)
    else if (e.key === "Home") n = 0
    else if (e.key === "End") n = facets.length - 1
    if (n < 0) return
    e.preventDefault()
    const k = facets[n]!.key
    setCurrent(k)
    tabs.current[k]?.focus()
  }

  return (
    <div id={id} className={`fb-pop${align === "right" ? " fb-pop--right" : ""}`} role="dialog" aria-label="Filtros" onKeyDown={onKeyDown}>
      <div className="fb-pop-body">
        <div className="fb-facets" role="tablist" aria-orientation="vertical" aria-label="Filtrar por" onKeyDown={onTabKey}>
          {facets.map((f) => {
            const n = facetValues(f).length
            return (
              <button
                key={f.key}
                ref={(el) => { tabs.current[f.key] = el }}
                type="button"
                role="tab"
                id={`${id}-t-${f.key}`}
                aria-selected={f.key === facet.key}
                aria-controls={`${id}-p`}
                tabIndex={f.key === facet.key ? 0 : -1}
                className="fb-facet"
                onClick={() => setCurrent(f.key)}
              >
                <span>{f.label}</span>
                <span className="fb-facet-n" aria-label={n ? `${n} seleccionados` : undefined}>{n || ""}</span>
              </button>
            )
          })}
        </div>
        <div className="fb-opts" role="tabpanel" id={`${id}-p`} aria-labelledby={`${id}-t-${facet.key}`}>
          <Options facet={facet} q={q} setQ={setQ} />
        </div>
      </div>
      <div className="fb-pop-foot">
        <Button onClick={onDone}>Listo</Button>
      </div>
    </div>
  )
}

function Options({ facet, q, setQ }: { facet: Facet; q: string; setQ: (v: string) => void }) {
  const shown = facet.searchable ? facet.options.filter((o) => norm(o.label).includes(norm(q))) : facet.options
  const search = facet.searchable && (
    <label className="fb-osearch">
      <SearchIcon width={13} height={13} aria-hidden />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar ${facet.label.toLowerCase()}`} aria-label={`Buscar ${facet.label.toLowerCase()}`} />
    </label>
  )

  if (facet.type === "matrix") {
    return (
      <div className="fb-matrix" role="group" aria-label={facet.label} style={{ ["--fb-cols" as string]: facet.options.length }}>
        {facet.rows.map((r) => (
          <div key={r.key} className="fb-mrow" role="group" aria-label={r.label}>
            <span className="fb-mlabel">{r.dot && <span className={`bib-dot bib-d-${r.dot}`} aria-hidden />}{r.label}</span>
            {facet.options.map((o) => (
              <button key={o.value} type="button" className="fb-cell" aria-pressed={r.value === o.value} aria-label={`${r.label} ${o.label}`} onClick={() => r.onChange(r.value === o.value ? null : o.value)}>
                {o.label}
              </button>
            ))}
          </div>
        ))}
      </div>
    )
  }

  const isOn = (v: string) => (facet.type === "single" ? facet.value === v : facet.value.includes(v))
  const toggle = (v: string) => {
    if (facet.type === "single") facet.onChange(facet.value === v ? null : v)
    else facet.onChange(facet.value.includes(v) ? facet.value.filter((x) => x !== v) : [...facet.value, v])
  }
  const role = facet.type === "single" ? "radio" : "checkbox"
  return (
    <>
      {search}
      <div className="fb-list" role={facet.type === "single" ? "radiogroup" : "group"} aria-label={facet.label}>
        {shown.map((o) => (
          <button key={o.value} type="button" role={role} aria-checked={isOn(o.value)} className="fb-opt" onClick={() => toggle(o.value)}>
            <span className={`fb-mark ${facet.type === "single" ? "is-radio" : ""}`} aria-hidden>{isOn(o.value) && <CheckIcon width={11} height={11} />}</span>
            <span className="fb-opt-l">{o.label}</span>
          </button>
        ))}
        {shown.length === 0 && <p className="fb-none">{facet.options.length === 0 ? "Sin opciones" : "Sin coincidencias"}</p>}
      </div>
    </>
  )
}
