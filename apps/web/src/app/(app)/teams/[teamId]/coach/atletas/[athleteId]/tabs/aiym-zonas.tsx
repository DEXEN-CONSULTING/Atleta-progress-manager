"use client"

// Expediente · Zonas, método AIYM (D60): formulario con Z2/Z4/Z6, datos máximos y criterio de Z7–Z8 y Z9–Z10, vista
// previa de la tabla (zones.aiymPropose) y guardado como versión nueva (zones.aiymSave, append-only).

import { Button, Card, Pill } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { trpc } from "@/lib/trpc/client"
import { useMemo, useState } from "react"
import {
  buildAiymInput, emptyAiymForm, mainUnit, missingForCriteria, previewRows, Z78_OPTIONS, Z910_OPTIONS,
  type AiymDisc, type AiymForm, type AiymZoneOut, type Z78, type Z910,
} from "./aiym-logic"
import { describeZonesError, todayIso } from "./zonas-logic"
import "./zonas.css"

const DISCS: { value: AiymDisc; label: string }[] = [
  { value: "swim", label: "Natación" },
  { value: "bike", label: "Ciclismo" },
  { value: "run", label: "Carrera" },
]

type Group = "hr" | "main"

export function AiymZonesCard({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const utils = trpc.useUtils()
  const [disc, setDisc] = useState<AiymDisc>("run")
  const [forms, setForms] = useState<Record<AiymDisc, AiymForm>>({ swim: emptyAiymForm(), bike: emptyAiymForm(), run: emptyAiymForm() })
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null)
  const [effectiveFrom, setEffectiveFrom] = useState(todayIso())
  const [saved, setSaved] = useState<string | null>(null)
  const form = forms[disc]
  const built = useMemo(() => buildAiymInput(disc, form), [disc, form])
  const missing = missingForCriteria(form)

  const proposal = trpc.zones.aiymPropose.useQuery({ teamId, ...(preview as { discipline: AiymDisc }) }, { enabled: preview !== null, retry: false, refetchOnWindowFocus: false })
  const save = trpc.zones.aiymSave.useMutation({
    onSuccess: (r) => {
      setSaved(`Zonas guardadas (${r.zones.length} zonas) desde ${r.effectiveFrom}.`)
      void utils.zones.list.invalidate({ teamId, athleteId })
    },
  })

  const patch = (fn: (f: AiymForm) => AiymForm) => {
    setForms((all) => ({ ...all, [disc]: fn(all[disc]) }))
    setPreview(null)
    setSaved(null)
    save.reset()
  }
  const setAnchor = (g: Group, k: "z2" | "z4" | "z6", v: string) => patch((f) => ({ ...f, [g]: { ...f[g], [k]: v } }))
  const setField = (k: "max" | "oneMin" | "fiveSec" | "hrMax", v: string) => patch((f) => ({ ...f, [k]: v }))

  const data = preview !== null ? (proposal.data as { zones: AiymZoneOut[]; zoneCount: number; warnings: string[] } | undefined) : undefined
  const rows = data ? previewRows(disc, data.zones) : []
  const unit = mainUnit(disc)
  const pace = disc !== "bike"
  const hint = pace ? "m:ss" : "W"

  const anchorRow = (g: Group, label: string, ph: string) => (
    <div className="zn-aiym-row" role="group" aria-label={label}>
      <span className="zn-aiym-lab">{label}</span>
      {(["z2", "z4", "z6"] as const).map((k) => (
        <label key={k} className="zn-aiym-f">
          <span>{k.toUpperCase()}</span>
          <input className="zn-in" inputMode={g === "main" && pace ? "text" : "numeric"} placeholder={ph} value={form[g][k]} onChange={(e) => setAnchor(g, k, e.target.value)} />
        </label>
      ))}
    </div>
  )
  const dataField = (k: "max" | "oneMin" | "fiveSec", label: string) => (
    <label className="zn-aiym-f">
      <span>{label}</span>
      <input className="zn-in" placeholder={`${hint} (opcional)`} value={form[k]} onChange={(e) => setField(k, e.target.value)} />
    </label>
  )

  return (
    <Card aria-label="Zonas con método AIYM">
      <h3 className="zn-h">Zonas con método AIYM</h3>
      <p className="zn-muted">
        Captura Z2, Z4 y Z6 (cada una queda ±3 %). Z3 y Z5 son el hueco entre ellas y Z1 parte del 80 % de Z2. Las zonas 7 a 10 salen del criterio que elijas.
        Se guarda como versión nueva: la anterior se conserva.
      </p>
      <div className="zn-aiym-tabs" role="group" aria-label="Disciplina">
        {DISCS.map((d) => (
          <Pill key={d.value} variant={disc === d.value ? "active" : "neutral"} onClick={() => { setDisc(d.value); setPreview(null); setSaved(null); save.reset() }}>
            <i className="zn-dot" style={{ background: DISCIPLINE_VAR[d.value] }} /> {d.label}
          </Pill>
        ))}
      </div>

      {anchorRow("hr", "FC (lpm)", "lpm")}
      {anchorRow("main", disc === "bike" ? "Potencia (W)" : `Ritmo (${unit})`, hint)}
      <label className="zn-aiym-f">
        <span>FC máxima vista (opcional)</span>
        <input className="zn-in" inputMode="numeric" placeholder="lpm" value={form.hrMax} onChange={(e) => setField("hrMax", e.target.value)} />
      </label>

      <div className="zn-aiym-row">
        <label className="zn-aiym-f zn-aiym-sel">
          <span>Criterio Z7–Z8</span>
          <select className="zn-in" value={form.z7z8} onChange={(e) => patch((f) => ({ ...f, z7z8: e.target.value as Z78 }))}>
            {Z78_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="zn-aiym-f zn-aiym-sel">
          <span>Criterio Z9–Z10</span>
          <select className="zn-in" value={form.z9z10} onChange={(e) => patch((f) => ({ ...f, z9z10: e.target.value as Z910 }))}>
            {Z910_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>
      <div className="zn-aiym-row">
        {dataField("max", disc === "bike" ? "Potencia máxima" : "Velocidad máxima (ritmo)")}
        {dataField("oneMin", disc === "bike" ? "Potencia de 1 min" : "Marca de 1 min (ritmo)")}
        {dataField("fiveSec", disc === "bike" ? "Potencia de 5 s" : "Marca de 5 s (ritmo)")}
      </div>
      {missing.length > 0 && <p className="zn-warn" role="status">Falta {missing.join(" y ")}: sin ese dato solo se generan las zonas hasta donde alcance.</p>}

      <div className="zn-aiym-actions">
        <Button variant="secondary" disabled={!built.input} onClick={() => { setSaved(null); setPreview(built.input) }}>Vista previa</Button>
        {built.error && <span className="zn-muted">{built.error}</span>}
      </div>

      {preview !== null && proposal.isLoading && <p className="zn-muted" role="status">Calculando…</p>}
      {preview !== null && proposal.isError && <p className="zn-err" role="alert">{describeZonesError(proposal.error)}</p>}
      {data && (
        <>
          {data.warnings.map((w) => <p key={w} className="zn-warn" role="status">{w}</p>)}
          <table className="zn-cmp">
            <thead><tr><th>Zona</th><th>FC (lpm)</th><th>{disc === "bike" ? "Potencia" : `Ritmo ${unit}`}</th><th>RPE</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.zone}>
                  <th scope="row">Z{r.zone} <small>{r.label}</small></th>
                  <td>{r.hr}</td>
                  <td>{r.main}</td>
                  <td>{r.rpe}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="zn-aiym-actions">
            <label className="zn-aiym-f">
              <span>Vigente desde</span>
              <input className="zn-in" type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
            </label>
            <Button disabled={save.isPending || !effectiveFrom} onClick={() => save.mutate({ teamId, athleteId, ...(preview as { discipline: AiymDisc }), effectiveFrom })}>
              {save.isPending ? "Guardando…" : `Guardar ${data.zoneCount} zonas`}
            </Button>
          </div>
        </>
      )}
      {save.isError && <p className="zn-err" role="alert">{describeZonesError(save.error)}</p>}
      {saved && <p className="zn-muted" role="status">{saved}</p>}
    </Card>
  )
}
