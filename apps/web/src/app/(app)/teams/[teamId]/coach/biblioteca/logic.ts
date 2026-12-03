// Lógica pura de la Biblioteca de plantillas (T3.2, V31–V35). Sin React: probada con node:test.

export type Discipline = "strength" | "swim" | "bike" | "run"
export type Phase = "transition" | "base" | "build" | "specific" | "competition"
export type Level = "session" | "week" | "meso"
export type Scope = "all" | "mine" | "team"
export type DurationBucket = "1" | "2-4" | "5-8" | "9+"

export const DISCIPLINES: { key: Discipline; label: string }[] = [
  { key: "swim", label: "Natación" },
  { key: "bike", label: "Bici" },
  { key: "run", label: "Carrera" },
  { key: "strength", label: "Fuerza" },
]
export const PHASES: { key: Phase; label: string }[] = [
  { key: "transition", label: "Transición" },
  { key: "base", label: "Base" },
  { key: "build", label: "Construcción" },
  { key: "specific", label: "Específica" },
  { key: "competition", label: "Competición" },
]
export const LEVELS: { key: Level; label: string }[] = [
  { key: "session", label: "Sesión" },
  { key: "week", label: "Semana" },
  { key: "meso", label: "Mesociclo" },
]
export const DURATIONS: { key: DurationBucket; label: string }[] = [
  { key: "1", label: "1 semana" },
  { key: "2-4", label: "2–4 semanas" },
  { key: "5-8", label: "5–8 semanas" },
  { key: "9+", label: "9 o más" },
]

export const disciplineLabel = (d: Discipline) => DISCIPLINES.find((x) => x.key === d)?.label ?? d
export const phaseLabel = (p: Phase | null | undefined) => PHASES.find((x) => x.key === p)?.label ?? null

/** Plantilla normalizada (sesión, semana o mesociclo) para listar y filtrar. */
export type TemplateItem = {
  id: string
  level: Level
  name: string
  disciplines: Discipline[]
  phase: Phase | null
  /** Semanas del plan; null en sesiones. */
  weeks: number | null
  /** Minutos estimados de la sesión (solo resistencia); null si no hay. */
  minutes: number | null
  levelText: string | null
  published: boolean
  updatedAt: string
}

type PlanRow = {
  planId: string
  name: string
  weeks: number
  kind?: "meso" | "week"
  level?: string | null
  phase?: Phase | null
  publishedAt?: string | null
  disciplines?: Discipline[]
  updatedAt: string
}

type RoutineRow = {
  id: string
  name: string
  discipline: Discipline
  publishedAt?: string | Date | null
  updatedAt: string | Date
  estimate?: { durationSeconds: number } | null
}

const iso = (d: string | Date) => (typeof d === "string" ? d : d.toISOString())

export function planToItem(p: PlanRow): TemplateItem {
  return {
    id: p.planId,
    level: p.kind === "week" ? "week" : "meso",
    name: p.name,
    disciplines: p.disciplines ?? [],
    phase: p.phase ?? null,
    weeks: p.weeks,
    minutes: null,
    levelText: p.level ?? null,
    published: !!p.publishedAt,
    updatedAt: p.updatedAt,
  }
}

export function routineToItem(r: RoutineRow): TemplateItem {
  return {
    id: r.id,
    level: "session",
    name: r.name,
    disciplines: [r.discipline],
    phase: null,
    weeks: null,
    minutes: r.estimate ? Math.round(r.estimate.durationSeconds / 60) : null,
    levelText: null,
    published: !!r.publishedAt,
    updatedAt: iso(r.updatedAt),
  }
}

export function durationBucket(weeks: number): DurationBucket {
  if (weeks <= 1) return "1"
  if (weeks <= 4) return "2-4"
  if (weeks <= 8) return "5-8"
  return "9+"
}

export type Filters = {
  level: Level
  scope: Scope
  disciplines: Discipline[]
  phases: Phase[]
  durations: DurationBucket[]
  query: string
}

export const emptyFilters = (level: Level = "meso"): Filters => ({ level, scope: "all", disciplines: [], phases: [], durations: [], query: "" })

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()

/** Aplica nivel, ámbito, disciplina, fase, duración y búsqueda. Dentro de cada filtro es "o"; entre filtros, "y". */
export function filterItems(items: TemplateItem[], f: Filters): TemplateItem[] {
  const q = norm(f.query)
  return items.filter((it) => {
    if (it.level !== f.level) return false
    if (f.scope === "team" && !it.published) return false
    if (f.scope === "mine" && it.published) return false
    if (f.disciplines.length && !it.disciplines.some((d) => f.disciplines.includes(d))) return false
    if (f.phases.length && !(it.phase && f.phases.includes(it.phase))) return false
    // La duración solo aplica a planes; una sesión no tiene semanas
    if (f.durations.length && !(it.weeks !== null && f.durations.includes(durationBucket(it.weeks)))) return false
    if (q && !norm(it.name).includes(q)) return false
    return true
  })
}

export function countByLevel(items: TemplateItem[]): Record<Level, number> {
  const out: Record<Level, number> = { session: 0, week: 0, meso: 0 }
  for (const it of items) out[it.level]++
  return out
}

/** Quita un valor de una lista o lo agrega (para filtros multiselección). */
export function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v]
}

export function activeFilterCount(f: Filters): number {
  return f.disciplines.length + f.phases.length + f.durations.length + (f.scope !== "all" ? 1 : 0) + (f.query.trim() ? 1 : 0)
}

// ---------- Curva de carga ----------

type WeekEstimate = { week: number; disciplines: { minutes?: number; sessions: number }[] }

/** Minutos por semana (resistencia); si una semana solo tiene fuerza cuenta como 0. Vacío si no hay semanas. */
export function curveMinutes(weeks: WeekEstimate[] | undefined | null): number[] {
  if (!weeks) return []
  return [...weeks].sort((a, b) => a.week - b.week).map((w) => w.disciplines.reduce((s, d) => s + (d.minutes ?? 0), 0))
}

/** Puntos SVG de la curva en un recuadro w×h con padding; escala al máximo. Un solo valor se dibuja como línea plana. */
export function curvePoints(values: number[], w: number, h: number, pad = 3): { x: number; y: number }[] {
  if (values.length === 0) return []
  const max = Math.max(...values, 1)
  const innerW = w - pad * 2
  const innerH = h - pad * 2
  return values.map((v, i) => ({
    x: values.length === 1 ? w / 2 : pad + (i / (values.length - 1)) * innerW,
    y: pad + innerH - (v / max) * innerH,
  }))
}

export const pointsToPath = (pts: { x: number; y: number }[]) =>
  pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ")

/** "5 h 20 min", "45 min", "—". */
export function formatMinutes(min: number | null | undefined): string {
  if (min === null || min === undefined || !Number.isFinite(min) || min <= 0) return "—"
  const m = Math.round(min)
  const h = Math.floor(m / 60)
  const r = m % 60
  if (h === 0) return `${r} min`
  return r === 0 ? `${h} h` : `${h} h ${r} min`
}

export function formatWeeks(weeks: number | null): string {
  if (weeks === null) return "—"
  return `${weeks} ${weeks === 1 ? "semana" : "semanas"}`
}

export const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
export const weekdayLabel = (n: number) => WEEKDAYS[n - 1] ?? String(n)
