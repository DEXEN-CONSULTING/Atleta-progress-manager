"use client"

// Encabezado del constructor (reglas-ui §2 y §9.3): ruta "Equipo / Planes /", nombre editable en línea,
// etiquetas (tipo con ⓘ, fase con menú, "Equipo" si está publicado), estado de guardado, primaria
// "Aplicar a atletas" y menú ⋯. También los diálogos Propiedades… y Aplicado a N atletas.

import { emptyTemplateAttributes, type TemplateAttributes } from "@atleta/endurance"
import { AttributesFields, attributesPayload, sameAttributes } from "./attributes-fields"
import { Button, DetailHeader, InlineTitle, MenuButton, Modal, PopoverButton, Sheet, SaveStatus, type MenuEntry, type SaveState } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { ChevronDownIcon, InfoIcon, UsersIcon } from "lucide-react"
import { useState, type Ref } from "react"
import { PHASES, phaseOf, weeksLabel, type Phase } from "./logic"
import { libraryUrl } from "../biblioteca/last-url"

export type HeaderPlan = { name: string; kind: "meso" | "week"; weeks: number; phase: Phase | null; visibility: "personal" | "team" }

export function PlanHeader({ teamId, teamName, plan, save, onRetry, titleRef, autoSelect, editable, onRename, onPhase, onApply, menu }: {
  teamId: string
  teamName: string
  plan: HeaderPlan
  save: SaveState
  onRetry?: () => void
  titleRef: Ref<HTMLInputElement>
  autoSelect: boolean
  editable: boolean
  onRename: (name: string) => void
  onPhase: (phase: Phase | null) => void
  onApply: () => void
  menu: MenuEntry[]
}) {
  const phase = phaseOf(plan.phase)
  const meso = plan.kind === "meso"
  return (
    <DetailHeader
      crumbs={[{ label: teamName }, { label: "Planes", href: libraryUrl(teamId, "planes") }]}
      title={<InlineTitle value={plan.name} label="Nombre del plan" inputRef={titleRef} autoSelect={autoSelect} disabled={!editable} onSave={onRename} />}
      tags={
        <>
          <PopoverButton label={meso ? "Qué es un mesociclo" : "Qué es una plantilla de semana"} className="cu-tag" content={<KindInfo meso={meso} />}>
            {meso ? <><b>Mesociclo</b>· {weeksLabel(plan.weeks)}</> : <b>Plantilla de semana</b>}
            <InfoIcon aria-hidden />
          </PopoverButton>
          {editable ? (
            <MenuButton label="Fase" className="cu-tag" items={[
              ...PHASES.map((p) => ({ label: p.label, checked: plan.phase === p.key, icon: <span className="cons-pdot" style={{ background: p.color }} aria-hidden />, onSelect: () => onPhase(p.key) })),
              "sep" as const,
              { label: "Sin fase", checked: plan.phase === null, onSelect: () => onPhase(null) },
            ]}>
              {phase ? <><span className="cons-pdot" style={{ background: phase.color }} aria-hidden />{phase.label}</> : "Sin fase"}
              <ChevronDownIcon aria-hidden />
            </MenuButton>
          ) : phase ? (
            <span className="cu-tag is-static"><span className="cons-pdot" style={{ background: phase.color }} aria-hidden />{phase.label}</span>
          ) : null}
          {plan.visibility === "team" && (
            <span className="cu-tag is-static" title="Publicado: lo ven los coaches del equipo"><UsersIcon aria-hidden />Equipo</span>
          )}
        </>
      }
      status={save !== "idle" ? <SaveStatus state={save} onRetry={onRetry} /> : null}
      actions={
        <>
          <Button onClick={onApply}>Aplicar a atletas</Button>
          <MenuButton label="Más acciones" className="cu-btn cu-btn-secondary cu-btn-icon" items={menu} />
        </>
      }
    />
  )
}

