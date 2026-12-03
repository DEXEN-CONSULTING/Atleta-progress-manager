"use client"

// Aplicar plantilla a atletas (T3.4, V22): cada atleta recibe una copia independiente vía `plans.schedule`
// (dryRun para la vista previa, sin dryRun para confirmar). La plantilla no cambia.

import { Pill } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { useEffect, useMemo, useState } from "react"
import "./aplicar.css"
import {
  canPreview, conflicts, describeApplyError, expedienteHref, nextMonday, overlapWarning, previewSummary, previewWeeks, shortDate,
  skipText, toOptions, toggleId, weekdayName, type DryRunLike,
} from "./aplicar-logic"

type Step = "form" | "preview" | "done"

export function AplicarDialog({ teamId, planId, onClose }: { teamId: string; planId: string; onClose: () => void }) {
  const homeQ = trpc.dashboard.home.useQuery({ teamId }, { retry: false })
  const planQ = trpc.plans.get.useQuery({ planId }, { retry: false })
  const schedule = trpc.plans.schedule.useMutation()
  const utils = trpc.useUtils()

  const [ids, setIds] = useState<string[]>([])
  const [start, setStart] = useState(() => nextMonday(new Date().toISOString().slice(0, 10)))
  const [step, setStep] = useState<Step>("form")
  const [preview, setPreview] = useState<DryRunLike | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const home = homeQ.data
  const options = useMemo(() => (home ? toOptions(home.athletes, home.week.from) : []), [home])
  const chosen = options.filter((o) => ids.includes(o.athleteId))
  const warned = chosen.filter((o) => overlapWarning(o, start))
  const check = canPreview(ids, start)
  const busy = schedule.isPending

  const run = async (dryRun: boolean) => {
    setError(null)
    try {
      const res = await schedule.mutateAsync({ planId, athleteIds: ids, startDate: start, dryRun })
      if (dryRun) { setPreview(res as unknown as DryRunLike); setStep("preview") } else {
        setPreview(res as unknown as DryRunLike)
        setStep("done")
        void utils.plans.get.invalidate({ planId })
        void utils.dashboard.home.invalidate({ teamId })
      }
    } catch (e) {
      setError(describeApplyError(e))
    }
  }

  const issues = preview ? conflicts(preview, warned.map((o) => o.name)) : []
  const blocked = issues.some((i) => i.blocking)

  return (
    <div className="apl-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="apl" role="dialog" aria-modal="true" aria-label="Aplicar a atletas">
        <h2 className="apl-h">Aplicar a atletas{planQ.data ? ` · ${planQ.data.name}` : ""}</h2>

        {step === "form" && (
          <>
            <p className="apl-muted">Cada atleta recibe su propia copia: editarla después no cambia la plantilla ni a los demás.</p>
            <div className="apl-sec">
              <label className="apl-lbl" htmlFor="apl-start">Inicio (lunes)</label>
              <input id="apl-start" className="apl-date" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              {!check.ok && ids.length > 0 && check.reason && <p className="apl-err" role="alert">{check.reason}</p>}
            </div>
            <div className="apl-sec">
              <span className="apl-lbl">Atletas ({ids.length} elegidos)</span>
              {homeQ.isLoading ? <p className="apl-muted" role="status">Cargando atletas…</p> : homeQ.isError ? (
                <p className="apl-err" role="alert">No se pudo cargar la lista de atletas. <Pill onClick={() => void homeQ.refetch()}>Reintentar</Pill></p>
              ) : options.length === 0 ? <p className="apl-muted">El equipo aún no tiene atletas.</p> : (
                <ul className="apl-list" aria-label="Atletas del equipo">
                  {options.map((o) => {
                    const w = overlapWarning(o, start)
                    return (
                      <li key={o.athleteId}>
                        <label className="apl-row">
                          <input type="checkbox" checked={ids.includes(o.athleteId)} onChange={() => setIds((v) => toggleId(v, o.athleteId))} />
                          {o.name}
                          {w && <small>▲ {w}</small>}
                        </label>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
            {error && <p className="apl-err" role="alert">{error}</p>}
            <div className="apl-foot">
              <Pill onClick={onClose}>Cancelar</Pill>
              <Pill variant="cta" disabled={!check.ok || busy} onClick={() => void run(true)}>{busy ? "Calculando…" : "Vista previa"}</Pill>
            </div>
          </>
        )}

        {step === "preview" && preview && (
          <>
            {(() => {
              const s = previewSummary(preview, ids.length)
              return (
                <p className="apl-muted">
                  {ids.length} {ids.length === 1 ? "atleta" : "atletas"} · {s.sessionsPerAthlete} sesiones cada uno ({s.total} en total)
                  {s.first && s.last ? ` · del ${shortDate(s.first)} al ${shortDate(s.last)}` : ""} · {s.weeks} {s.weeks === 1 ? "semana" : "semanas"}
                </p>
              )
            })()}
            {issues.map((i, k) => <p key={k} className={i.blocking ? "apl-err" : "apl-warn"} role={i.blocking ? "alert" : undefined}>{i.text}</p>)}
            <div className="apl-weeks" aria-label="Calendario resultante">
              {previewWeeks(preview.sessions, start).map((w) => (
                <div key={w.week} className="apl-week">
                  <b>Semana {w.week} · desde {shortDate(w.from)}</b>
                  <span>{w.sessions.map((s) => `${weekdayName(s.weekday).slice(0, 3)} ${shortDate(s.date)}: ${s.routineName}`).join(" · ")}</span>
                </div>
              ))}
            </div>
            {preview.skipped.length > 0 && (
              <p className="apl-muted">Omitidos: {[...new Set(preview.skipped.map((s) => skipText(s.reason)))].join("; ")}.</p>
            )}
            {error && <p className="apl-err" role="alert">{error}</p>}
            <div className="apl-foot">
              <Pill onClick={() => { setStep("form"); setError(null) }}>Volver</Pill>
              <Pill variant="cta" disabled={blocked || busy} onClick={() => void run(false)}>{busy ? "Aplicando…" : "Confirmar"}</Pill>
            </div>
          </>
        )}

        {step === "done" && (
          <>
            <p role="status">Listo: se programó el plan para {chosen.length} {chosen.length === 1 ? "atleta" : "atletas"}. Abre su Expediente:</p>
            <ul className="apl-links">
              {chosen.map((o) => <li key={o.athleteId}><a href={expedienteHref(teamId, o.athleteId)}>{o.name}</a></li>)}
            </ul>
            <div className="apl-foot"><Pill variant="cta" onClick={onClose}>Cerrar</Pill></div>
          </>
        )}
      </div>
    </div>
  )
}
