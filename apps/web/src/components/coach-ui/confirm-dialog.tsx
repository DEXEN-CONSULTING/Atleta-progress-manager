"use client"

// Confirmación de acciones destructivas (reglas-ui §4). Sobre `Modal` (role="alertdialog"): Esc, scrim
// y Atrás equivalen a Cancelar; el foco inicial va a Cancelar, así un Enter accidental no borra nada.
//
// Uso imperativo (recomendado):
//   const { confirm, node } = useConfirm()
//   …
//   if (await confirm({
//     title: "¿Eliminar la semana 3?",
//     body: "Se quitarán sus 8 sesiones del plan. Las semanas 4–5 pasan a ser 3–4.",
//     note: "Los entrenamientos siguen en tu biblioteca. Lo ya aplicado a atletas no cambia.",
//     confirmLabel: "Eliminar semana",
//   })) { await borrar(); toast("Semana 3 eliminada", { action: { label: "Deshacer", onClick: deshacer } }) }
//   return <>{…}{node}</>
//
// La promesa se resuelve cuando el diálogo ya retiró su entrada del historial (`waitForLayerExit`), así
// que después se puede navegar (router.push) sin pelear con el historial.
// Patrón N1 (§4.1): confirmar → ejecutar → `toast(…, { action: { label: "Deshacer", … } })` (toast.tsx).

import { TriangleAlertIcon } from "lucide-react"
import { useCallback, useRef, useState, type ReactNode } from "react"
import { Button } from "./button"
import { Modal, waitForLayerExit } from "./sheet"
import "./overlays.css"

export type ConfirmOptions = {
  /** Pregunta con verbo + objeto: `¿Quitar «Series 4×8» del miércoles?` */
  title: string
  /** Qué se pierde y qué pasa con lo demás (1 párrafo corto). */
  body?: ReactNode
  /** Qué NO se pierde (se pinta en --cu-ink2). */
  note?: ReactNode
  /** Recuadro de aviso (p. ej. atletas afectados), fondo --cu-warn-bg. */
  warning?: ReactNode
  /** Verbo + objeto: "Eliminar semana". Nunca "Aceptar", "Sí" ni "OK". */
  confirmLabel: string
  /** danger (por defecto) = botón rojo; primary para confirmaciones no destructivas. */
  tone?: "danger" | "primary"
  cancelLabel?: string
}

export function ConfirmDialog({ title, body, note, warning, confirmLabel, tone = "danger", cancelLabel = "Cancelar", busy, onConfirm, onCancel }: ConfirmOptions & {
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Modal title={title} role="alertdialog" className="cu-confirm" onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" data-autofocus onClick={onCancel}>{cancelLabel}</Button>
          <Button variant={tone} disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }>
      {body && <p>{body}</p>}
      {warning && <div className="cu-warn"><TriangleAlertIcon aria-hidden /><div>{warning}</div></div>}
      {note && <p className="cu-confirm-note">{note}</p>}
    </Modal>
  )
}

/** Confirmación como promesa: `await confirm(opts)` → true si confirmó. Pinta `node` en el árbol. */
export function useConfirm(): { confirm: (opts: ConfirmOptions) => Promise<boolean>; node: ReactNode } {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((ok: boolean) => void) | null>(null)
  const confirm = useCallback((o: ConfirmOptions) => {
    resolver.current?.(false)
    setOpts(o)
    return new Promise<boolean>((resolve) => { resolver.current = resolve })
  }, [])
  const finish = (ok: boolean) => {
    const resolve = resolver.current
    resolver.current = null
    const settled = waitForLayerExit()
    setOpts(null)
    void settled.then(() => resolve?.(ok))
  }
  const node = opts ? <ConfirmDialog {...opts} onConfirm={() => finish(true)} onCancel={() => finish(false)} /> : null
  return { confirm, node }
}
