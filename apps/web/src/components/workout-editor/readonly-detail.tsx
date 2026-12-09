"use client"

// Detalle de solo lectura de una tarjeta abierta (vista previa y editor en solo lectura): lo mismo que el editor,
// pero como texto. Fuerza: series, repeticiones o tiempo, carga, descanso, tempo e indicaciones. Resistencia: medida,
// zona, salida o descanso, estilo y material, indicaciones. Docs/diseno/editor-entrenamientos.md §2.0.1.

import type { EnduranceContent, EnduranceStep, RoutineExerciseContent } from "@atleta/db/schema"
import { stepDetailRows, strengthDetail } from "./readonly-logic"

export function ExerciseReadOnly({ ex }: { ex: RoutineExerciseContent }) {
  const d = strengthDetail(ex)
  return (
    <div className="we-ed we-ro">
      {d.perSide && <p className="we-ro-note">Cada serie es por cada lado.</p>}
      {d.sets.length === 0 ? <p className="we-ro-note">Sin series.</p> : (
        <table className="we-sets we-sets-ro">
          <thead>
            <tr><th scope="col">Serie</th><th scope="col">{d.targetLabel}</th>{d.showLoad && <th scope="col">Carga</th>}</tr>
          </thead>
          <tbody>
            {d.sets.map((s) => (
              <tr key={s.n}><th scope="row">{s.n}</th><td>{s.target}</td>{d.showLoad && <td>{s.load}</td>}</tr>
            ))}
          </tbody>
        </table>
      )}
      {(d.rest || d.tempo || d.notes) && (
        <dl className="we-ro-list">
          {d.rest && <div><dt>Descanso</dt><dd>{d.rest}</dd></div>}
          {d.tempo && <div><dt>Tempo</dt><dd>{d.tempo}</dd></div>}
          {d.notes && <div><dt>Indicaciones</dt><dd>{d.notes}</dd></div>}
        </dl>
      )}
    </div>
  )
}

export function StepReadOnly({ step, discipline }: { step: EnduranceStep; discipline: EnduranceContent["discipline"] }) {
  const rows = stepDetailRows(step, discipline)
  return (
    <div className="we-ed we-ro">
      <dl className="we-ro-list">
        {rows.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}
      </dl>
    </div>
  )
}
