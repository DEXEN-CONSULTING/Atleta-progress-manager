"use client"

// Sección Carga (ECOs) de Ajustes (T2.2, V45): tabla de puntajes por zona, factores por disciplina,
// vigencia, estado vacío (sRPE) y vista previa en vivo. Guarda con loadModel.set (crea una versión nueva).

import { Card, Pill, useUnsavedGuard } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { DEFAULT_ZONE_COUNT, ECO_MAX_DISCIPLINE_FACTOR, ECO_MAX_ZONE_SCORE, ZONE_COUNTS, ZONE_LABELS, type ZoneCount } from "@atleta/endurance"
import { useEffect, useMemo, useState } from "react"
import { formatEffectiveFrom } from "../status"
import "./carga.css"
import {
  DISCIPLINES,
  type Discipline,
  type LoadDraft,
  checkDraft,
  draftFromModel,
  emptyDraft,
  exampleMinutes,
  formatEco,
  isDirty,
  issueFor,
  previewEco,
  setZoneCount,
  zoneContributions,
} from "./logic"

const today = () => new Date().toISOString().slice(0, 10)

export function CargaSection({ teamId }: { teamId: string }) {
  const utils = trpc.useUtils()
  const q = trpc.loadModel.get.useQuery({ teamId })
  const model = q.data?.model ?? null
  const [draft, setDraft] = useState<LoadDraft | null>(null)
  const [creating, setCreating] = useState(false)
  const [saved, setSaved] = useState(false)

  // Al llegar la versión vigente, el borrador parte de ella (nueva versión con fecha de hoy).
  const modelKey = model ? `${model.effectiveFrom}|${model.zoneScores.join(",")}|${JSON.stringify(model.disciplineFactors)}` : "none"
  // biome-ignore lint/correctness/useExhaustiveDependencies: se reinicia solo cuando cambia la versión vigente
  useEffect(() => {
    setDraft(model ? draftFromModel(model, today()) : null)
    setCreating(false)
  }, [modelKey])

  const save = trpc.loadModel.set.useMutation({
    onSuccess: async () => {
      setSaved(true)
      await utils.loadModel.get.invalidate({ teamId })
    },
  })

  const checked = draft ? checkDraft(draft) : null
  const draftDirty = !!draft && (model ? isDirty(draft, draftFromModel(model, today())) : creating && isDirty(draft, emptyDraft(draft.zoneCount, draft.effectiveFrom)))
  const { node: guardNode } = useUnsavedGuard(draftDirty, {
    label: "el modelo de carga",
    canSave: !!checked?.model,
    onSave: async () => {
      if (!checked?.model) return false
      const { method, zoneCount, zoneScores, disciplineFactors, effectiveFrom } = checked.model
      try { await save.mutateAsync({ teamId, method, zoneCount, zoneScores, disciplineFactors, effectiveFrom }); return true } catch { return false }
    },
  })

  if (q.isLoading) return <p className="cu-ajustes-p">Cargando…</p>
  if (q.isError) return <p className="cu-ajustes-p">No se pudo leer el modelo de carga.</p>

  if (!draft && !creating) {
    return (
      <>
        <h2 className="cu-ajustes-h">Carga (ECOs)</h2>
        <div className="cu-carga-empty">
          <b>Sin modelo: se usa sRPE</b>
          <p className="cu-ajustes-p">
            Hoy el equipo ve sRPE (RPE × duración). Para ver ECOs, captura la tabla de tu equipo: puntaje por zona y factor por disciplina. No se precarga ningún valor.
          </p>
          <div>
            <Pill
              variant="cta"
              onClick={() => {
                setDraft(emptyDraft(DEFAULT_ZONE_COUNT, today()))
                setCreating(true)
              }}
            >
              Crear modelo
            </Pill>
          </div>
        </div>
      </>
    )
  }
  if (!draft) return null

  const base = model ? draftFromModel(model, today()) : emptyDraft(draft.zoneCount, draft.effectiveFrom)
  const check = checkDraft(draft)
  const dirty = isDirty(draft, base)
  const update = (next: LoadDraft) => {
    setSaved(false)
    setDraft(next)
  }

  return (
    <>
      <h2 className="cu-ajustes-h">Carga (ECOs)</h2>
      <p className="cu-ajustes-p">
        ECOs = Σ (minutos en la zona × puntaje de la zona) × factor de la disciplina. Fuerza no suma ECOs.
        {model && ` Versión vigente desde ${formatEffectiveFrom(model.effectiveFrom)}.`}
      </p>

      {!model && (
        <div className="cu-carga-row" role="group" aria-label="Número de zonas">
          <span className="cu-carga-label">Número de zonas</span>
          {ZONE_COUNTS.map((n) => (
            <Pill key={n} variant={draft.zoneCount === n ? "active" : "neutral"} onClick={() => update(setZoneCount(draft, n))}>
              {n}
            </Pill>
          ))}
        </div>
      )}
      {model && <p className="cu-carga-hint">{draft.zoneCount} zonas. Para cambiar el número de zonas usa la sección Zonas.</p>}

      <div className="cu-carga-grid">
        <section aria-label="Puntaje por zona">
          <h3 className="cu-carga-h3">Puntaje por zona (más de 0 hasta {ECO_MAX_ZONE_SCORE})</h3>
          <div className="cu-carga-rows">
            {draft.scores.map((s, i) => {
              const err = issueFor(check.issues, `zoneScores.${i}`)
              const id = `carga-z${i + 1}`
              return (
                <div key={id} className="cu-carga-field">
                  <label htmlFor={id}>
                    Z{i + 1} · {ZONE_LABELS[draft.zoneCount as ZoneCount][i]}
                  </label>
                  <input
                    id={id}
                    className="cu-carga-input"
                    inputMode="decimal"
                    value={s}
                    aria-invalid={err ? true : undefined}
                    onChange={(e) => update({ ...draft, scores: draft.scores.map((x, j) => (j === i ? e.target.value : x)) })}
                  />
                  {err && <span className="cu-carga-err">{err}</span>}
                </div>
              )
            })}
          </div>
          <p className="cu-carga-hint">Los puntajes no pueden decrecer de una zona a la siguiente.</p>
        </section>

        <section aria-label="Factor por disciplina">
          <h3 className="cu-carga-h3">Factor por disciplina (más de 0 hasta {ECO_MAX_DISCIPLINE_FACTOR})</h3>
          <div className="cu-carga-rows">
            {DISCIPLINES.map((d) => {
              const err = issueFor(check.issues, `disciplineFactors.${d.key}`)
              const id = `carga-f-${d.key}`
              return (
                <div key={d.key} className="cu-carga-field">
                  <label htmlFor={id}>{d.label}</label>
                  <input
                    id={id}
                    className="cu-carga-input"
                    inputMode="decimal"
                    value={draft.factors[d.key]}
                    aria-invalid={err ? true : undefined}
                    onChange={(e) => update({ ...draft, factors: { ...draft.factors, [d.key]: e.target.value } })}
                  />
                  {err && <span className="cu-carga-err">{err}</span>}
                </div>
              )
            })}
          </div>
          <div className="cu-carga-field cu-carga-date">
            <label htmlFor="carga-vigencia">Vigente desde</label>
            <input
              id="carga-vigencia"
              type="date"
              className="cu-carga-input"
              value={draft.effectiveFrom}
              onChange={(e) => update({ ...draft, effectiveFrom: e.target.value })}
            />
            {issueFor(check.issues, "effectiveFrom") && <span className="cu-carga-err">{issueFor(check.issues, "effectiveFrom")}</span>}
          </div>
        </section>
      </div>

      <Preview draft={draft} />

      <p className="cu-carga-warn">
        Guardar crea una versión nueva con vigencia desde {formatEffectiveFrom(draft.effectiveFrom)}; las versiones anteriores se conservan.
      </p>
      {save.isError && <p className="cu-carga-err" role="alert">{save.error.message}</p>}
      {saved && !dirty && <p className="cu-carga-ok" role="status">Versión guardada.</p>}
      <div className="cu-carga-actions">
        <Pill
          variant="cta"
          disabled={!check.model || (!dirty && !!model) || save.isPending}
          onClick={() => {
            if (!check.model) return
            const { method, zoneCount, zoneScores, disciplineFactors, effectiveFrom } = check.model
            save.mutate({ teamId, method, zoneCount, zoneScores, disciplineFactors, effectiveFrom })
          }}
        >
          {save.isPending ? "Guardando…" : "Guardar versión"}
        </Pill>
        {dirty && model && (
          <Pill
            onClick={() => {
              setSaved(false)
              setDraft(draftFromModel(model, today()))
            }}
          >
            Descartar cambios
          </Pill>
        )}
        {!model && (
          <Pill
            onClick={() => {
              setDraft(null)
              setCreating(false)
            }}
          >
            Seguir con sRPE
          </Pill>
        )}
      </div>
      {guardNode}
    </>
  )
}

