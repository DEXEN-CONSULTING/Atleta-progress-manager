"use client"

// Arrastrar y soltar del flujo (docs/diseno/editor-entrenamientos.md §4): se reordena arrastrando una tarjeta y se
// agrega arrastrando desde el catálogo. Mientras se arrastra aparece una línea de inserción de 2 px (--cu-accent)
// entre filas; al soltar se llama `onDropAt` con lo arrastrado y el destino (antes de un elemento, o al final de un
// contenedor). Con teclado se usa Subir/Bajar del menú ⋯ de cada tarjeta.

import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core"
import { createContext, useCallback, useContext, useState, type ReactNode } from "react"
import type { DropTarget } from "./flow-logic"

export type DragPayload =
  | { kind: "node"; id: string }
  | { kind: "exercise"; exerciseId: string }
  | { kind: "block" }
  | { kind: "piece"; pieceId: string }

type DragState = { active: DragPayload | null; overId: string | null }
const DragStateContext = createContext<DragState>({ active: null, overId: null })

const rowId = (id: string) => `row:${id}`
const endId = (container: string) => `end:${container}`

/** Proveedor del arrastre: `onDropAt` recibe lo arrastrado y dónde cayó. `overlay` pinta la ficha que sigue al puntero. */
export function FlowDnd({ onDropAt, overlay, children, disabled }: {
  onDropAt: (payload: DragPayload, target: DropTarget) => void
  overlay: (payload: DragPayload) => ReactNode
  children: ReactNode
  disabled?: boolean
}) {
  const [state, setState] = useState<DragState>({ active: null, overId: null })
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const onStart = useCallback((e: DragStartEvent) => setState({ active: (e.active.data.current as DragPayload) ?? null, overId: null }), [])
  const onOver = useCallback((e: { over: { id: string | number } | null }) => setState((s) => ({ ...s, overId: e.over ? String(e.over.id) : null })), [])
  const onEnd = useCallback((e: DragEndEvent) => {
    const payload = e.active.data.current as DragPayload | undefined
    const over = e.over ? String(e.over.id) : null
    setState({ active: null, overId: null })
    if (!payload || !over) return
    if (over.startsWith("row:")) onDropAt(payload, { before: over.slice(4) })
    else if (over.startsWith("end:")) onDropAt(payload, { end: over.slice(4) })
  }, [onDropAt])
  void disabled
  return (
    <DragStateContext.Provider value={state}>
      <DndContext sensors={sensors} onDragStart={onStart} onDragOver={onOver} onDragEnd={onEnd} onDragCancel={() => setState({ active: null, overId: null })}>
        {children}
        <DragOverlay dropAnimation={null}>{state.active ? overlay(state.active) : null}</DragOverlay>
      </DndContext>
    </DragStateContext.Provider>
  )
}

export const useDragState = () => useContext(DragStateContext)

/** Fila del flujo: zona donde se puede soltar "antes de esta fila". `line` = pintar la línea de inserción encima. */
export function useRowDrop(id: string) {
  const { setNodeRef } = useDroppable({ id: rowId(id) })
  const { active, overId } = useDragState()
  const dragging = active?.kind === "node" ? active.id : null
  return { setNodeRef, line: overId === rowId(id) && dragging !== id }
}

/** Zona de soltar al final de un contenedor (la raíz o un circuito / bloque). */
export function EndDrop({ container, className, children }: { container: string; className?: string; children?: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: endId(container) })
  const { overId } = useDragState()
  return (
    <div ref={setNodeRef} className={className} data-drop-end={overId === endId(container) || undefined}>
      {overId === endId(container) && <span className="we-dropline" aria-hidden />}
      {children}
    </div>
  )
}

/** Asa para arrastrar una fila ya existente. */
export function useNodeDrag(id: string, disabled?: boolean) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: `node:${id}`, data: { kind: "node", id } satisfies DragPayload, disabled })
  return { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging }
}

/** Fuente de arrastre del catálogo. */
export function useCatalogDrag(key: string, payload: DragPayload, disabled?: boolean) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: `cat:${key}`, data: payload, disabled })
  return { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging }
}
