"use client"

// Área de trabajo de natación, ciclismo y carrera: catálogo de piezas + (encabezado, perfil de intensidad, flujo).
// Con el entrenamiento vacío muestra la tarjeta de inicio (estructura base). En modo compacto no hay catálogo
// lateral: "+ Pieza" abre un popover con el mismo catálogo y el perfil mide 110 px.

import "./editor.css"
import { toast } from "@/components/coach-ui/toast"
import { Sheet } from "@/components/coach-ui/sheet"
import { useConfirm } from "@/components/coach-ui/confirm-dialog"
import { addNode, newRepeat, newStep, removeNode, updateNode, type Issue } from "@/app/(app)/teams/[teamId]/coach/constructor/endurance-logic"
import { disciplineLabel } from "@/lib/endurance-format"
import type { EnduranceContent, EnduranceNode, EnduranceStep } from "@atleta/db/schema"
import { PlusIcon } from "lucide-react"
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react"
import { CatalogPanel, CatalogPopoverButton } from "./catalog"
import { FlowDnd, type DragPayload } from "./dnd"
import { EditorShell, useRevealCatalog } from "./editor-shell"
import { EnduranceFlow } from "./endurance-flow"
import { EnduranceProfile } from "./endurance-profile"
import { moveEndurance, nodeText, ROOT, type DropTarget } from "./flow-logic"
import { PieceNameDialog } from "./piece-dialogs"
import { allPieces, defaultGroupOf, findNode, insertMany, pieceNodes, teamPiece } from "./piece-logic"
import { baseStructure, type Piece } from "./step-logic"
import { trpc } from "@/lib/trpc/client"

const uuid = () => crypto.randomUUID()

export type EnduranceWorkspaceProps = {
  content: EnduranceContent
  onChange: (next: EnduranceContent) => void
  zoneCount: number
  readOnly: boolean
  compact?: boolean
  /** Salir del editor (respeta los cambios sin guardar); lo pinta la barra del catálogo. */
  onExit?: () => void
  header?: ReactNode
  /** Equipo: habilita las piezas del equipo (guardar, listar, sugerir). Sin él solo está el catálogo de fábrica. */
  teamId?: string
  /** Problemas de validación (ids de nodo en `path` cuando son de un paso o bloque). */
  issues: Issue[]
}

