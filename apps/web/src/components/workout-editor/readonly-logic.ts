// Detalle de solo lectura de las tarjetas (vista previa, docs/diseno/editor-entrenamientos.md §2.0.1): textos de las
// series de fuerza y filas etiqueta/valor de un paso de resistencia. Sin React; probado en test/workout-editor-logic.test.ts.

import { formatClock, formatDuration, formatPacePer100m, formatPacePerKm, zoneLabel } from "@/lib/endurance-format"
import type { EnduranceContent, EnduranceStep, RoutineExerciseContent, RoutineSet } from "@atleta/db/schema"
import { phaseName } from "./flow-logic"
import { EQUIPMENT, STROKES, VARIANTS } from "./step-logic"

/** Lo que pide una serie: "8", "45 s", "400 m" o "libre". */
export function setTargetText(s: RoutineSet): string {
  if (s.setType === "time") return s.targetDurationSeconds ? `${s.targetDurationSeconds} s` : "tiempo libre"
  if (s.setType === "distance") return s.targetDistanceMeters ? `${s.targetDistanceMeters} m` : "distancia libre"
  return s.targetReps ? String(s.targetReps) : "libre"
}

/** Carga de una serie: "Peso corporal", "RPE 8", "75 % RM" o "60 lb". */
export function setLoadText(s: RoutineSet): string {
  if (!s.loadType) return "Peso corporal"
  if (s.loadValue == null) return s.loadType === "rpe" ? "RPE" : s.loadType === "percent_rm" ? "% RM" : "Peso fijo"
  return s.loadType === "rpe" ? `RPE ${s.loadValue}` : s.loadType === "percent_rm" ? `${s.loadValue} % RM` : `${s.loadValue} lb`
}

export type StrengthDetail = {
  /** "Repeticiones" o "Tiempo": lo que mide la columna de series. */
  targetLabel: "Repeticiones" | "Tiempo"
  perSide: boolean
  showLoad: boolean
  sets: { n: number; target: string; load: string }[]
  rest: string | null
  tempo: string | null
  notes: string | null
}

export function strengthDetail(ex: RoutineExerciseContent): StrengthDetail {
  const time = ex.sets[0]?.setType === "time"
  return {
    targetLabel: time ? "Tiempo" : "Repeticiones",
    perSide: !!ex.perSide,
    showLoad: !time,
    sets: ex.sets.map((s, i) => ({ n: i + 1, target: setTargetText(s), load: setLoadText(s) })),
    rest: ex.restSeconds ? formatDuration(ex.restSeconds) : null,
    tempo: ex.tempo?.trim() || null,
    notes: ex.notes?.trim() || null,
  }
}

export type DetailRow = { label: string; value: string }

/** Filas del detalle de un paso: medida, zona, salida o descanso, estilo y material, indicaciones. Solo las que tienen valor. */
export function stepDetailRows(step: EnduranceStep, discipline: EnduranceContent["discipline"]): DetailRow[] {
  const rows: DetailRow[] = [{ label: "Fase", value: phaseName(step.phase) }]
  const m = step.measure
  rows.push({ label: "Se mide por", value: m.kind === "distance" ? `Distancia · ${m.meters} m` : m.kind === "time" ? `Tiempo · ${formatDuration(m.seconds)}` : "Sin medida" })
  const t = step.target
  if (t?.zone !== undefined) rows.push({ label: "Zona", value: t.progressive ? `${zoneLabel(t.zone, t.zoneTo)} (progresivo)` : zoneLabel(t.zone, t.zoneTo) })
  if (t?.rpe !== undefined) rows.push({ label: "RPE", value: String(t.rpe) })
  if (discipline === "swim" && t?.paceSecondsPer100m) rows.push({ label: "Ritmo", value: formatPacePer100m(t.paceSecondsPer100m) })
  if (discipline === "run" && t?.paceSecondsPerKm) rows.push({ label: "Ritmo", value: formatPacePerKm(t.paceSecondsPerKm) })
  if (discipline === "bike") {
    if (t?.powerPctFtp) rows.push({ label: "Potencia", value: `${t.powerPctFtp} % FTP` })
    if (t?.cadenceRpm) rows.push({ label: "Cadencia", value: `${t.cadenceRpm[0]}–${t.cadenceRpm[1]} rpm` })
  }
  if (step.rest) rows.push({ label: step.rest.kind === "rest" ? "Descanso" : "Salida", value: step.rest.kind === "rest" ? formatDuration(step.rest.seconds) : `cada ${formatClock(step.rest.seconds)}` })
  const s = step.swim
  if (s?.stroke) rows.push({ label: "Estilo", value: STROKES.find((o) => o.key === s.stroke)?.label ?? s.stroke })
  if (s?.variant) rows.push({ label: "Variante", value: VARIANTS.find((o) => o.key === s.variant)?.label ?? s.variant })
  if (s?.equipment?.length) rows.push({ label: "Material", value: s.equipment.map((k) => EQUIPMENT.find((o) => o.key === k)?.label ?? k).join(", ") })
  if (step.label?.trim()) rows.push({ label: "Etiqueta", value: step.label.trim() })
  if (step.notes?.trim()) rows.push({ label: "Indicaciones", value: step.notes.trim() })
  return rows
}

/** ¿Está abierta la tarjeta `id`? Con `openIds` (vista previa, varias a la vez) manda el conjunto; si no, la única abierta. */
export const flowIsOpen = (p: { openId: string | null; openIds?: ReadonlySet<string> }, id: string): boolean => (p.openIds ? p.openIds.has(id) : p.openId === id)

/** Alterna una tarjeta: `onToggle` (varias abiertas) o la única abierta del editor. */
export function flowToggle(p: { openId: string | null; setOpenId: (id: string | null) => void; onToggle?: (id: string) => void }, id: string): void {
  if (p.onToggle) p.onToggle(id)
  else p.setOpenId(p.openId === id ? null : id)
}

/** Nuevo conjunto con `id` agregado o quitado. */
export function toggledSet(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}
