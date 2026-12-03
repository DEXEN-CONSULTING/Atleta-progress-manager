// Lógica pura de la sección Zonas de Ajustes (T2.3, V46). Sin React: probada con node:test.

export const DISCIPLINE_LABEL = { swim: "Natación", bike: "Ciclismo", run: "Carrera" } as const
export type ImpactDiscipline = keyof typeof DISCIPLINE_LABEL

export type ImpactAthlete = {
  athleteId: string
  name: string
  versions: { discipline: ImpactDiscipline; effectiveFrom: string; zoneCount: number }[]
}

/** Opciones de nº de zonas distintas de la vigente (cambiar al mismo número no tiene sentido). */
export function zoneOptions(counts: readonly number[], current: number | null): { count: number; current: boolean }[] {
  return counts.map((count) => ({ count, current: count === current }))
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/** "Natación: 5 zonas" por cada disciplina afectada de un atleta. */
export function describeVersions(a: ImpactAthlete): string {
  return a.versions.map((v) => `${DISCIPLINE_LABEL[v.discipline] ?? v.discipline}: ${plural(v.zoneCount, "zona", "zonas")}`).join(" · ")
}

/** Resumen del impacto para el diálogo de confirmación. */
export function impactSummary(athletes: ImpactAthlete[], newCount: number): string {
  if (athletes.length === 0) return "Ningún atleta tiene zonas con otro número de zonas."
  return `${plural(athletes.length, "atleta tiene", "atletas tienen")} zonas con un nº distinto de ${newCount}: quedan por actualizar. El cambio no modifica sus zonas.`
}

/** Pares (zona, puntaje) para mostrar la curva de puntajes de un modelo. */
export function scoreRows(scores: number[] | null): { zone: number; score: number }[] {
  return (scores ?? []).map((score, i) => ({ zone: i + 1, score }))
}

export function formatScore(n: number): string {
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(n)
}
