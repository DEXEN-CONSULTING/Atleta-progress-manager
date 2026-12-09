"use client"

// Catálogo del editor (docs/diseno/editor-entrenamientos.md §3): columna de 312 px en escritorio, popover en el modo
// compacto y hoja en móvil. En fuerza lista ejercicios ("Ejercicios", con búsqueda y chips); en resistencia, piezas
// ("Piezas": calentamiento, principal, técnica…). Cada fila tiene asa para arrastrar al flujo y un botón + que agrega
// al final.

import { MenuButton, Popover } from "@/components/coach-ui/menu"
import { zoneColorVar, zoneInkIsLight, type ZoneCount } from "@/components/coach-ui/logic"
import { useExerciseFinder } from "@/components/exercise-finder"
import type { PickerExercise } from "@/components/exercise-picker"
import { YouTubeThumb } from "@/components/youtube-player"
import { DEFAULT_ZONE_COUNT, ZONE_COUNTS } from "@atleta/endurance"
import { GripVerticalIcon, PencilIcon, PlusIcon, RepeatIcon, SearchIcon, Trash2Icon } from "lucide-react"
import { useMemo, useRef, useState, type ReactNode, type RefObject } from "react"
import { matchesChip, STRENGTH_CHIPS, suggestExercises, ZONE_CHIP_LABEL, exerciseZone, type CatalogChip } from "./catalog-logic"
import { useCatalogDrag } from "./dnd"
import { allPieces, suggestPieces } from "./piece-logic"
import { PIECE_GROUPS, type Piece, type PieceGroup } from "./step-logic"
import type { EnduranceContent, RoutineContent } from "@atleta/db/schema"

export const asZoneCount = (n: number): ZoneCount => (ZONE_COUNTS.includes(n as ZoneCount) ? (n as ZoneCount) : DEFAULT_ZONE_COUNT) as ZoneCount

export type StrengthCatalogProps = {
  kind: "strength"
  exercises: PickerExercise[]
  content: RoutineContent
  routineName: string
  isEvaluation: boolean
  onAddExercise: (exerciseId: string) => void
  onAddBlock: () => void
  /** Ejercicios ya usados que no se repiten (evaluación). */
  hideUsed?: boolean
}
export type EnduranceCatalogProps = {
  kind: "endurance"
  discipline: EnduranceContent["discipline"]
  content: EnduranceContent
  zoneCount: number
  onAddPiece: (piece: Piece) => void
  /** Piezas guardadas por el equipo en esta disciplina (vacío si el editor no conoce el equipo). */
  teamPieces?: Piece[]
  /** Renombrar / eliminar una pieza del equipo (si no se pasan, la fila no muestra menú). */
  onRenamePiece?: (piece: Piece) => void
  onRemovePiece?: (piece: Piece) => void
}
export type CatalogProps = (StrengthCatalogProps | EnduranceCatalogProps) & {
  /** En columna y hoja se arrastra; en el popover solo se pulsa +. */
  draggable?: boolean
  searchRef?: RefObject<HTMLInputElement | null>
  /** Se llama tras agregar (el popover y la hoja se cierran). */
  onDone?: () => void
}

export function CatalogPanel(p: CatalogProps) {
  return p.kind === "strength" ? <StrengthCatalog {...p} /> : <PieceCatalog {...p} />
}

function Head({ title, count, children }: { title: string; count: string; children?: ReactNode }) {
  return (
    <div className="we-cat-head">
      <h2>{title}</h2>
      <span>{count}</span>
      {children}
    </div>
  )
}

// ─── Ejercicios (fuerza) ─────────────────────────────────────────────────────