export function EnduranceWorkspace(p: EnduranceWorkspaceProps) {
  const { content, onChange } = p
  const [openId, setOpenId] = useState<string | null>(null)
  const [catalogSheet, setCatalogSheet] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const openSheet = useCallback(() => setCatalogSheet(true), [])
  const revealCatalog = useRevealCatalog(searchRef, openSheet)
  const { confirm, node: confirmNode } = useConfirm()
  const mutate = useCallback((fn: (c: EnduranceContent) => EnduranceContent) => onChange(fn(content)), [content, onChange])
  const errorIds = useMemo(() => new Set(p.issues.map((i) => i.path)), [p.issues])
  const empty = content.steps.length === 0

  // Piezas del equipo (flag `endurance`: si el servidor las rechaza, el catálogo queda solo con las de fábrica)
  const utils = trpc.useUtils()
  const piecesQ = trpc.endurancePieces.list.useQuery({ teamId: p.teamId ?? "", discipline: content.discipline }, { enabled: !!p.teamId && !p.readOnly, staleTime: 30_000, retry: false })
  const teamPieces = useMemo(() => (piecesQ.data ?? []).map((r) => teamPiece({ ...r, nodes: r.nodes as EnduranceNode[] }, content.discipline)), [piecesQ.data, content.discipline])
  const refreshPieces = () => utils.endurancePieces.list.invalidate({ teamId: p.teamId ?? "", discipline: content.discipline })
  const create = trpc.endurancePieces.create.useMutation()
  const rename = trpc.endurancePieces.rename.useMutation()
  const removePiece = trpc.endurancePieces.remove.useMutation()
  const trackUse = trpc.endurancePieces.trackUse.useMutation()
  const [pieceDlg, setPieceDlg] = useState<{ kind: "save"; node: EnduranceNode } | { kind: "rename"; piece: Piece } | null>(null)
  const pieceById = (id: string) => allPieces(content.discipline, teamPieces).find((x) => x.id === id)

  const reveal = (id: string) => { setOpenId(id); setTimeout(() => document.getElementById(`we-node-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60) }
  const used = (piece: Piece) => { if (piece.teamPieceId && p.teamId) trackUse.mutate({ teamId: p.teamId, pieceId: piece.teamPieceId }, { onSuccess: () => void refreshPieces() }) }
  const addPiece = (piece: Piece) => {
    const nodes = pieceNodes(piece, uuid)
    onChange({ ...content, steps: insertMany(content.steps, nodes, { end: ROOT }) })
    if (nodes[0]) reveal(nodes[0].id)
    used(piece)
  }
  const dropAt = (payload: DragPayload, target: DropTarget) => {
    if (p.readOnly) return
    if (payload.kind === "node") onChange({ ...content, steps: moveEndurance(content.steps, payload.id, target) })
    else if (payload.kind === "piece") {
      const piece = pieceById(payload.pieceId)
      if (!piece) return
      const nodes = pieceNodes(piece, uuid)
      const next = insertMany(content.steps, nodes, target)
      if (next !== content.steps) { onChange({ ...content, steps: next }); if (nodes[0]) reveal(nodes[0].id); used(piece) }
    }
  }

  async function remove(id: string) {
    const before = content
    const find = (nodes: EnduranceContent["steps"]): EnduranceContent["steps"][number] | undefined => { for (const n of nodes) { if (n.id === id) return n; if (n.type === "repeat") { const r = find(n.steps); if (r) return r } } return undefined }
    const node = find(content.steps)
    const what = node?.type === "repeat" ? "el bloque de repeticiones" : "el paso"
    const ok = await confirm({
      title: `¿Quitar ${what}?`,
      body: node ? `«${nodeText(content, node).main}» se quita del entrenamiento y se aplica al guardar.` : undefined,
      note: "Puedes deshacerlo justo después.",
      confirmLabel: node?.type === "repeat" ? "Quitar bloque" : "Quitar paso",
    })
    if (!ok) return
    onChange({ ...content, steps: removeNode(content.steps, id) })
    toast(node?.type === "repeat" ? "Bloque quitado" : "Paso quitado", { action: { label: "Deshacer", onClick: () => onChange(before) } })
  }

  async function removeTeamPiece(piece: Piece) {
    if (!p.teamId || !piece.teamPieceId) return
    const ok = await confirm({
      title: `¿Eliminar «${piece.name}» del equipo?`,
      body: "Deja de aparecer en el catálogo de todos los coaches.",
      note: "Los entrenamientos donde ya la usaste no cambian.",
      confirmLabel: "Eliminar pieza",
    })
    if (!ok) return
    try { await removePiece.mutateAsync({ teamId: p.teamId, pieceId: piece.teamPieceId }); await refreshPieces(); toast(`«${piece.name}» eliminada`) } catch { toast("No se pudo eliminar la pieza", { tone: "error" }) }
  }
  const pieceTools = p.teamId && !p.readOnly && !piecesQ.isError
  const catalogProps = {
    kind: "endurance" as const, discipline: content.discipline, content, zoneCount: p.zoneCount, onAddPiece: addPiece,
    teamPieces: pieceTools ? teamPieces : undefined,
    onRenamePiece: pieceTools ? (piece: Piece) => setPieceDlg({ kind: "rename", piece }) : undefined,
    onRemovePiece: pieceTools ? (piece: Piece) => void removeTeamPiece(piece) : undefined,
  }

  const addStep = () => { const s = newStep({ newId: uuid, phase: empty ? "warmup" : "main" }); onChange({ ...content, steps: addNode(content.steps, null, s) }); reveal(s.id) }
  const addRepeat = () => { const r = newRepeat({ newId: uuid }); onChange({ ...content, steps: addNode(content.steps, null, r) }); reveal(r.id) }

  const addBar = !p.readOnly && (
    <div className="we-addbar">
      <button type="button" className="we-add" onClick={addStep}><PlusIcon aria-hidden />Paso</button>
      <button type="button" className="we-add" onClick={addRepeat}><PlusIcon aria-hidden />Bloque de repeticiones</button>
      {p.compact && <CatalogPopoverButton {...catalogProps} label="Pieza" className="we-add" />}
    </div>
  )

  const profile = (
    <EnduranceProfile content={content} zoneCount={p.zoneCount} openId={openId} readOnly={p.readOnly} compact={!!p.compact}
      onSelect={(stepId) => reveal(stepId)}
      onChangeStep={(stepId, fn) => onChange({ ...content, steps: updateNode(content.steps, stepId, (n) => fn(n as EnduranceStep)) })}
      onEnvironment={(env) => { const { environment: _e, ...rest } = content; onChange(env ? { ...rest, environment: env } : rest) }} />
  )

  const body = (
    <>
      {profile}
      {empty ? (
        <section className="we-empty">
          <h2>Este entrenamiento aún no tiene pasos</h2>
          <p>Empieza con una estructura base y ajústala, o {p.compact ? "agrega piezas desde el catálogo" : "arrastra piezas desde la izquierda"}.</p>
          {!p.readOnly && (
            <div className="we-empty-opts">
              <button type="button" className="we-opt we-opt-main" onClick={() => { const { nodes, openId: open } = baseStructure(content.discipline, uuid); onChange({ ...content, steps: nodes }); reveal(open) }}>
                <b>Estructura base</b><span>Calentamiento 10 min Z1, una serie principal y enfriamiento 5 min Z1</span>
              </button>
              <button type="button" className="we-opt" disabled title="Próximamente"><b>Escribir en notación</b><span>Próximamente</span></button>
            </div>
          )}
        </section>
      ) : (
        <EnduranceFlow content={content} mutate={mutate} zoneCount={p.zoneCount} readOnly={p.readOnly} compact={!!p.compact} openId={openId} setOpenId={setOpenId}
          onRemove={(id) => void remove(id)} newId={uuid} errorIds={errorIds} addBar={addBar}
          onSavePiece={pieceTools ? (id) => { const node = findNode(content.steps, id); if (node) setPieceDlg({ kind: "save", node }) } : undefined} />
      )}
      {!empty && p.issues.length > 0 && (
        <ul className="we-issues" role="alert">{p.issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>
      )}
    </>
  )

  const overlay = (d: DragPayload) => {
    let label = "Paso"
    if (d.kind === "piece") label = pieceById(d.pieceId)?.name ?? "Pieza"
    else if (d.kind === "node") {
      const find = (nodes: EnduranceContent["steps"]): string | null => { for (const n of nodes) { if (n.id === d.id) return nodeText(content, n).main; if (n.type === "repeat") { const r = find(n.steps); if (r) return r } } return null }
      label = find(content.steps) ?? "Paso"
    }
    return <div className="coach-ui we-dragchip">{label}</div>
  }

  return (
    <FlowDnd onDropAt={dropAt} overlay={overlay}>
      {p.compact ? (
        <div className="we-compact">{body}</div>
      ) : (
        <EditorShell label="Catálogo de piezas" header={p.header} onExit={p.onExit} readOnly={p.readOnly} onReveal={revealCatalog}
          catalog={<CatalogPanel {...catalogProps} searchRef={searchRef} />}
          fab={!p.readOnly && <button type="button" className="we-fab" onClick={() => setCatalogSheet(true)}><PlusIcon aria-hidden />Agregar</button>}>
          <div className="we-scroll">{body}</div>
        </EditorShell>
      )}
      {catalogSheet && (
        <Sheet title="Piezas" subtitle={disciplineLabel(content.discipline)} width={420} onClose={() => setCatalogSheet(false)}>
          <CatalogPanel {...catalogProps} draggable={false} onDone={() => setCatalogSheet(false)} />
        </Sheet>
      )}
      {pieceDlg?.kind === "save" && p.teamId && (
        <PieceNameDialog title="Guardar como pieza del equipo" initialName="" initialGroup={defaultGroupOf([pieceDlg.node])} confirmLabel="Guardar pieza" busy={create.isPending}
          onClose={() => setPieceDlg(null)}
          onSubmit={(name, group) => {
            create.mutate({ teamId: p.teamId!, discipline: content.discipline, name, group, nodes: [pieceDlg.node] as Parameters<typeof create.mutate>[0]["nodes"] }, {
              onSuccess: () => { setPieceDlg(null); void refreshPieces(); toast(`«${name}» guardada en el catálogo del equipo`) },
              onError: (e) => toast(e.message || "No se pudo guardar la pieza", { tone: "error" }),
            })
          }} />
      )}
      {pieceDlg?.kind === "rename" && p.teamId && (
        <PieceNameDialog title="Renombrar pieza" initialName={pieceDlg.piece.name} confirmLabel="Renombrar" busy={rename.isPending}
          onClose={() => setPieceDlg(null)}
          onSubmit={(name) => {
            rename.mutate({ teamId: p.teamId!, pieceId: pieceDlg.piece.teamPieceId!, name }, {
              onSuccess: () => { setPieceDlg(null); void refreshPieces() },
              onError: (e) => toast(e.message || "No se pudo renombrar", { tone: "error" }),
            })
          }} />
      )}
      {confirmNode}
    </FlowDnd>
  )
}

