"use client"

// Vista de equipo de zonas (T1.5, V39): una fila por atleta con su barra por disciplina; resalta a los
// "por actualizar" (nº de zonas distinto al del modelo del equipo, según loadModel.previewZoneChange).

import { Card, Pill } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import type { DashboardHome } from "../inicio/inicio-logic"
import { ZoneRow } from "../atletas/[athleteId]/tabs/zonas-tab"
import { OLD_ZONES_WEEKS, buildZoneRows, sortTeamZones, teamZonesSummary, type ZonesList } from "../atletas/[athleteId]/tabs/zonas-logic"
import "../atletas/[athleteId]/tabs/zonas.css"

export function ZonasEquipoView({ teamId }: { teamId: string }) {
  const homeQ = trpc.dashboard.home.useQuery({ teamId })
  const modelQ = trpc.loadModel.get.useQuery({ teamId })
  const modelCount = modelQ.data?.model?.zoneCount ?? null
  const impactQ = trpc.loadModel.previewZoneChange.useQuery(
    { teamId, zoneCount: (modelCount ?? 5) as 5 | 7 | 8 },
    { enabled: modelCount !== null },
  )

  if (homeQ.isLoading || modelQ.isLoading) {
    return <Card aria-label="Cargando zonas del equipo" className="zn-state"><div className="zn-skel" /><div className="zn-skel" /></Card>
  }
  if (homeQ.isError || modelQ.isError || !homeQ.data) {
    return (
      <Card className="zn-state" aria-label="Error al cargar zonas">
        <b>No se pudieron cargar las zonas del equipo</b>
        <div><Pill onClick={() => { void homeQ.refetch(); void modelQ.refetch() }}>Reintentar</Pill></div>
      </Card>
    )
  }
  const athletes = (homeQ.data as DashboardHome).athletes.map((a) => ({ athleteId: a.athleteId, name: a.name }))
  if (athletes.length === 0) {
    return <Card className="zn-state"><b>Aún no hay atletas</b><p className="zn-muted">Cuando se unan atletas al equipo verás aquí sus zonas.</p></Card>
  }
  const staleIds = new Set((impactQ.data?.affectedAthletes ?? []).map((a) => a.athleteId))
  const sorted = sortTeamZones(athletes, staleIds)
  return (
    <div className="zn-stack" style={{ marginTop: 16 }}>
      <p className={staleIds.size > 0 ? "zn-warn" : "zn-muted"} role="status">
        {modelCount === null ? "El equipo no tiene modelo de carga: no se puede saber qué zonas están viejas." : `${teamZonesSummary(athletes.length, staleIds.size)} Modelo del equipo: ${modelCount} zonas.`}
      </p>
      <Card>
        <div className="zn-team">
          {sorted.map((a) => (
            <TeamRow key={a.athleteId} teamId={teamId} athleteId={a.athleteId} name={a.name} stale={staleIds.has(a.athleteId)} modelCount={modelCount} today={(homeQ.data as DashboardHome).today} />
          ))}
        </div>
      </Card>
    </div>
  )
}

function TeamRow({ teamId, athleteId, name, stale, modelCount, today }: { teamId: string; athleteId: string; name: string; stale: boolean; modelCount: number | null; today: string }) {
  const q = trpc.zones.list.useQuery({ teamId, athleteId })
  const rows = q.data ? buildZoneRows(q.data as unknown as ZonesList, modelCount, today) : []
  return (
    <div className="zn-team-row" data-stale={stale}>
      <a className="zn-team-name" href={`/teams/${teamId}/coach/atletas/${athleteId}`}>
        {name}
        {stale && <span className="zn-tag">Por actualizar</span>}
        {rows.some((r) => r.old) && <span className="zn-tag">Zonas viejas · más de {OLD_ZONES_WEEKS} sem</span>}
      </a>
      <div className="zn-mini">
        {q.isLoading ? (
          <div className="zn-skel" style={{ height: 22 }} />
        ) : q.isError ? (
          <span className="zn-muted">No se pudieron cargar sus zonas.</span>
        ) : rows.length === 0 ? (
          <span className="zn-muted">Sin zonas guardadas</span>
        ) : (
          rows.map((r) => (
            <div className="zn-mini-line" key={r.discipline}>
              <span>{r.label}{r.stale ? ` · ${r.count}z` : ""}{r.old ? ` · ${r.ageWeeks ?? "8+"} sem` : ""}</span>
              <ZoneRow row={r} compact />
            </div>
          ))
        )}
      </div>
    </div>
  )
}