function StrengthCatalog({ exercises, content, routineName, isEvaluation, onAddExercise, onAddBlock, hideUsed, draggable = true, searchRef, onDone }: StrengthCatalogProps & { draggable?: boolean; searchRef?: RefObject<HTMLInputElement | null>; onDone?: () => void }) {
  const [chip, setChip] = useState<CatalogChip>("all")
  const used = useMemo(() => new Set(content.items.flatMap((i) => (i.type === "exercise" ? [i.exerciseId] : i.exercises.map((e) => e.exerciseId)))), [content])
  const pool = useMemo(() => (hideUsed ? exercises.filter((e) => !used.has(e.id)) : exercises), [exercises, used, hideUsed])
  const finder = useExerciseFinder(pool)
  const shown = useMemo(() => finder.results.filter((e) => matchesChip(e, chip)), [finder.results, chip])
  const usedExercises = useMemo(() => exercises.filter((e) => used.has(e.id)), [exercises, used])
  const searching = finder.filters.query.trim() !== ""
  const suggested = useMemo(() => (searching || chip !== "all" ? [] : suggestExercises(shown, used, usedExercises)), [shown, used, usedExercises, searching, chip])
  const suggestedIds = new Set(suggested.map((e) => e.id))
  const rest = suggested.length ? shown.filter((e) => !suggestedIds.has(e.id)) : shown
  const add = (id: string) => { onAddExercise(id); onDone?.() }

  return (
    <div className="we-cat">
      <Head title="Ejercicios" count={`${pool.length} en el catálogo`} />
      <label className="we-cat-search">
        <SearchIcon aria-hidden />
        <input ref={searchRef} type="search" aria-label="Buscar ejercicios" placeholder="Buscar" value={finder.filters.query} onChange={(e) => finder.setQuery(e.target.value)} data-autofocus data-tour={searchRef ? "exercise-picker" : undefined} />
      </label>
      <div className="we-chips" role="group" aria-label="Filtrar ejercicios">
        {STRENGTH_CHIPS.filter((c) => !(c.key === "blocks" && isEvaluation)).map((c) => (
          <button key={c.key} type="button" className="we-chip" aria-pressed={chip === c.key} onClick={() => setChip(c.key)}>{c.label}</button>
        ))}
      </div>
      <div className="we-cat-list">
        {chip === "blocks" ? (
          <BlockRow draggable={draggable} onAdd={() => { onAddBlock(); onDone?.() }} />
        ) : shown.length === 0 ? (
          <p className="we-cat-empty">{searching ? "Sin resultados. Prueba con otra palabra." : "No hay ejercicios en este grupo."}</p>
        ) : (
          <>
            {suggested.length > 0 && (
              <>
                <p className="we-cat-group">Sugeridos para {routineName || "este entrenamiento"}</p>
                {suggested.map((e) => <ExerciseRow key={e.id} ex={e} draggable={draggable} onAdd={add} />)}
                <p className="we-cat-group">Todo el catálogo</p>
              </>
            )}
            {rest.map((e) => <ExerciseRow key={e.id} ex={e} draggable={draggable} onAdd={add} />)}
          </>
        )}
      </div>
      {draggable && <p className="we-cat-foot">Arrastra al flujo o pulsa + para agregar al final.</p>}
    </div>
  )
}

function ExerciseRow({ ex, draggable, onAdd }: { ex: PickerExercise; draggable: boolean; onAdd: (id: string) => void }) {
  const drag = useCatalogDrag(`ex:${ex.id}`, { kind: "exercise", exerciseId: ex.id }, !draggable)
  const zone = exerciseZone(ex)
  const meta = [zone ? ZONE_CHIP_LABEL[zone] : null, ex.movementPatterns[0] ? PATTERN[ex.movementPatterns[0]] ?? null : null].filter(Boolean).join(" · ")
  return (
    <div ref={drag.setNodeRef} className="we-cat-row" data-dragging={drag.isDragging || undefined}>
      {draggable && <button type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} className="we-grip" aria-label={`Arrastrar ${ex.name} al flujo`}><GripVerticalIcon aria-hidden /></button>}
      <span className="we-thumb" aria-hidden>
        {ex.youtubeVideoId ? <YouTubeThumb videoId={ex.youtubeVideoId} alt="" className="w-full h-full" orientation={ex.videoOrientation ?? "horizontal"} /> : <span>{ex.name.slice(0, 1).toUpperCase()}</span>}
      </span>
      <span className="we-cat-main"><b>{ex.name}</b>{meta && <small>{meta}</small>}</span>
      <button type="button" className="we-plus" aria-label={`Agregar ${ex.name}`} onClick={() => onAdd(ex.id)}><PlusIcon aria-hidden /></button>
    </div>
  )
}

