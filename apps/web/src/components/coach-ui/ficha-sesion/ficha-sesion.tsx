import "../../../app/(app)/teams/[teamId]/coach/coach-ui.css"
import "./ficha-sesion.css"
import { disciplineLabel, environmentLabel, zoneColor } from "@/lib/endurance-format"
import { buildEnduranceRows, buildSummary, fichaState, type FichaEstimate, type FichaExercise } from "./logic"
import type { EnduranceContent } from "@atleta/db/schema"

/**
 * Ficha de sesión en solo lectura (T1.6). Resistencia: pasos y bloques con fase, medida, zona y notas;
 * fuerza: lista de ejercicios. Resumen con duración/distancia, zonas y carga solo si hay dato.
 */
export function FichaSesion({ name, discipline, environment, endurance, exercises, estimate, load, loading, error, notes }: {
  name?: string
  discipline?: string | null
  environment?: string | null
  endurance?: EnduranceContent | null
  exercises?: FichaExercise[] | null
  estimate?: FichaEstimate | null
  /** Carga estimada ya calculada por quien conoce el modelo de carga del equipo. */
  load?: number | null
  loading?: boolean
  error?: boolean
  notes?: string | null
}) {
  const state = fichaState({ endurance, exercises, loading, error })
  const env = environmentLabel(environment ?? endurance?.environment, discipline)
  const summary = state === "endurance" ? buildSummary(endurance, estimate, load) : null
  const rows = state === "endurance" && endurance ? buildEnduranceRows(endurance) : []
  const generalNotes = notes ?? endurance?.notes

  return (
    <section className="coach-ui fs-root" aria-label={`Ficha de sesión${name ? `: ${name}` : ""}`}>
      <header className="fs-head">
        {name && <h2 className="fs-title">{name}</h2>}
        <p className="fs-meta">
          <span>{disciplineLabel(discipline)}</span>
          {env && <span> · {env}</span>}
          {summary?.totals && <span> · {summary.totals}</span>}
          {summary?.load !== null && summary?.load !== undefined && <span> · Carga {Math.round(summary.load)}</span>}
        </p>
      </header>

      {state === "loading" && <p className="fs-msg" role="status">Cargando…</p>}
      {state === "error" && <p className="fs-msg fs-error" role="alert">No se pudo cargar la sesión.</p>}
      {state === "empty" && <p className="fs-msg">Esta sesión no tiene pasos ni ejercicios.</p>}

      {summary && summary.zones.length > 0 && (
        <div className="fs-zones">
          <div className="fs-zonebar" role="img" aria-label={`Tiempo por zona: ${summary.zones.map((z) => `Z${z.zone} ${Math.round(z.fraction * 100)} %`).join(", ")}`}>
            {summary.zones.map((z) => <div key={z.zone} style={{ flex: `${z.fraction} 1 0`, background: zoneColor(z.zone) }} />)}
          </div>
          <ul className="fs-legend">
            {summary.zones.map((z) => <li key={z.zone}>Z{z.zone} {Math.round(z.fraction * 100)} %</li>)}
          </ul>
        </div>
      )}

      {rows.length > 0 && (
        <ol className="fs-steps">
          {rows.map((r) => (
            <li key={r.id} className={`fs-row fs-${r.kind}`} style={{ paddingLeft: r.depth * 16 }}>
              {r.kind === "step" && <span className="fs-phase">{r.phaseLabel}</span>}
              <span className="fs-text">{r.text}</span>
              {r.zone && <span className="fs-zone">{r.zone}</span>}
              {r.notes && <span className="fs-note">{r.notes}</span>}
            </li>
          ))}
        </ol>
      )}

      {state === "strength" && (
        <ul className="fs-steps">
          {exercises!.map((ex, i) => (
            <li key={ex.id ?? i} className="fs-row fs-step">
              <span className="fs-text">{ex.name}</span>
              {ex.setsText && <span className="fs-zone">{ex.setsText}</span>}
              {ex.notes && <span className="fs-note">{ex.notes}</span>}
            </li>
          ))}
        </ul>
      )}

      {generalNotes && <p className="fs-general-note">{generalNotes}</p>}
      {summary?.estimated && <p className="fs-foot">Valores aproximados: faltan zonas o ritmos del atleta.</p>}
    </section>
  )
}
