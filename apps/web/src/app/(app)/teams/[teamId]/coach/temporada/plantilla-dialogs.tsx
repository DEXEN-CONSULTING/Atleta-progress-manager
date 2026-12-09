"use client"

// Plantilla de temporada (T4.5, V50): guardar la temporada de un atleta como plantilla y aplicar una plantilla a atletas.
// Cada atleta recibe su propia copia (V22); editar o borrar la plantilla no cambia lo ya aplicado (V33).

import { Button, Modal, Pill, toast, useConfirm, useUnsavedGuard } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { useMemo, useState, type ReactNode } from "react"
import { nextMonday } from "../aplicar/aplicar-logic"
import "../aplicar/aplicar.css"
import "./plantilla.css"
import {
  VISIBILITY_LABEL, athleteChoices, buildAnchor, canApply, canSaveTemplate, describeTemplateError, rangeText, resultSummary, sortTemplates, structureSummary,
  suggestedTemplateName, type AnchorMode, type ApplyResult, type TemplateRow,
} from "./plantilla-logic"

/** Diálogo de formularios de temporada: Modal compartido (Esc, scrim y Atrás cierran; foco atrapado). */
export function Dialog({ label, onClose, children, footer }: { label: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  return <Modal title={label} onClose={onClose} footer={footer}>{children}</Modal>
}

/** Vista del atleta: guarda su temporada como plantilla (nombre y visibilidad). */
export function GuardarPlantillaButton({ teamId, seasonId, seasonName }: { teamId: string; seasonId: string; seasonName: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>Guardar como plantilla</Button>
      {open && <GuardarDialog teamId={teamId} seasonId={seasonId} seasonName={seasonName} onClose={() => setOpen(false)} />}
    </>
  )
}

function GuardarDialog({ teamId, seasonId, seasonName, onClose }: { teamId: string; seasonId: string; seasonName: string; onClose: () => void }) {
  const create = trpc.seasonTemplates.createFromSeason.useMutation()
  const utils = trpc.useUtils()
  const [name, setName] = useState(() => suggestedTemplateName(seasonName))
  const [visibility, setVisibility] = useState<"personal" | "team">("personal")
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<TemplateRow | null>(null)
  const check = canSaveTemplate(name)
  const dirty = !saved && (name !== suggestedTemplateName(seasonName) || visibility !== "personal")

  const save = async (): Promise<boolean> => {
    setError(null)
    try {
      setSaved((await create.mutateAsync({ teamId, seasonId, name: name.trim(), visibility })) as unknown as TemplateRow)
      void utils.seasonTemplates.list.invalidate({ teamId })
      return true
    } catch (e) {
      setError(describeTemplateError(e))
      return false
    }
  }
  const { guard, node: guardNode } = useUnsavedGuard(dirty, { label: "la plantilla", onSave: save, canSave: check.ok })
  const footer = saved
    ? <Button onClick={onClose}>Cerrar</Button>
    : <><Button variant="secondary" onClick={() => guard(onClose)}>Cancelar</Button><Button disabled={!check.ok || create.isPending} onClick={() => void save()}>{create.isPending ? "Guardando…" : "Guardar"}</Button></>

  return (
    <Dialog label="Guardar como plantilla" onClose={() => guard(onClose)} footer={footer}>
      {guardNode}
      {saved ? (
        <>
          <p role="status">Plantilla guardada: {saved.name}</p>
          <p className="apl-muted">{structureSummary(saved)}. La plantilla es una copia: cambiar la temporada después no la modifica.</p>
        </>
      ) : (
        <>
          <p className="apl-muted">Convierte las fases, competencias y bloques de plan de esta temporada en semanas relativas al inicio.</p>
          <div className="tpl-field">
            <label className="apl-lbl" htmlFor="tpl-name">Nombre</label>
            <input id="tpl-name" className="tpl-input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            {!check.ok && name.length > 0 && <p className="apl-err" role="alert">{check.reason}</p>}
          </div>
          <div className="tpl-field">
            <span className="apl-lbl">Visibilidad</span>
            <div className="tpl-seg" role="group" aria-label="Visibilidad">
              {(["personal", "team"] as const).map((v) => (
                <Pill key={v} variant={visibility === v ? "active" : "neutral"} onClick={() => setVisibility(v)}>{VISIBILITY_LABEL[v]}</Pill>
              ))}
            </div>
            <p className="apl-muted">{visibility === "team" ? "Los demás coaches del equipo podrán aplicarla." : "Solo tú la verás hasta que la publiques."}</p>
          </div>
          {error && <p className="apl-err" role="alert">{error}</p>}
        </>
      )}
    </Dialog>
  )
}

/** Vista de equipo: aplica una plantilla a varios atletas. */
export function AplicarPlantillaButton({ teamId }: { teamId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>Aplicar plantilla</Button>
      {open && <AplicarDialog teamId={teamId} onClose={() => setOpen(false)} />}
    </>
  )
}

function useDeleteTemplate(teamId: string) {
  const utils = trpc.useUtils()
  return trpc.seasonTemplates.delete.useMutation({ onSuccess: () => { void utils.seasonTemplates.list.invalidate({ teamId }) } })
}

function AplicarDialog({ teamId, onClose }: { teamId: string; onClose: () => void }) {
  const listQ = trpc.seasonTemplates.list.useQuery({ teamId }, { retry: false })
  const membersQ = trpc.teams.members.useQuery({ teamId })
  const apply = trpc.seasonTemplates.applyTemplate.useMutation()
  const utils = trpc.useUtils()

  const [templateId, setTemplateId] = useState("")
  const [ids, setIds] = useState<string[]>([])
  const [mode, setMode] = useState<AnchorMode>("start")
  const [start, setStart] = useState(() => nextMonday(new Date().toISOString().slice(0, 10)))
  const [aDate, setADate] = useState("")
  const [results, setResults] = useState<ApplyResult[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const templates = useMemo(() => sortTemplates((listQ.data ?? []) as unknown as TemplateRow[]), [listQ.data])
  const template = templates.find((t) => t.id === templateId) ?? null
  const athletes = useMemo(() => athleteChoices(membersQ.data ?? []), [membersQ.data])
  const nameOf = (id: string) => athletes.find((a) => a.userId === id)?.name ?? "Atleta"
  const check = canApply({ template, athleteIds: ids, mode, startDate: start, competitionADate: aDate })
  const anchor = buildAnchor(mode, start, aDate)

  const dirty = !results && (templateId !== "" || ids.length > 0 || aDate !== "")
  const { guard, node: guardNode } = useUnsavedGuard(dirty, { label: "la aplicación de plantilla" })
  const { confirm, node: confirmNode } = useConfirm()
  const del = useDeleteTemplate(teamId)
  const askDeleteTemplate = async () => {
    if (!template) return
    const ok = await confirm({
      title: `¿Eliminar la plantilla «${template.name}»?`,
      body: "La plantilla desaparece de la lista y ya no se podrá aplicar. No se puede deshacer.",
      note: "Las temporadas ya aplicadas a atletas no cambian.",
      confirmLabel: "Eliminar plantilla",
    })
    if (!ok) return
    try { await del.mutateAsync({ teamId, templateId: template.id }); setTemplateId(""); toast(`Plantilla «${template.name}» eliminada`) } catch { toast("No se pudo eliminar la plantilla", { tone: "error" }) }
  }

  const run = async () => {
    if (!check.ok || !anchor) return
    setError(null)
    try {
      const res = await apply.mutateAsync({ teamId, templateId, athleteIds: ids, anchor })
      setResults(res.results as ApplyResult[])
      void utils.seasons.list.invalidate({ teamId })
      void utils.seasons.get.invalidate()
    } catch (e) {
      setError(describeTemplateError(e))
    }
  }

  if (results) {
    const sum = resultSummary(results)
    return (
      <Dialog label="Aplicar plantilla" onClose={onClose} footer={<Button onClick={onClose}>Cerrar</Button>}>
        <p role="status">{sum.text}</p>
        <ul data-stagger className="tpl-res" aria-label="Resultado por atleta">
          {results.map((r) => (
            <li key={r.athleteId}>
              <b>{nameOf(r.athleteId)}</b>
              {r.status === "created" ? <small>Temporada creada</small> : <small className="tpl-bad">{r.message}</small>}
            </li>
          ))}
        </ul>
      </Dialog>
    )
  }

  return (
    <Dialog label="Aplicar plantilla" onClose={() => guard(onClose)}
      footer={<><Button variant="secondary" onClick={() => guard(onClose)}>Cancelar</Button><Button disabled={!check.ok || apply.isPending} onClick={() => void run()}>{apply.isPending ? "Aplicando…" : "Aplicar"}</Button></>}>
      {guardNode}
      {confirmNode}
      <p className="apl-muted">Cada atleta recibe su propia temporada y planes: editarlos después no cambia la plantilla ni a los demás.</p>
      <div className="tpl-field">
        <label className="apl-lbl" htmlFor="tpl-pick">Plantilla</label>
        {listQ.isLoading ? <p className="apl-muted" role="status">Cargando plantillas…</p> : listQ.isError ? (
          <p className="apl-err" role="alert">No se pudieron cargar las plantillas. <Button variant="secondary" onClick={() => void listQ.refetch()}>Reintentar</Button></p>
        ) : templates.length === 0 ? (
          <p className="apl-muted">Aún no hay plantillas. Abre la temporada de un atleta y usa “Guardar como plantilla”.</p>
        ) : (
          <select id="tpl-pick" className="tpl-input" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            <option value="">Elige una plantilla…</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name} · {VISIBILITY_LABEL[t.visibility]}</option>)}
          </select>
        )}
        {template && (
          <p className="apl-muted">
            {structureSummary(template)}{" "}
            <Button variant="danger-ghost" disabled={del.isPending} onClick={() => void askDeleteTemplate()}>Eliminar plantilla</Button>
          </p>
        )}
      </div>

      <div className="tpl-field">
        <span className="apl-lbl">Inicio</span>
        <div className="tpl-seg" role="group" aria-label="Cómo fijar las fechas">
          <Pill variant={mode === "start" ? "active" : "neutral"} onClick={() => setMode("start")}>Por fecha de inicio</Pill>
          <Pill variant={mode === "competition" ? "active" : "neutral"} onClick={() => setMode("competition")}>Por fecha de la A</Pill>
        </div>
        {mode === "start" ? (
          <input className="apl-date" type="date" aria-label="Fecha de inicio" value={start} onChange={(e) => setStart(e.target.value)} />
        ) : (
          <input className="apl-date" type="date" aria-label="Fecha de la competencia A" value={aDate} onChange={(e) => setADate(e.target.value)} />
        )}
      </div>

      <div className="tpl-field">
        <span className="apl-lbl">Atletas ({ids.length} elegidos)</span>
        {membersQ.isLoading ? <p className="apl-muted" role="status">Cargando atletas…</p> : athletes.length === 0 ? <p className="apl-muted">El equipo aún no tiene atletas.</p> : (
          <ul data-stagger className="tpl-pick" aria-label="Atletas del equipo">
            {athletes.map((a) => (
              <li key={a.userId}>
                <label>
                  <input type="checkbox" checked={ids.includes(a.userId)} onChange={() => setIds((v) => (v.includes(a.userId) ? v.filter((x) => x !== a.userId) : [...v, a.userId]))} />
                  {a.name}
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      {check.preview && (
        <div className="tpl-sum" aria-label="Resumen">
          <b>{ids.length} {ids.length === 1 ? "temporada" : "temporadas"} · {rangeText(check.preview)}</b>
          <span>{check.preview.weeks} semanas{check.preview.aDate ? ` · competencia A el ${check.preview.aDate}` : ""}</span>
        </div>
      )}
      {!check.ok && check.reason && template && ids.length > 0 && <p className="apl-err" role="alert">{check.reason}</p>}
      {error && <p className="apl-err" role="alert">{error}</p>}
    </Dialog>
  )
}
