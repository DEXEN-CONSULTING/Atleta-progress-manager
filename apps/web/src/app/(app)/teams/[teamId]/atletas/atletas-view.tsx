"use client"

import { Button, Card, Pill, Reveal, Skeleton, Table } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { useFeature } from "@/lib/features"
import { useTeamSportMode } from "@/lib/team-mode"
import { trpc } from "@/lib/trpc/client"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { DISCIPLINE_NAME, initials, mesoText, nextEventText, type HomeDiscipline } from "../coach/inicio/inicio-logic"
import "../coach/inicio/inicio.css"
import { NO_FILTERS, PAGE_SIZE, buildRows, countLabel, filterRows, filtersFromParams, filtersToParams, lastActivityText, type DirectoryRow, type Filters } from "./atletas-logic"
import "./atletas.css"

const DISCIPLINES: HomeDiscipline[] = ["strength", "swim", "bike", "run"]

export function AtletasView({ teamId }: { teamId: string }) {
  const router = useRouter()
  const { isMultisport } = useTeamSportMode(teamId)
  const hasEndurance = useFeature("endurance")
  const rich = isMultisport && hasEndurance
  const members = trpc.teams.members.useQuery({ teamId })
  const home = trpc.dashboard.home.useQuery({ teamId }, { enabled: rich, staleTime: 60_000 })
  const [f, setF] = useState<Filters>(() => (typeof window === "undefined" ? filtersFromParams(() => null) : filtersFromParams((k) => new URLSearchParams(window.location.search).get(k))))
  useEffect(() => {
    const qs = filtersToParams(f).toString()
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}`
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", next)
  }, [f])
  const [shown, setShown] = useState(PAGE_SIZE)
  const invite = `/teams/${teamId}/equipo`

  if (members.isLoading || (rich && home.isLoading)) {
    return (
      <div aria-busy="true" aria-label="Cargando atletas" style={{ display: "grid", gap: 10 }}>
        <Skeleton width={220} height={32} />
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={48} />)}
      </div>
    )
  }
  if (members.isError) {
    return (
      <Card>
        <p className="ci-muted">No pudimos cargar a tus atletas.</p>
        <div><Button variant="secondary" onClick={() => members.refetch()}>Reintentar</Button></div>
      </Card>
    )
  }

  const all = buildRows(members.data ?? [], rich ? home.data : null)
  if (all.length === 0) {
    return (
      <Reveal>
        <Card className="at-empty">
          <strong>Aún no tienes atletas</strong>
          <p className="ci-muted">Invítalos con un enlace para asignarles entrenamientos y ver su progreso.</p>
          <Button href={invite}>Invitar atleta</Button>
        </Card>
      </Reveal>
    )
  }
  const rows = filterRows(all, f)
  const set = (p: Partial<Filters>) => { setF((c) => ({ ...c, ...p })); setShown(PAGE_SIZE) }
  const visible = rows.slice(0, shown)

  return (
    <Reveal>
      <div className="at-head">
        <span className="at-count" aria-live="polite">{countLabel(rows.length)}{rows.length !== all.length ? ` de ${all.length}` : ""}</span>
        <Button href={invite}>Invitar atleta</Button>
      </div>
      <div className="at-tools">
        <input className="at-search" type="search" placeholder="Buscar por nombre o correo" aria-label="Buscar atleta" value={f.query} onChange={(e) => set({ query: e.target.value })} />
        {rich && (
          <div className="ci-chips" role="group" aria-label="Filtros">
            {DISCIPLINES.map((d) => (
              <Pill key={d} variant={f.discipline === d ? "active" : "neutral"} onClick={() => set({ discipline: f.discipline === d ? null : d })}>{DISCIPLINE_NAME[d]}</Pill>
            ))}
            <Pill variant={f.status === "active" ? "active" : "neutral"} onClick={() => set({ status: f.status === "active" ? null : "active" })}>Activo</Pill>
            <Pill variant={f.status === "no_plan" ? "active" : "neutral"} onClick={() => set({ status: f.status === "no_plan" ? null : "no_plan" })}>Sin plan</Pill>
            <Pill variant={f.attention ? "active" : "neutral"} onClick={() => set({ attention: !f.attention })}>Requiere atención</Pill>
          </div>
        )}
      </div>
      {rows.length === 0 ? (
        <Card className="at-empty">
          <p className="ci-muted">Ningún atleta coincide con los filtros.</p>
          <Button variant="secondary" onClick={() => { setF(NO_FILTERS); setShown(PAGE_SIZE) }}>Limpiar filtros</Button>
        </Card>
      ) : (
        <>
          <Table label="Atletas del equipo" className="ci-tbl">
            <thead>
              <tr>
                <th scope="col">Atleta</th>
                {rich && <><th scope="col">Disciplinas</th><th scope="col">Cumplimiento semana</th><th scope="col">Mesociclo</th><th scope="col">Próxima competencia</th><th scope="col">Última actividad</th></>}
              </tr>
            </thead>
            <tbody data-stagger>
              {visible.map((r) => <Row key={r.athleteId} r={r} teamId={teamId} rich={rich} today={home.data?.today ?? ""} onOpen={(id) => router.push(`/teams/${teamId}/coach/atletas/${id}`)} />)}
            </tbody>
          </Table>
          {shown < rows.length && <div className="at-more"><Button variant="secondary" onClick={() => setShown((s) => s + PAGE_SIZE)}>Mostrar más</Button></div>}
        </>
      )}
    </Reveal>
  )
}

function Row({ r, teamId, rich, today, onOpen }: { r: DirectoryRow; teamId: string; rich: boolean; today: string; onOpen: (id: string) => void }) {
  return (
    <tr className="ci-clickable" onClick={() => onOpen(r.athleteId)}>
      <td>
        <span className="ci-who">
          <span className="ci-avatar" aria-hidden>{initials(r.name)}</span>
          <span className="ci-who-text">
            <Link href={`/teams/${teamId}/coach/atletas/${r.athleteId}`} onClick={(e) => e.stopPropagation()}>{r.name}</Link>
            {r.name !== r.email && <span className="ci-muted ci-clip">{r.email}</span>}
          </span>
        </span>
      </td>
      {rich && (
        <>
          <td>
            {r.disciplines.length === 0 ? <span className="ci-muted">—</span> : (
              <span className="ci-dots" aria-label={r.disciplines.map((d) => DISCIPLINE_NAME[d]).join(", ")}>
                {r.disciplines.map((d) => <span key={d} className="ci-dot" style={{ background: DISCIPLINE_VAR[d] }} />)}
              </span>
            )}
          </td>
          <td>
            {r.compliance === null ? <span className="ci-muted">Sin datos</span> : (
              <><span className="at-bar" aria-hidden><i style={{ width: `${Math.max(0, Math.min(100, r.compliance))}%` }} /></span><b className="cu-num">{Math.round(r.compliance)}%</b></>
            )}
          </td>
          <td className="ci-muted">{mesoText(r.mesocycle, r.upcomingMesocycle)}</td>
          <td className="ci-muted">{nextEventText(r.nextEvent, today) ?? "Sin competencia"}</td>
          <td className="ci-muted">{lastActivityText(r.lastActivity)}</td>
        </>
      )}
    </tr>
  )
}
