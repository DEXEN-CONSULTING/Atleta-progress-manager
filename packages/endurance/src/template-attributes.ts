// Catálogo ÚNICO de los atributos de plantilla (deporte, distancia, nivel por disciplina y contenido). Lo comparten
// la API (validación y filtros), el MCP y la web. Reemplaza los códigos compuestos de AIYM (`ME1C10KB2COM`): cada
// fragmento es un atributo que se filtra por separado. Ver docs/multideporte/aiym.md §4.1–4.2 y decisiones.md (D59).
//
// Para extender un catálogo basta con agregar una entrada aquí: las columnas de la BD son texto (salvo `sport`, que
// reutiliza el enum `event_modality`, cuyos valores se comprueban en una prueba de la API).
//
// Lo que NO está confirmado con el cliente se deja sin descripción: el nivel y el contenido se muestran con su
// código; las distancias de triatlón marcadas `provisional` llevan una etiqueta inferida que hay que validar.

export type AttributeOption = {
  value: string
  label: string
  /** Etiqueta inferida, pendiente de confirmar con el cliente. */
  provisional?: boolean
}

// ─── Deporte / modalidad ──────────────────────────────────────────────────────

/** Mismos valores que el enum `event_modality` (agrega `hyrox`), en el orden en que aparecen en el panel de AIYM. */
export const TEMPLATE_SPORTS = ["bike", "swim", "run", "triathlon", "duathlon", "aquathlon", "hyrox", "other"] as const
export type TemplateSport = (typeof TEMPLATE_SPORTS)[number]

export const TEMPLATE_SPORT_OPTIONS: readonly (AttributeOption & { value: TemplateSport })[] = [
  { value: "bike", label: "Ciclismo" },
  { value: "swim", label: "Natación" },
  { value: "run", label: "Carrera" },
  { value: "triathlon", label: "Triatlón" },
  { value: "duathlon", label: "Duatlón" },
  { value: "aquathlon", label: "Acuatlón" },
  { value: "hyrox", label: "Hyrox" },
  { value: "other", label: "Otro" },
]

// ─── Distancia ────────────────────────────────────────────────────────────────

export type DistanceOption = AttributeOption & {
  /** Deportes en los que se ofrece al editar (la API no lo exige: una plantilla puede tener cualquier combinación). */
  sports: readonly TemplateSport[]
}

const TRI: readonly TemplateSport[] = ["triathlon"]
const RUN: readonly TemplateSport[] = ["run"]

/**
 * Catálogo de distancias. Triatlón: códigos vistos en AIYM. Etiquetas con `provisional`: inferidas del código
 * (SSP/SPR/OLI/MIM/IMN); las que no se conocen (MPT y las variantes con prefijo B) muestran solo el código.
 */
export const TEMPLATE_DISTANCES: readonly DistanceOption[] = [
  { value: "SSP", label: "Super sprint", provisional: true, sports: TRI },
  { value: "SPR", label: "Sprint", provisional: true, sports: TRI },
  { value: "OLI", label: "Olímpico", provisional: true, sports: TRI },
  { value: "MIM", label: "Medio Ironman", provisional: true, sports: TRI },
  { value: "IMN", label: "Ironman", provisional: true, sports: TRI },
  { value: "MPT", label: "MPT", provisional: true, sports: TRI },
  { value: "BSSP", label: "BSSP", provisional: true, sports: TRI },
  { value: "BSPR", label: "BSPR", provisional: true, sports: TRI },
  { value: "BOLI", label: "BOLI", provisional: true, sports: TRI },
  { value: "BMIM", label: "BMIM", provisional: true, sports: TRI },
  { value: "BIMN", label: "BIMN", provisional: true, sports: TRI },
  { value: "5K", label: "5 km", sports: RUN },
  { value: "10K", label: "10 km", sports: RUN },
  { value: "21K", label: "21 km (media maratón)", sports: RUN },
  { value: "42K", label: "42 km (maratón)", sports: RUN },
]

// ─── Nivel por disciplina ─────────────────────────────────────────────────────

/** De menor a mayor, como aparecen en AIYM. El significado de cada código está por confirmar: se muestra el código. */
export const TEMPLATE_LEVELS = ["EI", "EN", "N2", "N1", "A2", "A1", "B2", "B1", "IN", "SE"] as const
export type TemplateLevel = (typeof TEMPLATE_LEVELS)[number]

export const TEMPLATE_LEVEL_OPTIONS: readonly (AttributeOption & { value: TemplateLevel })[] = TEMPLATE_LEVELS.map((value) => ({ value, label: value }))

/** Disciplinas que tienen nivel propio. */
export const TEMPLATE_LEVEL_DISCIPLINES = ["swim", "bike", "run"] as const
export type TemplateLevelDiscipline = (typeof TEMPLATE_LEVEL_DISCIPLINES)[number]

