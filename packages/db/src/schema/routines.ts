import { sql } from "drizzle-orm"
import { jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { user } from "./auth"
import { team } from "./teams"

// ─── Content types ─────────────────────────────────────────────────────────────

export type SetType     = "reps" | "time" | "distance" | "amrap"
export type LoadType    = "fixed_kg" | "percent_rm" | "rpe"
export type ExerciseGoal = "strength" | "hypertrophy" | "endurance" | "power" | "cardio" | "recovery"

export type RoutineSet = {
  setNumber: number
  setType: SetType
  targetReps?: number
  targetDurationSeconds?: number
  targetDistanceMeters?: number
  loadType?: LoadType
  loadValue?: number
}

export type RoutineExerciseContent = {
  id: string              // UUID estable — referenciado por athleteSetCompletion.routineExerciseId
  exerciseId: string
  order: number
  tempo?: string          // "3-1-2-0"
  restSeconds?: number
  goal?: ExerciseGoal
  notes?: string
  /** "Por cada lado": reps/tiempo de cada serie aplican a cada lado (unilateral). Ausente = false. */
  perSide?: boolean
  sets: RoutineSet[]
}

export type RoutineItemExercise = { type: "exercise" } & RoutineExerciseContent

export type RoutineItemBlock = {
  type: "block"
  id: string
  order: number
  name?: string
  rounds: number
  /** Descanso al terminar una vuelta completa del circuito, antes de iniciar la siguiente. */
  restBetweenRoundsSeconds?: number
  exercises: RoutineExerciseContent[]
}

export type RoutineContent = {
  v: 1
  mode?: "sequential" | "circuit"
  circuitRounds?: number
  items: Array<RoutineItemExercise | RoutineItemBlock>
}

// ─── Contenido de resistencia (v: 2) ───────────────────────────────────────────
// Natación, ciclismo y carrera. Ver docs/multideporte/plan-fase-1.md §3.2.

export type EnduranceDiscipline = "swim" | "bike" | "run"
export type EnduranceEnvironment = "pool_25" | "pool_50" | "open_water" | "indoor" | "outdoor" | "track" | "trail"
export type EndurancePhase = "warmup" | "main" | "cooldown" | "drills" | "recovery"
export type SwimStroke = "free" | "back" | "breast" | "fly" | "im" | "choice"
export type SwimVariant = "full" | "kick" | "pull" | "drill"
export type SwimEquipment = "pull_buoy" | "paddles" | "fins" | "kickboard" | "snorkel"

/** Cómo se mide un paso: por distancia, por tiempo o abierto ("técnica libre"). */
export type EnduranceMeasure =
  | { kind: "distance"; meters: number }
  | { kind: "time"; seconds: number }
  | { kind: "open" }

export type EnduranceTarget = {
  zone?: number                    // 1..10, según las zonas del atleta
  zoneTo?: number                  // rango o progresivo Z3–Z4
  progressive?: boolean
  rpe?: number                     // 1..10, si no se usan zonas
  paceSecondsPerKm?: number        // carrera (alternativa a zona)
  paceSecondsPer100m?: number      // natación
  powerPctFtp?: number             // ciclismo
  cadenceRpm?: [number, number]
}

export type EnduranceRest =
  | { kind: "rest"; seconds: number }      // descanso fijo
  | { kind: "sendoff"; seconds: number }   // salida cada (c/)

export type EnduranceStep = {
  type: "step"
  id: string                       // uuid estable
  phase: EndurancePhase
  measure: EnduranceMeasure
  target?: EnduranceTarget
  swim?: { stroke?: SwimStroke; variant?: SwimVariant; equipment?: SwimEquipment[] }
  rest?: EnduranceRest
  label?: string
  notes?: string
}

export type EnduranceRepeat = {
  type: "repeat"
  id: string
  times: number                    // 2..50
  steps: EnduranceNode[]           // a lo más 2 niveles de anidación
  restAfterSeconds?: number        // descanso entre bloques
  label?: string
}

export type EnduranceNode = EnduranceStep | EnduranceRepeat

export type EnduranceContent = {
  v: 2
  format: "endurance"
  discipline: EnduranceDiscipline
  environment?: EnduranceEnvironment
  notes?: string
  steps: EnduranceNode[]
}

/** Cualquier contenido guardado en `routine.content` / `training_session.routine_snapshot`: v1 (fuerza) o v2 (resistencia). */
export type AnyRoutineContent = RoutineContent | EnduranceContent

/** Guard: contenido v2 (resistencia). Acepta null/undefined y cualquier valor desconocido. */
export function isEnduranceContent(c: unknown): c is EnduranceContent {
  return typeof c === "object" && c !== null && (c as { v?: unknown }).v === 2
}

// ─── Schema ────────────────────────────────────────────────────────────────────

// Plantillas: personal del coach o publicada al equipo (modelo-datos §3, V32)
export const templateVisibilityEnum = pgEnum("template_visibility", ["personal", "team"])

export const routineCategoryEnum = pgEnum("routine_category", ["evaluation", "training"])

/** Tipo fijo de un entrenamiento (no aplica a evaluaciones): calentamiento, principal o recuperación. */
export const routineKindEnum = pgEnum("routine_kind", ["warmup", "main", "recovery"])
export type RoutineKind = (typeof routineKindEnum.enumValues)[number]

/** Disciplina de la rutina: `strength` (todo lo existente) o resistencia (natación, ciclismo, carrera). */
export const disciplineEnum = pgEnum("discipline", ["strength", "swim", "bike", "run"])
export type Discipline = (typeof disciplineEnum.enumValues)[number]

// Modalidad de una competencia o de una plantilla (atributo `sport`). `hyrox` se agregó con los atributos de plantilla (D58).
export const eventModalityEnum = pgEnum("event_modality", ["triathlon", "duathlon", "aquathlon", "swim", "bike", "run", "other", "hyrox"])

// Atributos de plantilla (D58): reemplazan los códigos compuestos de AIYM. Mismas columnas en `training_plan`,
// `season_template` y `routine`; el catálogo de valores vive en `@atleta/endurance` (template-attributes.ts) y la API
// valida con él. Todo es opcional; `level` (texto libre) sigue siendo una etiqueta aparte, no se migra a estos códigos.
export const templateAttributeColumns = () => ({
  // Deporte/modalidad: reutiliza `event_modality` (ciclismo, natación, carrera, triatlón, duatlón, acuatlón, hyrox, otro)
  sport: eventModalityEnum("sport"),
  // Código del catálogo de distancias (SPR, OLI, 10K, 42K…): texto para poder extender el catálogo sin migrar
  distance: text("distance"),
  // Nivel por disciplina (EI, EN, N2, N1, A2, A1, B2, B1, IN, SE)
  levelSwim: text("level_swim"),
  levelBike: text("level_bike"),
  levelRun: text("level_run"),
  // Contenido (multivalor): Z1–Z10, T1, T2, CA, DT
  contentTags: text("content_tags").array().notNull().default(sql`'{}'::text[]`),
})

export const routine = pgTable("routine", {
  id:        uuid("id").primaryKey().defaultRandom(),
  name:      text("name").notNull(),
  teamId:    uuid("team_id").notNull().references(() => team.id, { onDelete: "cascade" }),
  createdBy: text("created_by").notNull().references(() => user.id),
  category:  routineCategoryEnum("category").notNull().default("training"),
  // category='evaluation' → null; category='training' → not null (default 'main'). Regla aplicada en la API.
  kind:      routineKindEnum("kind"),
  discipline: disciplineEnum("discipline").notNull().default("strength"),
  // El tipo de la columna sigue siendo v1: ensancharlo a `RoutineContent | EnduranceContent` rompe ~100 usos
  // (api, web, mobile). Las rutinas de resistencia guardan `EnduranceContent` (v: 2) y se leen con
  // `routineAnyContentSchema`; las salidas de la API lo proyectan (`toRoutineOutput`, D27).
  content:   jsonb("content").$type<RoutineContent>().notNull().default({ v: 1, items: [] } as RoutineContent),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  // Archivada: sale de las listas por defecto y no se puede asignar; se puede restaurar
  archivedAt: timestamp("archived_at"),
  visibility: templateVisibilityEnum("visibility").notNull().default("personal"),
  publishedAt: timestamp("published_at"),
  publishedBy: text("published_by").references(() => user.id, { onDelete: "set null" }),
  ...templateAttributeColumns(),
})
