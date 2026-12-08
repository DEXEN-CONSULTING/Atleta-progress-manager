// Lógica pura de la Biblioteca de plantillas (T3.2, V31–V35). Sin React: probada con node:test.

import { isTemplateContentTag, isTemplateDistance, isTemplateLevel, isTemplateSport, type TemplateContentTag, type TemplateLevel, type TemplateSport } from "@atleta/endurance"

// ---------- Atributos de plantilla (D59): deporte, distancia, nivel por disciplina y contenido ----------
// Se filtran en el servidor (plans.library / routines.page); solo con el flag `endurance`. Una opción por filtro.

export type AttrFilters = {
  sport: TemplateSport | null
  distance: string | null
  levelSwim: TemplateLevel | null
  levelBike: TemplateLevel | null
  levelRun: TemplateLevel | null
  content: TemplateContentTag | null
}
export const emptyAttrFilters = (): AttrFilters => ({ sport: null, distance: null, levelSwim: null, levelBike: null, levelRun: null, content: null })
export const attrFilterCount = (a: AttrFilters): number => Object.values(a).filter((v) => v !== null).length

/** Entrada de la API (`sports`, `distances`, `levelsSwim`…); solo trae las claves con valor, así sin filtros la consulta no cambia. */
export function attrFilterInput(a: AttrFilters) {
  return {
    ...(a.sport && { sports: [a.sport] }),
    ...(a.distance && { distances: [a.distance] }),
    ...(a.levelSwim && { levelsSwim: [a.levelSwim] }),
    ...(a.levelBike && { levelsBike: [a.levelBike] }),
    ...(a.levelRun && { levelsRun: [a.levelRun] }),
    ...(a.content && { contentTags: [a.content] }),
  }
}

const ATTR_PARAMS = { sport: "dep", distance: "dist", levelSwim: "nn", levelBike: "nb", levelRun: "nc", content: "cont" } as const

export function parseAttrParams(get: (k: string) => string | null): AttrFilters {
  const pick = <T extends string>(k: string, ok: (v: string | null) => boolean): T | null => { const v = get(k); return ok(v) ? (v as T) : null }
  return {
    sport: pick(ATTR_PARAMS.sport, isTemplateSport),
    distance: pick(ATTR_PARAMS.distance, isTemplateDistance),
    levelSwim: pick(ATTR_PARAMS.levelSwim, isTemplateLevel),
    levelBike: pick(ATTR_PARAMS.levelBike, isTemplateLevel),
    levelRun: pick(ATTR_PARAMS.levelRun, isTemplateLevel),
    content: pick(ATTR_PARAMS.content, isTemplateContentTag),
  }
}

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

/** Igualdad de conjuntos: el plan tiene exactamente las disciplinas seleccionadas. */
export function exactDisciplines(planDisciplines: Discipline[], selected: Discipline[]): boolean {
  const set = new Set(planDisciplines)
  return set.size === selected.length && selected.every((d) => set.has(d))
}

