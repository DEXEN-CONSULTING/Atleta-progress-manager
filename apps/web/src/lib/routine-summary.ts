import type { RoutineSet } from "@atleta/db/schema"

/** Resumen corto de las series de un ejercicio: "4 × 6 reps", "3 × 45s", "3 series"; con `perSide`, "… por lado". */
export function setsSummary(sets: RoutineSet[], perSide = false): string {
  const base = setsSummaryBase(sets)
  return perSide && sets.length > 0 ? `${base} por lado` : base
}

function setsSummaryBase(sets: RoutineSet[]): string {
  const n = sets.length
  if (n === 0) return "Sin series"
  const first = sets[0]
  const effort = (s: RoutineSet) =>
    s.setType === "time" ? (s.targetDurationSeconds ? `${s.targetDurationSeconds}s` : "tiempo libre") : (s.targetReps ? `${s.targetReps}` : "libre")
  const allSame = sets.every((s) => effort(s) === effort(first) && s.setType === first.setType)
  if (!allSame) return `${n} serie${n !== 1 ? "s" : ""}`
  return first.setType === "time" ? `${n} × ${effort(first)}` : `${n} × ${effort(first)} reps`
}
