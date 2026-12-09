"use client"

// Expediente del atleta · pestaña Zonas (T1.5, V36–V41): tabla unificada por disciplina con la barra de zonas
// a escala (solo lectura), umbrales, fecha/versión y aviso de "zonas viejas" si el nº de zonas del atleta
// no coincide con el del modelo del equipo. Consume `zones.list` y `loadModel.get`; no escribe.

import { Button, Card, Modal, Reveal, Skeleton, ZoneBar, useUnsavedGuard } from "@/components/coach-ui"
import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { useState } from "react"
import { useTeamZoneMethod } from "@/lib/team-zone-method"
import { formatEffectiveFrom } from "../../../ajustes/status"
import { AiymZonesCard } from "./aiym-zonas"
import {
  asZoneCount, buildProposalRows, buildTestRows, buildZoneRows, describeZonesError, editZone, formatEditValue, oldZonesMessage, primaryKeys, staleMessage, todayIso,
  zonesChanged, zonesEditError, type ProposalLike, type ProposalZone, type TestLike, type TestRowData, type ZoneRowData, type ZonesList,
} from "./zonas-logic"
import "./zonas.css"

export function ZonasTab({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const listQ = trpc.zones.list.useQuery({ teamId, athleteId })
  const modelQ = trpc.loadModel.get.useQuery({ teamId })
  const { isAiym } = useTeamZoneMethod(teamId)

  if (listQ.isLoading || modelQ.isLoading) {
    return (
      <Card aria-label="Cargando zonas" className="zn-state">
        <Skeleton height={120} radius={16} /><Skeleton height={120} radius={16} />
      </Card>
    )
  }
  if (listQ.isError || modelQ.isError || !listQ.data) {
    return (
      <Card className="zn-state" aria-label="Error al cargar zonas">
        <b>No se pudieron cargar las zonas</b>
        <p className="zn-muted">Revisa tu conexión e inténtalo de nuevo.</p>
        <div><Button variant="secondary" onClick={() => { void listQ.refetch(); void modelQ.refetch() }}>Reintentar</Button></div>
      </Card>
    )
  }

  const modelCount = modelQ.data?.model?.zoneCount ?? null
  const rows = buildZoneRows(listQ.data as unknown as ZonesList, modelCount, todayIso())
  if (rows.length === 0) {
    return (
      <div className="zn-stack">
      {isAiym && <AiymZonesCard teamId={teamId} athleteId={athleteId} />}
      <Card className="zn-state">
        <b>Este atleta aún no tiene zonas</b>
        <p className="zn-muted">Se guardan desde la API al configurar sus referencias; aquí aparecerán por disciplina.</p>
      </Card>
      <TestsSection teamId={teamId} athleteId={athleteId} />
      </div>
    )
  }
  const warn = staleMessage(rows, modelCount)
  const oldWarn = oldZonesMessage(rows)
  return (
    <div className="zn-stack">
      {warn && <p className="zn-warn" role="status">{warn}</p>}
      {oldWarn && <p className="zn-warn" role="status">{oldWarn}</p>}
      {isAiym && <AiymZonesCard teamId={teamId} athleteId={athleteId} />}
      <Reveal index={0}><Card>
        <div className="zn-table">
          {rows.map((r) => <ZoneRow key={r.discipline} row={r} />)}
        </div>
      </Card></Reveal>
      <Reveal index={1}><TestsSection teamId={teamId} athleteId={athleteId} /></Reveal>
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
        {row.old && <span className="zn-tag">Zonas viejas · {row.ageWeeks ?? "8+"} sem</span>}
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

// Tests hechos del atleta (flag `seasons`): proponen zonas nuevas desde su dato (T4.3, V27)
function TestsSection({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const enabled = useFeature("seasons")
  const testsQ = trpc.tests.list.useQuery({ teamId, athleteId, status: "done" }, { enabled, retry: false })
  const [openId, setOpenId] = useState<string | null>(null)
  if (!enabled || testsQ.isLoading || testsQ.isError) return null
  const rows = buildTestRows(testsQ.data as unknown as TestLike[])
  if (rows.length === 0) return null
  return (
    <Card aria-label="Tests">
      <h3 className="zn-h">Tests</h3>
      <ul className="zn-tests" data-stagger>
        {rows.map((r) => (
          <li key={r.id} className="zn-test">
            <span className="zn-test-main">
              <b>{r.kindLabel}</b> · {r.disciplineLabel} · {formatEffectiveFrom(r.testDate)}
              {r.value && <> · <span className="zn-ref-sm">{r.value}</span></>}
            </span>
            {r.confirmed ? <span className="zn-tag zn-tag-ok">Zonas confirmadas</span> : r.canPropose ? (
              <Button variant="secondary" onClick={() => setOpenId(r.id)}>Proponer zonas</Button>
            ) : <span className="zn-muted">Sin propuesta para este test</span>}
          </li>
        ))}
      </ul>
      {openId && <ProposeDialog teamId={teamId} athleteId={athleteId} test={rows.find((r) => r.id === openId)!} onClose={() => setOpenId(null)} />}
    </Card>
  )
}

function ProposeDialog({ teamId, athleteId, test, onClose }: { teamId: string; athleteId: string; test: TestRowData; onClose: () => void }) {
  const utils = trpc.useUtils()
  const proposalQ = trpc.tests.proposeZones.useQuery({ teamId, testId: test.id }, { retry: false, refetchOnWindowFocus: false })
  const confirm = trpc.tests.confirmZones.useMutation()
  const [edited, setEdited] = useState<ProposalZone[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const data = proposalQ.data as unknown as (ProposalLike & { zoneCount: number; testDate: string }) | undefined
  const zones = edited ?? data?.proposed ?? []
  const rows = data ? buildProposalRows({ ...data, proposed: zones }) : []
  const invalid = data ? zonesEditError(data.discipline, zones) : null

  const dirty = !!data && edited !== null && zonesChanged(data.proposed, zones)
  const submit = async (): Promise<boolean> => {
    if (!data || invalid) return false
    setError(null)
    try {
      await confirm.mutateAsync({ teamId, testId: test.id, ...(zonesChanged(data.proposed, zones) ? { zones: zones as never } : {}) })
      void utils.zones.list.invalidate({ teamId, athleteId })
      void utils.tests.list.invalidate()
      onClose()
      return true
    } catch (e) {
      setError(describeZonesError(e))
      return false
    }
  }
  const { guard, node: guardNode } = useUnsavedGuard(dirty, { label: "los rangos de zonas", canSave: !invalid })

  return (
    <Modal title={`Zonas desde el test · ${test.kindLabel} ${test.value ?? ""}`.trim()} className="zn-dlg" onClose={() => guard(onClose)}
      footer={<><Button variant="secondary" onClick={() => guard(onClose)}>Cancelar</Button><Button disabled={!data || !!invalid || confirm.isPending} onClick={() => void submit()}>{confirm.isPending ? "Guardando…" : "Confirmar"}</Button></>}>
      {guardNode}
      <>
        {proposalQ.isLoading && <p className="zn-muted" role="status">Calculando propuesta…</p>}
        {proposalQ.isError && <p className="zn-err" role="alert">{describeZonesError(proposalQ.error)}</p>}
        {data && (
          <>
            <p className="zn-muted">Se guardan como versión nueva desde {formatEffectiveFrom(data.testDate)} ({data.zoneCount} zonas). Puedes ajustar los nuevos rangos.</p>
            <table className="zn-cmp">
              <thead><tr><th>Zona</th><th>Actual</th><th>Nuevo (mín)</th><th>Nuevo (máx)</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const z = zones.find((x) => x.zone === r.zone)!
                  const k = primaryKeys(data.discipline, z)
                  return (
                    <tr key={r.zone}>
                      <th scope="row">Z{r.zone} <small>{r.label}</small></th>
                      <td>{r.current ?? "—"}</td>
                      {(["min", "max"] as const).map((side) => (
                        <td key={side}>
                          <input
                            className="zn-in"
                            aria-label={`Zona ${r.zone} ${side === "min" ? "mínimo" : "máximo"}`}
                            defaultValue={formatEditValue(z[side === "min" ? k.min : k.max], k.pace)}
                            onBlur={(e) => setEdited(editZone(data.discipline, zones, r.zone, side, e.target.value))}
                          />
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </>
        )}
        {(invalid || error) && <p className="zn-err" role="alert">{invalid ?? error}</p>}
      </>
    </Modal>
  )
}