// ─── Contenido (multivalor) ───────────────────────────────────────────────────

/** Z1–Z10, T1, T2, CA y DT. CA y DT están por confirmar; T1/T2 probablemente son transiciones: se muestra el código. */
export const TEMPLATE_CONTENT_TAGS = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8", "Z9", "Z10", "T1", "T2", "CA", "DT"] as const
export type TemplateContentTag = (typeof TEMPLATE_CONTENT_TAGS)[number]

export const TEMPLATE_CONTENT_OPTIONS: readonly (AttributeOption & { value: TemplateContentTag })[] = TEMPLATE_CONTENT_TAGS.map((value) => ({ value, label: value }))

export const MAX_TEMPLATE_CONTENT_TAGS = TEMPLATE_CONTENT_TAGS.length

// ─── Forma de los atributos ───────────────────────────────────────────────────

/** Atributos de una plantilla (plan, plantilla de temporada o rutina de resistencia). Todo es opcional. */
export type TemplateAttributes = {
  sport: TemplateSport | null
  /** Código del catálogo de distancias (`TEMPLATE_DISTANCES`). */
  distance: string | null
  levels: Record<TemplateLevelDiscipline, TemplateLevel | null>
  content: TemplateContentTag[]
}

export const emptyTemplateAttributes = (): TemplateAttributes => ({
  sport: null,
  distance: null,
  levels: { swim: null, bike: null, run: null },
  content: [],
})

/** Columnas de las tres tablas (`training_plan`, `season_template`, `routine`) que guardan los atributos. */
export type TemplateAttributeColumns = {
  sport: string | null
  distance: string | null
  levelSwim: string | null
  levelBike: string | null
  levelRun: string | null
  contentTags: string[]
}

const has = <T extends string>(list: readonly T[], v: string | null | undefined): v is T => v != null && (list as readonly string[]).includes(v)

export const isTemplateSport = (v: string | null | undefined): v is TemplateSport => has(TEMPLATE_SPORTS, v)
export const isTemplateLevel = (v: string | null | undefined): v is TemplateLevel => has(TEMPLATE_LEVELS, v)
export const isTemplateContentTag = (v: string | null | undefined): v is TemplateContentTag => has(TEMPLATE_CONTENT_TAGS, v)
export const isTemplateDistance = (v: string | null | undefined): boolean => v != null && TEMPLATE_DISTANCES.some((d) => d.value === v)

/** Códigos de distancia, como tupla para `z.enum`. */
export const TEMPLATE_DISTANCE_CODES = TEMPLATE_DISTANCES.map((d) => d.value) as [string, ...string[]]

/** Distancias que se ofrecen para un deporte (sin deporte, todas). */
export function distancesForSport(sport: TemplateSport | null | undefined): readonly DistanceOption[] {
  return sport ? TEMPLATE_DISTANCES.filter((d) => d.sports.includes(sport)) : TEMPLATE_DISTANCES
}

export const sportLabel = (v: string | null | undefined): string => TEMPLATE_SPORT_OPTIONS.find((o) => o.value === v)?.label ?? v ?? ""
/** Etiqueta legible; un código que ya no está en el catálogo se muestra tal cual (no se pierde información). */
export const distanceLabel = (v: string | null | undefined): string => TEMPLATE_DISTANCES.find((o) => o.value === v)?.label ?? v ?? ""

/** Columnas de la BD → forma agrupada. Valores desconocidos se conservan tal cual si son texto (catálogos extensibles). */
export function attributesFromColumns(row: TemplateAttributeColumns): TemplateAttributes {
  return {
    sport: row.sport as TemplateSport | null,
    distance: row.distance,
    levels: { swim: row.levelSwim as TemplateLevel | null, bike: row.levelBike as TemplateLevel | null, run: row.levelRun as TemplateLevel | null },
    content: (row.contentTags ?? []) as TemplateContentTag[],
  }
}

/** ¿Tiene algún atributo? (para mostrar chips o la sección vacía) */
export function hasTemplateAttributes(a: TemplateAttributes): boolean {
  return a.sport != null || a.distance != null || a.content.length > 0 || TEMPLATE_LEVEL_DISCIPLINES.some((d) => a.levels[d] != null)
}

/** Cadena corta para chips y resúmenes: "Triatlón · SPR · Nat N1 · Bici A2 · Z2, Z3". */
export function summarizeTemplateAttributes(a: TemplateAttributes): string[] {
  const out: string[] = []
  if (a.sport) out.push(sportLabel(a.sport))
  if (a.distance) out.push(distanceLabel(a.distance))
  const short = { swim: "Nat", bike: "Bici", run: "Carr" } as const
  for (const d of TEMPLATE_LEVEL_DISCIPLINES) if (a.levels[d]) out.push(`${short[d]} ${a.levels[d]}`)
  if (a.content.length) out.push(a.content.join(", "))
  return out
}
