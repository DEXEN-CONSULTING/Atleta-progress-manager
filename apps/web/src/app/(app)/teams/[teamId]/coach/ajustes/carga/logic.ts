// Lógica pura de la sección Carga (ECOs) de Ajustes (T2.2). Sin React: probada con node:test.
// El borrador guarda texto (lo que escribe el coach) y se convierte a LoadModel solo para validar y previsualizar.

import { DEFAULT_ZONE_COUNT, type EcoResult, type EnduranceEstimate, type LoadModel, type LoadModelIssue, ZONE_COUNTS, type ZoneCount, eco, validateLoadModel } from "@atleta/endurance"

export type Discipline = "swim" | "bike" | "run"
export const DISCIPLINES: { key: Discipline; label: string }[] = [
  { key: "swim", label: "Natación" },
  { key: "bike", label: "Ciclismo" },
  { key: "run", label: "Carrera" },
]

export type LoadDraft = {
  zoneCount: ZoneCount
  scores: string[]
  factors: Record<Discipline, string>
  effectiveFrom: string
}

/** Borrador vacío (sin valores inventados): el coach captura su propia tabla. */
export function emptyDraft(zoneCount: ZoneCount, effectiveFrom: string): LoadDraft {
  return { zoneCount, scores: Array.from({ length: zoneCount }, () => ""), factors: { swim: "", bike: "", run: "" }, effectiveFrom }
}

/** Borrador a partir de la versión vigente; `effectiveFrom` es la fecha de la nueva versión (hoy por defecto). */
export function draftFromModel(model: Omit<LoadModel, "zoneCount" | "effectiveFrom"> & { zoneCount: number }, effectiveFrom: string): LoadDraft {
  return {
    zoneCount: ZONE_COUNTS.find((n) => n === model.zoneCount) ?? DEFAULT_ZONE_COUNT,
    scores: model.zoneScores.map(String),
    factors: {
      swim: String(model.disciplineFactors.swim),
      bike: String(model.disciplineFactors.bike),
      run: String(model.disciplineFactors.run),
    },
    effectiveFrom,
  }
}

export function setZoneCount(draft: LoadDraft, zoneCount: ZoneCount): LoadDraft {
  if (!ZONE_COUNTS.includes(zoneCount)) return draft
  const scores = Array.from({ length: zoneCount }, (_, i) => draft.scores[i] ?? "")
  return { ...draft, zoneCount, scores }
}

/** "1,5" -> 1.5; vacío o no numérico -> null. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(",", ".")
  if (t === "") return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

export type DraftCheck = {
  /** Modelo listo para guardar; null si falta algún valor o hay errores. */
  model: LoadModel | null
  /** Errores por campo (`zoneScores.0`, `disciplineFactors.run`, `effectiveFrom`). */
  issues: LoadModelIssue[]
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Convierte el borrador y lo valida con `validateLoadModel` (más campos vacíos y fecha). */
export function checkDraft(draft: LoadDraft): DraftCheck {
  const issues: LoadModelIssue[] = []
  const parsedScores = draft.scores.map(parseNumber)
  const parsedFactors = {
    swim: parseNumber(draft.factors.swim),
    bike: parseNumber(draft.factors.bike),
    run: parseNumber(draft.factors.run),
  }
  parsedScores.forEach((p, i) => {
    if (p === null) issues.push({ path: `zoneScores.${i}`, message: "Falta el puntaje" })
  })
  for (const d of DISCIPLINES) {
    if (parsedFactors[d.key] === null) issues.push({ path: `disciplineFactors.${d.key}`, message: "Falta el factor" })
  }
  if (!DATE_RE.test(draft.effectiveFrom) || Number.isNaN(Date.parse(`${draft.effectiveFrom}T00:00:00Z`))) {
    issues.push({ path: "effectiveFrom", message: "Fecha de vigencia inválida" })
  }
  const filled = new Set(issues.map((i) => i.path))
  const model: LoadModel = {
    method: "eco",
    zoneCount: draft.zoneCount,
    zoneScores: parsedScores.map((p) => p ?? 0),
    disciplineFactors: { swim: parsedFactors.swim ?? 0, bike: parsedFactors.bike ?? 0, run: parsedFactors.run ?? 0 },
    effectiveFrom: draft.effectiveFrom,
  }
  for (const issue of validateLoadModel(model)) {
    if (!filled.has(issue.path)) issues.push(issue)
  }
  return { model: issues.length === 0 ? model : null, issues }
}

export function issueFor(issues: LoadModelIssue[], path: string): string | undefined {
  return issues.find((i) => i.path === path)?.message
}

/** true si el borrador difiere de la base (la versión vigente o el borrador vacío inicial). */
export function isDirty(draft: LoadDraft, base: LoadDraft): boolean {
  return JSON.stringify(draft) !== JSON.stringify({ ...base, effectiveFrom: draft.effectiveFrom }) || draft.effectiveFrom !== base.effectiveFrom
}

// ---- Vista previa (V45) ----

/** Minutos por zona del ejemplo, como texto editable (`minutes[zona - 1]`). */
export function exampleMinutes(zoneCount: number): string[] {
  return Array.from({ length: zoneCount }, (_, i) => (i === 0 ? "10" : i === 1 ? "30" : i === 2 ? "10" : "0"))
}

/** Estimado sintético de una sesión con esos minutos por zona (disciplina elegida). */
export function previewEstimate(discipline: Discipline, minutes: string[]): EnduranceEstimate {
  const byZone: EnduranceEstimate["byZone"] = {}
  let seconds = 0
  minutes.forEach((m, i) => {
    const mins = Math.max(0, parseNumber(m) ?? 0)
    if (mins === 0) return
    byZone[i + 1] = { seconds: mins * 60, meters: 0 }
    seconds += mins * 60
  })
  return { discipline, durationSeconds: seconds, distanceMeters: 0, estimated: false, byZone, unzoned: { seconds: 0, meters: 0 }, restSeconds: 0, openSteps: 0 }
}

/** ECOs de la sesión de ejemplo con el modelo en edición; null si el borrador aún no es válido. */
export function previewEco(draft: LoadDraft, discipline: Discipline, minutes: string[]): EcoResult | null {
  const { model } = checkDraft(draft)
  if (!model) return null
  return eco(previewEstimate(discipline, minutes), model)
}

/** Puntos por minuto (puntaje × factor) de cada zona para una disciplina; null en las zonas con valores sin completar. */
export function zoneContributions(draft: LoadDraft, discipline: Discipline, minutes: string[]): (number | null)[] {
  const factor = parseNumber(draft.factors[discipline])
  return draft.scores.map((s, i) => {
    const p = parseNumber(s)
    const m = Math.max(0, parseNumber(minutes[i] ?? "") ?? 0)
    return p === null || factor === null ? null : m * p * factor
  })
}

export function formatEco(n: number): string {
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }).format(n)
}