/** Aplica nivel, ámbito, disciplina, fase, duración y búsqueda. Dentro de cada filtro es "o"; entre filtros, "y". */
export function filterItems(items: TemplateItem[], f: Filters): TemplateItem[] {
  const q = norm(f.query)
  return items.filter((it) => {
    if (it.level !== f.level) return false
    if (f.scope === "team" && !it.published) return false
    if (f.scope === "mine" && it.published) return false
    // Planes: la disciplina es exacta, el plan debe tener exactamente las seleccionadas (ni más ni menos)
    if (f.disciplines.length && !exactDisciplines(it.disciplines, f.disciplines)) return false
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

type WeekEstimate = { week: number; days?: number[]; disciplines: { minutes?: number; sessions: number }[] }

/** Minutos por semana (resistencia); si una semana solo tiene fuerza cuenta como 0. Vacío si no hay semanas. */
export function curveMinutes(weeks: WeekEstimate[] | undefined | null): number[] {
  if (!weeks) return []
  return [...weeks].sort((a, b) => a.week - b.week).map((w) => w.disciplines.reduce((s, d) => s + (d.minutes ?? 0), 0))
}

/**
 * Curva de un plan de una sola semana: minutos de lunes a domingo (7 valores), para no dibujar un solo punto.
 * Null si el plan tiene más de una semana o no llegan los días; entonces se usa `curveMinutes`.
 */
export function curveDays(weeks: WeekEstimate[] | undefined | null): number[] | null {
  if (!weeks || weeks.length !== 1) return null
  const days = weeks[0]!.days
  return days && days.length === 7 ? days : null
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

// ---------- Pestañas, paginación y tarjetas de entrenamiento ----------

export type BibTab = "entrenamientos" | "planes" | "ejercicios"
export const BIB_TABS: { key: BibTab; label: string }[] = [
  { key: "entrenamientos", label: "Entrenamientos" },
  { key: "planes", label: "Planes" },
  { key: "ejercicios", label: "Ejercicios" },
]
/** Pestaña desde `?tab=`; cualquier valor desconocido cae en Entrenamientos (nunca abre en un nivel vacío). */
export const parseTab = (v: string | null | undefined): BibTab =>
  // "Explorar" se fundió en Ejercicios (Catálogo): los enlaces viejos siguen funcionando
  BIB_TABS.find((t) => t.key === (v === "explorar" ? "ejercicios" : v))?.key ?? "entrenamientos"

// ---------- Estado de la Biblioteca en la URL (volver desde un detalle deja todo como estaba) ----------

export type ExerciseSource = "catalog" | "propios" | "saved"
export type LibraryUrlState = { filters: Filters; kinds: Kind[]; source: ExerciseSource; level: Level | null; attrs?: AttrFilters }

const pickIn = <T extends string>(v: string | null, valid: readonly T[]): T | null => (valid as readonly string[]).includes(v ?? "") ? (v as T) : null
const csv = <T extends string>(v: string | null, valid: readonly T[]): T[] => (v ?? "").split(",").filter((x): x is T => (valid as readonly string[]).includes(x))

/** Lee filtros, búsqueda, nivel de planes y origen de ejercicios de `?q=&d=&ambito=&tipo=&fase=&dur=&nivel=&ver=`. */
export function parseLibraryParams(get: (k: string) => string | null): LibraryUrlState {
  const level = pickIn(get("nivel"), ["week", "meso"] as const)
  return {
    filters: {
      level: "meso",
      scope: pickIn(get("ambito"), ["mine", "team"] as const) ?? "all",
      disciplines: csv(get("d"), ["strength", "swim", "bike", "run"] as const),
      phases: csv(get("fase"), ["transition", "base", "build", "specific", "competition"] as const),
      durations: csv(get("dur"), ["1", "2-4", "5-8", "9+"] as const),
      query: get("q") ?? "",
    },
    kinds: csv(get("tipo"), ["warmup", "main", "recovery"] as const),
    source: pickIn(get("ver"), ["propios", "saved"] as const) ?? "catalog",
    level,
    attrs: parseAttrParams(get),
  }
}

/** Parámetros (sin `tab`) del estado actual; solo los que se apartan del valor por defecto. */
export function libraryParams(tab: BibTab, st: LibraryUrlState): URLSearchParams {
  const q = new URLSearchParams({ tab })
  if (tab === "ejercicios") {
    if (st.source !== "catalog") q.set("ver", st.source)
    return q
  }
  const f = st.filters
  if (f.query.trim()) q.set("q", f.query)
  if (f.disciplines.length) q.set("d", f.disciplines.join(","))
  if (f.scope !== "all") q.set("ambito", f.scope)
  if (tab === "entrenamientos" && st.kinds.length) q.set("tipo", st.kinds.join(","))
  for (const [key, param] of Object.entries(ATTR_PARAMS)) {
    const v = st.attrs?.[key as keyof AttrFilters]
    if (v) q.set(param, v)
  }
  if (tab === "planes") {
    if (f.phases.length) q.set("fase", f.phases.join(","))
    if (f.durations.length) q.set("dur", f.durations.join(","))
    if (st.level) q.set("nivel", st.level)
  }
  return q
}

export const PAGE_SIZE = 24
/** Primeros `pages * 24` elementos y si quedan más ("Cargar más"). */
export function paginate<T>(items: T[], pages: number, size = PAGE_SIZE): { shown: T[]; hasMore: boolean } {
  const n = Math.max(1, pages) * size
  return { shown: items.slice(0, n), hasMore: items.length > n }
}

/** Nivel por defecto de Planes: Mesociclo si hay; si no, Semana si hay; si no, Mesociclo. */
export function defaultPlanLevel(counts: Record<Level, number>): Level {
  return counts.meso > 0 ? "meso" : counts.week > 0 ? "week" : "meso"
}

/** Estilo del degradado de portada según la disciplina (color del sistema `--cu-*`). */
export const coverGradient = (d: Discipline | string | null | undefined): string => {
  const v = d === "swim" || d === "bike" || d === "run" ? d : "strength"
  return `linear-gradient(135deg, var(--cu-${v}) 0%, color-mix(in srgb, var(--cu-${v}) 55%, #111) 100%)`
}

export type Kind = "warmup" | "main" | "recovery"
export const KINDS: { key: Kind; label: string }[] = [
  { key: "warmup", label: "Calentamiento" },
  { key: "main", label: "Principal" },
  { key: "recovery", label: "Recuperación" },
]

type RoutineLite = { name: string; discipline: string; kind?: string | null; publishedAt?: string | Date | null }

/** Filtra entrenamientos (sesiones) por búsqueda, ámbito, disciplina y tipo. Dentro de cada filtro "o", entre filtros "y". */
export function filterRoutines<T extends RoutineLite>(rows: T[], f: { query: string; scope: Scope; disciplines: Discipline[]; kinds: Kind[] }): T[] {
  const q = norm(f.query)
  return rows.filter((r) => {
    if (f.scope === "team" && !r.publishedAt) return false
    if (f.scope === "mine" && r.publishedAt) return false
    if (f.disciplines.length && !f.disciplines.includes(r.discipline as Discipline)) return false
    if (f.kinds.length && !(r.kind && f.kinds.includes(r.kind as Kind))) return false
    if (q && !norm(r.name).includes(q)) return false
    return true
  })
}
