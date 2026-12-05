"use client"

// Zonas del equipo (V36–V41): por atleta y disciplina, la referencia (FTP, ritmo umbral, CSS) en grande, la barra
// de zonas a escala y la antigüedad. "Viejas" depende solo de la fecha de la última versión (más de 8 semanas),
// no del modelo de carga. Clic en una fila abre la pestaña Zonas del expediente.

import { Button, Card, Pill, Reveal, Skeleton, Table, ZoneBar } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { trpc } from "@/lib/trpc/client"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { initials, type DashboardHome } from "../inicio/inicio-logic"
import "../inicio/inicio.css"
import { asZoneCount, ageText, buildZoneRows, matchesZoneFilter, sortByZoneUrgency, teamAgeSummary, type ZoneFilter, type ZoneRowData, type ZonesList } from "../atletas/[athleteId]/tabs/zonas-logic"
import "../atletas/[athleteId]/tabs/zonas.css"

const FILTERS: { key: ZoneFilter; label: string }[] = [{ key: "all", label: "Todas" }, { key: "old", label: "Viejas" }, { key: "none", label: "Sin zonas" }]

export function ZonasEquipoView({ teamId }: { teamId: string }) {
  const router = useRouter()
  const [filter, setFilter] = useState<ZoneFilter>("all")
  const homeQ = trpc.dashboard.home.useQuery({ teamId })
  const modelQ = trpc.loadModel.get.useQuery({ teamId })
  const home = homeQ.data as DashboardHome | undefined
  const athletes = (home?.athletes ?? []).map((a) => ({ athleteId: a.athleteId, name: a.name }))
  const zoneQs = trpc.useQueries((t) => athletes.map((a) => t.zones.list({ teamId, athleteId: a.athleteId })))
  const modelCount = modelQ.data?.model?.zoneCount ?? null

  if (homeQ.isLoading) return <TableSkeleton />
  if (homeQ.isError || !home) {
    return (
      <Card className="zn-state" aria-label="Error al cargar zonas">
        <b>No se pudieron cargar las zonas del equipo</b>
        <div><Button variant="secondary" onClick={() => { void homeQ.refetch(); void modelQ.refetch() }}>Reintentar</Button></div>
      </Card>
    )
  }
  if (athletes.length === 0) {
    return <Card className="zn-state"><b>Aún no hay atletas</b><p className="zn-muted">Cuando se unan atletas al equipo verás aquí sus zonas.</p></Card>
  }
  if (zoneQs.some((q) => q.isLoading)) return <TableSkeleton />

  const data = athletes.map((a, i) => {
    const q = zoneQs[i]
    return { ...a, failed: !!q?.isError, rows: q?.data ? buildZoneRows(q.data as unknown as ZonesList, modelCount, home.today) : [] }
  })
  const withCount = (f: ZoneFilter) => data.filter((d) => !d.failed && matchesZoneFilter(d.rows, f)).length
  const sorted = sortByZoneUrgency(data).filter((d) => d.failed || matchesZoneFilter(d.rows, filter))
  const open = (id: string) => router.push(`/teams/${teamId}/coach/atletas/${id}?tab=Zonas`)

  return (
    <Reveal>
      <p className="zt-summary" role="status">{teamAgeSummary(data.length, withCount("old"), withCount("none"))}</p>
      <div className="ci-chips zt-filters" role="group" aria-label="Filtrar atletas">
        {FILTERS.map((f) => (
          <Pill key={f.key} variant={filter === f.key ? "active" : "neutral"} onClick={() => setFilter(f.key)}>{f.label} · {withCount(f.key)}</Pill>
        ))}
      </div>
      {sorted.length === 0 ? (
        <Card className="zn-state"><b>Ningún atleta coincide</b><div><Button variant="secondary" onClick={() => setFilter("all")}>Ver todas</Button></div></Card>
      ) : (
        <Table label="Zonas por atleta y disciplina" className="zt-wrap">
          <thead>
            <tr>
              <th scope="col">Atleta</th><th scope="col">Disciplina</th><th scope="col">Referencia</th><th scope="col">Zonas</th><th scope="col">Antigüedad</th>
            </tr>
          </thead>
          {sorted.map((a) => (
            <tbody key={a.athleteId}>
              {a.failed || a.rows.length === 0 ? (
                <tr className="ci-clickable" onClick={() => open(a.athleteId)}>
                  <Who name={a.name} id={a.athleteId} teamId={teamId} />
                  <td colSpan={4}>{a.failed ? <span className="zn-muted">No se pudieron cargar sus zonas.</span> : <span className="zt-chip zt-chip-none">Sin zonas</span>}</td>
                </tr>
              ) : a.rows.map((r, i) => (
                <tr key={r.discipline} className="ci-clickable" onClick={() => open(a.athleteId)}>
                  {i === 0 ? <Who name={a.name} id={a.athleteId} teamId={teamId} /> : <td className="zt-who zt-who-cont" aria-hidden />}
                  <td><span className="zn-disc"><i className="zn-dot" style={{ background: DISCIPLINE_VAR[r.discipline] }} />{r.label}</span></td>
                  <td>{r.reference ? <span className="zt-ref"><RefValue value={r.reference.value} /><span className="zn-refname">{r.reference.name}</span></span> : <span className="zn-muted">Sin referencia</span>}</td>
                  <td className="zt-bar"><Bar row={r} /></td>
                  <td><Age row={r} /></td>
                </tr>
              ))}
            </tbody>
          ))}
        </Table>
      )}
    </Reveal>
  )
}

function Who({ name, id, teamId }: { name: string; id: string; teamId: string }) {
  return (
    <td className="zt-who">
      <span className="ci-who">
        <span className="ci-avatar" aria-hidden>{initials(name)}</span>
        <span className="ci-who-text"><a href={`/teams/${teamId}/coach/atletas/${id}?tab=Zonas`} onClick={(e) => e.stopPropagation()}>{name}</a></span>
      </span>
    </td>
  )
}

/** Valor de referencia sin saltos de línea; la unidad ("/100 m", "W"…) va más pequeña. */
function RefValue({ value }: { value: string }) {
  const m = /^(\S+?)(\s*\/.*|\s+\S.*)$/.exec(value)
  return <b className="cu-num zt-refval">{m ? <>{m[1]}<small>{m[2]}</small></> : value}</b>
}

function Bar({ row }: { row: ZoneRowData }) {
  const count = asZoneCount(row.count)
  return count ? <ZoneBar count={count} limits={row.limits} unit={row.unit} label={`Zonas de ${row.label.toLowerCase()}`} height={24} /> : <span className="zn-muted">{row.count} zonas</span>
}

function Age({ row }: { row: ZoneRowData }) {
  return (
    <span className="zt-age">
      <span className="zn-muted">{ageText(row.ageWeeks)}</span>
      {row.old && <span className="zt-chip zt-chip-old">Viejas</span>}
    </span>
  )
}

function TableSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando zonas del equipo" className="zt-skel">
      <Skeleton width={320} height={20} />
      <Skeleton width={260} height={32} radius={999} />
      {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={52} />)}
    </div>
  )
}