const PATTERN: Record<string, string> = {
  push: "Empuje", pull: "Tirón", squat: "Sentadilla", hinge: "Bisagra", carry: "Cargada", rotation: "Rotación", isometric: "Isométrico", mobility: "Movilidad", core: "Core",
}

function BlockRow({ draggable, onAdd }: { draggable: boolean; onAdd: () => void }) {
  const drag = useCatalogDrag("block", { kind: "block" }, !draggable)
  return (
    <div ref={drag.setNodeRef} className="we-cat-row" data-dragging={drag.isDragging || undefined}>
      {draggable && <button type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} className="we-grip" aria-label="Arrastrar circuito al flujo"><GripVerticalIcon aria-hidden /></button>}
      <span className="we-thumb we-thumb-block" aria-hidden><RepeatIcon /></span>
      <span className="we-cat-main"><b>Circuito</b><small>Varios ejercicios que se repiten por vueltas</small></span>
      <button type="button" className="we-plus" aria-label="Agregar circuito" onClick={onAdd}><PlusIcon aria-hidden /></button>
    </div>
  )
}

// ─── Piezas (resistencia) ────────────────────────────────────────────────────

type PieceChip = PieceGroup | "all" | "team"

function PieceCatalog({ discipline, content, zoneCount, onAddPiece, teamPieces = [], onRenamePiece, onRemovePiece, draggable = true, searchRef, onDone }: EnduranceCatalogProps & { draggable?: boolean; searchRef?: RefObject<HTMLInputElement | null>; onDone?: () => void }) {
  const [chip, setChip] = useState<PieceChip>("all")
  const [query, setQuery] = useState("")
  const all = useMemo(() => allPieces(discipline, teamPieces), [discipline, teamPieces])
  const q = query.trim().toLowerCase()
  const shown = all.filter((p) => (chip === "all" || (chip === "team" ? !!p.teamPieceId : p.group === chip)) && (!q || `${p.name} ${p.meta}`.toLowerCase().includes(q)))
  const suggestions = useMemo(() => (q || chip !== "all" ? [] : suggestPieces(content, all, zoneCount)), [q, chip, content, all, zoneCount])
  const reasonOf = new Map(suggestions.map((s) => [s.piece.id, s.reason]))
  const rest = suggestions.length ? shown.filter((p) => !reasonOf.has(p.id)) : shown
  const add = (p: Piece) => { onAddPiece(p); onDone?.() }
  const chips: { key: PieceChip; label: string }[] = [...PIECE_GROUPS, ...(teamPieces.length > 0 ? [{ key: "team" as const, label: "Del equipo" }] : [])]
  const row = (p: Piece, reason?: string) => <PieceRow key={p.id} piece={p} zoneCount={zoneCount} draggable={draggable} reason={reason} onAdd={add} onRename={onRenamePiece} onRemove={onRemovePiece} />
  return (
    <div className="we-cat">
      <Head title="Piezas" count={teamPieces.length > 0 ? `${all.length} · ${teamPieces.length} del equipo` : `${all.length} en el catálogo`} />
      <label className="we-cat-search">
        <SearchIcon aria-hidden />
        <input ref={searchRef} type="search" aria-label="Buscar piezas" placeholder="Buscar" value={query} onChange={(e) => setQuery(e.target.value)} data-autofocus data-tour={searchRef ? "exercise-picker" : undefined} />
      </label>
      <div className="we-chips" role="group" aria-label="Filtrar piezas">
        {chips.map((g) => <button key={g.key} type="button" className="we-chip" aria-pressed={chip === g.key} onClick={() => setChip(g.key)}>{g.label}</button>)}
      </div>
      <div className="we-cat-list">
        {shown.length === 0 ? <p className="we-cat-empty">{chip === "team" && !q ? "Aún no hay piezas del equipo." : "Sin resultados. Prueba con otra palabra."}</p> : (
          <>
            {suggestions.length > 0 && (
              <>
                <p className="we-cat-group">Sugeridas para este entrenamiento</p>
                {suggestions.map((s) => row(s.piece, s.reason))}
                <p className="we-cat-group">Todo el catálogo</p>
              </>
            )}
            {rest.map((p) => row(p))}
          </>
        )}
      </div>
      {draggable && <p className="we-cat-foot">{teamPieces.length === 0 ? "Arrastra al flujo o pulsa + para agregar al final. Guarda tus propias series desde el menú ⋯ de un paso." : "Arrastra al flujo o pulsa + para agregar al final."}</p>}
    </div>
  )
}