function KindInfo({ meso }: { meso: boolean }) {
  return (
    <div className="cons-kind-info">
      <p className="cons-kind-h">Mesociclo</p>
      <p>Bloque de 1 a 16 semanas con un objetivo (fase).{meso && " Es lo que estás editando: la gráfica muestra todo el bloque y cada pestaña es una de sus semanas."}</p>
      <p className="cons-kind-h">Semana</p>
      <p>
        Cada pestaña «Semana 1, 2…» es una semana <i>dentro</i> del mesociclo. Aparte existe la <b>plantilla de semana</b>: una sola semana
        guardada en la biblioteca para reutilizarla en cualquier mesociclo (⋯ de una semana › Insertar desde la biblioteca).
        {!meso && <b> Es lo que estás editando.</b>}
      </p>
      <p className="cons-tree" aria-label="Jerarquía">
        Temporada › {meso ? <b>Mesociclo</b> : "Mesociclo"} › {meso ? "Semana" : <b>Semana</b>} › Día › Sesión
      </p>
    </div>
  )
}

/** Propiedades (panel lateral): fase, nivel, descripción y, con el flag `endurance`, los atributos de plantilla (D59). */
export function PropertiesDialog({ initial, attributes, busy, onSave, onClose }: {
  initial: { phase: Phase | null; level: string | null; description: string | null }
  /** Atributos guardados; `null` = sin el flag `endurance` (no se muestra ni se envía la sección). */
  attributes: TemplateAttributes | null
  busy: boolean
  onSave: (v: { phase: Phase | null; level: string | null; description: string | null; attributes?: ReturnType<typeof attributesPayload> }) => void
  onClose: () => void
}) {
  const [phase, setPhase] = useState<Phase | "">(initial.phase ?? "")
  const [level, setLevel] = useState(initial.level ?? "")
  const [description, setDescription] = useState(initial.description ?? "")
  const [attrs, setAttrs] = useState<TemplateAttributes>(attributes ?? emptyTemplateAttributes())
  const attrsChanged = attributes !== null && !sameAttributes(attrs, attributes)
  const changed = (phase || null) !== initial.phase || (level.trim() || null) !== initial.level || (description.trim() || null) !== (initial.description || null) || attrsChanged
  return (
    <Sheet title="Propiedades" subtitle="Fase, nivel y atributos del plan" width={480} onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button disabled={!changed || busy} onClick={() => onSave({ phase: phase || null, level: level.trim() || null, description: description.trim() || null, ...(attrsChanged && { attributes: attributesPayload(attrs) }) })}>Guardar</Button>
        </>
      }>
      <label className="cons-field">
        <span>Fase</span>
        <select value={phase} data-autofocus onChange={(e) => setPhase(e.target.value as Phase | "")}>
          <option value="">Sin fase</option>
          {PHASES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
      </label>
      <label className="cons-field">
        <span>Nivel (etiqueta libre)</span>
        <input type="text" value={level} maxLength={60} placeholder="Por ejemplo: Intermedio" onChange={(e) => setLevel(e.target.value)} />
      </label>
      <label className="cons-field">
        <span>Descripción</span>
        <textarea rows={4} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
      </label>
      {attributes !== null && <AttributesFields value={attrs} onChange={setAttrs} />}
    </Sheet>
  )
}

/** Aplicado a N atletas (solo lectura, plans.usage). */
export function UsageDialog({ planId, onClose }: { planId: string; onClose: () => void }) {
  const q = trpc.plans.usage.useQuery({ planId })
  return (
    <Modal title="Aplicado a atletas" onClose={onClose} footer={<Button variant="secondary" data-autofocus onClick={onClose}>Cerrar</Button>}>
      {q.isLoading ? <p role="status">Cargando…</p> : q.isError ? <p role="alert">No se pudo cargar quién lo tiene aplicado.</p> : (
        <>
          <p className="cons-muted">Cada atleta tiene su propia copia: editar esta plantilla no cambia lo ya aplicado.</p>
          <ul className="cons-usage">
            {(q.data?.athletes ?? []).map((a) => (
              <li key={a.athleteId}><span>{a.name}</span><small>{a.sessions} {a.sessions === 1 ? "sesión activa" : "sesiones activas"}</small></li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  )
}