function Preview({ draft }: { draft: LoadDraft }) {
  const [discipline, setDiscipline] = useState<Discipline>("run")
  const [minutesRaw, setMinutes] = useState<string[]>(() => exampleMinutes(draft.zoneCount))
  const minutes = useMemo(() => Array.from({ length: draft.zoneCount }, (_, i) => minutesRaw[i] ?? ""), [minutesRaw, draft.zoneCount])
  const result = previewEco(draft, discipline, minutes)
  const parts = zoneContributions(draft, discipline, minutes)
  return (
    <Card className="cu-carga-preview" aria-label="Vista previa">
      <h3 className="cu-carga-h3">Vista previa con el modelo en edición</h3>
      <div className="cu-carga-row" role="group" aria-label="Disciplina del ejemplo">
        {DISCIPLINES.map((d) => (
          <Pill key={d.key} variant={discipline === d.key ? "active" : "neutral"} onClick={() => setDiscipline(d.key)}>
            {d.label}
          </Pill>
        ))}
      </div>
      <div className="cu-carga-rows">
        {minutes.map((m, i) => {
          const id = `carga-m${i + 1}`
          return (
            <div key={id} className="cu-carga-field">
              <label htmlFor={id}>Minutos en Z{i + 1}</label>
              <input
                id={id}
                className="cu-carga-input"
                inputMode="decimal"
                value={m}
                onChange={(e) => setMinutes(minutes.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <span className="cu-carga-part">{parts[i] === null ? "—" : `${formatEco(parts[i] as number)} ECOs`}</span>
            </div>
          )
        })}
      </div>
      <p className="cu-carga-total" aria-live="polite">
        {result ? `${formatEco(result.total)} ECOs` : "Completa los puntajes y factores para ver el total"}
      </p>
    </Card>
  )
}
