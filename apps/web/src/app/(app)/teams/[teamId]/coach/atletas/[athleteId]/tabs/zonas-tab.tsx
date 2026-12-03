"use client"

// Expediente del atleta · pestaña Zonas (T1.5, V36–V41): tabla unificada por disciplina con la barra de zonas
// a escala (solo lectura), umbrales, fecha/versión y aviso de "zonas viejas" si el nº de zonas del atleta
// no coincide con el del modelo del equipo. Consume `zones.list` y `loadModel.get`; no escribe.

import { Card, Pill, ZoneBar } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { trpc } from "@/lib/trpc/client"
import { formatEffectiveFrom } from "../../../ajustes/status"
import { asZoneCount, buildZoneRows, staleMessage, type ZoneRowData, type ZonesList } from "./zonas-logic"
import "./zonas.css"

export function ZonasTab({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const listQ = trpc.zones.list.useQuery({ teamId, athleteId })
  const modelQ = trpc.loadModel.get.useQuery({ teamId })

  if (listQ.isLoading || modelQ.isLoading) {
    return (
      <Card aria-label="Cargando zonas" className="zn-state">
        <div className="zn-skel" /><div className="zn-skel" />
      </Card>
    )
  }
  if (listQ.isError || modelQ.isError || !listQ.data) {
    return (
      <Card className="zn-state" aria-label="Error al cargar zonas">
        <b>No se pudieron cargar las zonas</b>
        <p className="zn-muted">Revisa tu conexión e inténtalo de nuevo.</p>
        <div><Pill onClick={() => { void listQ.refetch(); void modelQ.refetch() }}>Reintentar</Pill></div>
      </Card>
    )
  }

  const modelCount = modelQ.data?.model?.zoneCount ?? null
  const rows = buildZoneRows(listQ.data as unknown as ZonesList, modelCount)
  if (rows.length === 0) {
    return (
      <Card className="zn-state">
        <b>Este atleta aún no tiene zonas</b>
        <p className="zn-muted">Se guardan desde la API al configurar sus referencias; aquí aparecerán por disciplina.</p>
      </Card>
    )
  }
  const warn = staleMessage(rows, modelCount)
  return (
    <div className="zn-stack">
      {warn && <p className="zn-warn" role="status">{warn}</p>}
      <Card>
        <div className="zn-table">
          {rows.map((r) => <ZoneRow key={r.discipline} row={r} />)}
        </div>
      </Card>
    </div>
  )
}

export function ZoneRow({ row, compact = false }: { row: ZoneRowData; compact?: boolean }) {
  const count = asZoneCount(row.count)
  const bar = count ? <ZoneBar count={count} limits={row.limits} unit={row.unit} label={`Zonas de ${row.label.toLowerCase()}`} height={compact ? 22 : 34} /> : <p className="zn-muted">{row.count} zonas (sin barra para este número)</p>
  if (compact) return bar
  return (
    <section className="zn-row" aria-label={row.label}>
      <div className="zn-head">
        <span className="zn-disc"><i className="zn-dot" style={{ background: DISCIPLINE_VAR[row.discipline] }} />{row.label}</span>
        {row.reference ? (
          <span><span className="zn-ref">{row.reference.value}</span> <span className="zn-refname">{row.reference.name}</span></span>
        ) : (
          <span className="zn-muted">Sin referencia guardada</span>
        )}
        {row.stale && <span className="zn-tag">Zonas viejas · {row.count} zonas</span>}
        <span className="zn-meta">
          Desde {formatEffectiveFrom(row.effectiveFrom)}{row.version ? ` · versión ${row.version}` : ""}
        </span>
      </div>
      {bar}
      <ul className="zn-thr">
        {row.thresholds.map((t) => <li key={t.zone}><b>Z{t.zone}</b> {t.text ?? "—"}</li>)}
      </ul>
    </section>
  )
}