function PieceRow({ piece, zoneCount, draggable, reason, onAdd, onRename, onRemove }: { piece: Piece; zoneCount: number; draggable: boolean; reason?: string; onAdd: (p: Piece) => void; onRename?: (p: Piece) => void; onRemove?: (p: Piece) => void }) {
  const drag = useCatalogDrag(`piece:${piece.id}`, { kind: "piece", pieceId: piece.id }, !draggable)
  const count = asZoneCount(zoneCount)
  const z = Math.min(piece.zone, count)
  return (
    <div ref={drag.setNodeRef} className="we-cat-row" data-dragging={drag.isDragging || undefined}>
      {draggable && <button type="button" ref={drag.setActivatorNodeRef} {...drag.attributes} {...drag.listeners} className="we-grip" aria-label={`Arrastrar ${piece.name} al flujo`}><GripVerticalIcon aria-hidden /></button>}
      <span className="we-thumb we-thumb-zone" style={{ background: zoneColorVar(count, z), color: zoneInkIsLight(count, z) ? "#fff" : "var(--cu-ink)" }} aria-hidden>Z{z}</span>
      <span className="we-cat-main"><b>{piece.name}</b><small>{piece.meta}{reason && <>{piece.meta ? " · " : ""}<em>{reason}</em></>}</small></span>
      {piece.teamPieceId && (onRename || onRemove) && (
        <MenuButton label={`Acciones de ${piece.name}`} className="we-iconbtn we-cat-menu" items={[
          onRename && { label: "Renombrar", icon: <PencilIcon />, onSelect: () => onRename(piece) },
          onRemove && { label: "Eliminar del equipo", icon: <Trash2Icon />, danger: true, onSelect: () => onRemove(piece) },
        ]} />
      )}
      <button type="button" className="we-plus" aria-label={`Agregar ${piece.name}`} onClick={() => onAdd(piece)}><PlusIcon aria-hidden /></button>
    </div>
  )
}

// ─── Popover del modo compacto ───────────────────────────────────────────────

/** Botón que abre el catálogo como popover (modo compacto y "Cambiar ejercicio"); se cierra al agregar. */
export function CatalogPopoverButton({ label, className, icon, ...catalog }: { label: string; className?: string; icon?: ReactNode } & (Omit<StrengthCatalogProps, "onAddExercise"> & { onAddExercise: (id: string) => void } | EnduranceCatalogProps)) {
  const btn = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const close = (o?: { restoreFocus?: boolean }) => { setOpen(false); if (o?.restoreFocus) btn.current?.focus() }
  return (
    <>
      <button ref={btn} type="button" className={className ?? "we-add"} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {icon ?? <PlusIcon aria-hidden />}{label}
      </button>
      {open && (
        <Popover anchor={btn} onClose={close} label={label} className="we-pop">
          <CatalogPanel {...(catalog as CatalogProps)} draggable={false} onDone={() => setOpen(false)} />
        </Popover>
      )}
    </>
  )
}
