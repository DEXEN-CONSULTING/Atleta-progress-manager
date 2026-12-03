"use client"

// Sección Zonas de Ajustes (T2.3, V46): nº de zonas del equipo (5/7/8). Cambiarlo muestra el impacto
// (loadModel.previewZoneChange) y se confirma con loadModel.remap: versión nueva con puntajes reinterpolados.
// El remap NO toca las zonas de los atletas: quedan "por actualizar" hasta que se recalculen.

import { Pill } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { ZONE_COUNTS } from "@atleta/endurance"
import { useState } from "react"
import { formatEffectiveFrom } from "../status"
import { type ImpactAthlete, describeVersions, formatScore, impactSummary, plural, scoreRows, zoneOptions } from "./logic"
import "./zonas.css"

export function ZonasSection({ teamId }: { teamId: string }) {
  const utils = trpc.useUtils()
  const q = trpc.loadModel.get.useQuery({ teamId })
  const model = q.data?.model ?? null
  const [target, setTarget] = useState<number | null>(null)
  const [done, setDone] = useState<number | null>(null)

  // Atletas "por actualizar" hoy: los que tienen zonas con otro nº que el del modelo vigente.
  const stale = trpc.loadModel.previewZoneChange.useQuery(
    { teamId, zoneCount: (model?.zoneCount ?? 5) as 5 | 7 | 8 },
    { enabled: !!model },
  )
  const preview = trpc.loadModel.previewZoneChange.useQuery(
    { teamId, zoneCount: (target ?? 5) as 5 | 7 | 8 },
    { enabled: !!model && target !== null },
  )
  const remap = trpc.loadModel.remap.useMutation({
    onSuccess: async (_d, vars) => {
      setDone(vars.zoneCount)
      setTarget(null)
      await Promise.all([utils.loadModel.get.invalidate({ teamId }), utils.loadModel.previewZoneChange.invalidate()])
    },
  })

  if (q.isLoading) return <p className="cu-ajustes-p">Cargando…</p>
  if (q.isError) return <p className="cu-ajustes-p">No se pudo leer el modelo de carga.</p>

  if (!model) {
    return (
      <>
        <h2 className="cu-ajustes-h">Zonas</h2>
        <div className="cu-zonas-box">
          <b>Aún no hay modelo de carga</b>
          <p className="cu-ajustes-p">
            El número de zonas se define al crear el modelo en Carga (ECOs). Créalo primero ahí; después podrás cambiarlo desde aquí.
          </p>
        </div>
      </>
    )
  }

  const staleAthletes: ImpactAthlete[] = stale.data?.affectedAthletes ?? []
  const closeDialog = () => {
    if (!remap.isPending) {
      setTarget(null)
      remap.reset()
    }
  }

  return (
    <>
      <h2 className="cu-ajustes-h">Zonas</h2>
      <p className="cu-ajustes-p">
        Número de zonas del equipo: {model.zoneCount}. Vigente desde {formatEffectiveFrom(model.effectiveFrom)}.
      </p>

      <div className="cu-zonas-row" role="group" aria-label="Número de zonas">
        <span className="cu-zonas-label">Número de zonas</span>
        {zoneOptions(ZONE_COUNTS, model.zoneCount).map((o) => (
          <Pill
            key={o.count}
            variant={o.current ? "active" : "neutral"}
            onClick={() => {
              if (o.current) return
              setDone(null)
              remap.reset()
              setTarget(o.count)
            }}
          >
            {o.count}
          </Pill>
        ))}
      </div>
      {done !== null && !target && (
        <p className="cu-zonas-ok" role="status">
          Ahora el equipo usa {done} zonas. Los puntajes se reinterpolaron en una versión nueva.
        </p>
      )}

      <section className="cu-zonas-box" aria-label="Puntajes vigentes">
        <h3 className="cu-zonas-h3">Puntajes por zona vigentes</h3>
        <ul className="cu-zonas-list">
          {scoreRows(model.zoneScores).map((r) => (
            <li key={r.zone}>
              <span>Z{r.zone}</span>
              <span>{formatScore(r.score)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="cu-zonas-box" aria-label="Atletas por actualizar">
        <h3 className="cu-zonas-h3">Atletas con zonas por actualizar</h3>
        {stale.isLoading && <p className="cu-zonas-hint">Cargando…</p>}
        {stale.isError && <p className="cu-zonas-err">No se pudo leer el estado de las zonas de los atletas.</p>}
        {stale.data && staleAthletes.length === 0 && <p className="cu-zonas-hint">Todos los atletas con zonas usan {model.zoneCount} zonas.</p>}
        {staleAthletes.length > 0 && (
          <ul className="cu-zonas-list">
            {staleAthletes.map((a) => (
              <li key={a.athleteId}>
                <span>
                  {a.name} <span className="cu-zonas-tag">Por actualizar</span>
                </span>
                <span>{describeVersions(a)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {target !== null && (
        <div className="cu-zonas-backdrop">
          <div className="cu-zonas-dialog" role="dialog" aria-modal="true" aria-labelledby="zonas-dlg-t">
            <h3 className="cu-ajustes-h" id="zonas-dlg-t">
              Cambiar de {model.zoneCount} a {target} zonas
            </h3>
            {preview.isLoading && <p className="cu-ajustes-p">Calculando impacto…</p>}
            {preview.isError && <p className="cu-zonas-err" role="alert">No se pudo calcular el impacto. Intenta de nuevo.</p>}
            {preview.data && (
              <>
                <div>
                  <h4 className="cu-zonas-h3">Puntajes reinterpolados</h4>
                  <p className="cu-zonas-hint">Se crea una versión nueva; la actual se conserva.</p>
                  <ul className="cu-zonas-list">
                    {scoreRows(preview.data.reinterpolatedScores).map((r) => (
                      <li key={r.zone}>
                        <span>Z{r.zone}</span>
                        <span>
                          {formatScore(r.score)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="cu-zonas-h3">Impacto en atletas</h4>
                  <p className="cu-ajustes-p">{impactSummary(preview.data.affectedAthletes, target)}</p>
                  {preview.data.affectedAthletes.length > 0 && (
                    <ul className="cu-zonas-list">
                      {preview.data.affectedAthletes.map((a) => (
                        <li key={a.athleteId}>
                          <span>{a.name}</span>
                          <span>{describeVersions(a)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="cu-zonas-hint">
                    Las zonas de cada atleta no cambian: quedan marcadas "Por actualizar" hasta que las recalcules con {plural(target, "zona", "zonas")}.
                  </p>
                </div>
              </>
            )}
            {remap.isError && <p className="cu-zonas-err" role="alert">{remap.error.message}</p>}
            <div className="cu-zonas-actions">
              <Pill
                variant="cta"
                disabled={!preview.data || remap.isPending}
                onClick={() => remap.mutate({ teamId, zoneCount: target as 5 | 7 | 8 })}
              >
                {remap.isPending ? "Aplicando…" : `Confirmar cambio a ${target} zonas`}
              </Pill>
              <Pill disabled={remap.isPending} onClick={closeDialog}>
                Cancelar
              </Pill>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
