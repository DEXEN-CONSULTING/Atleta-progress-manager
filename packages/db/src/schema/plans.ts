import { sql } from "drizzle-orm"
import {
  check,
  date,
  foreignKey,
  jsonb,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { user } from "./auth"
import { disciplineEnum, routine, templateVisibilityEnum } from "./routines"
import { athleteZoneSet, type AthleteZoneReference } from "./zones"
import { team } from "./teams"

// ─── Planes de entrenamiento multi-semana (flag `training_plans`) ──────────────
//
// Un plan es una plantilla de N semanas (1..16); cada semana tiene huecos por día
// (weekday ISO: 1 = lunes … 7 = domingo) que apuntan a una rutina del equipo.
// Aplicar un plan a atletas crea un `training_plan_assignment` y, por cada hueco y
// fecha, un `training_session` normal (con `plan_assignment_id`/`plan_workout_id`),
// así que el atleta lo ve igual que cualquier asignado. Los atletas de una
// asignación se derivan de `athlete_session`; no se guardan aparte. Ver docs/mcp.md.

export const trainingPlanStatusEnum = pgEnum("training_plan_status", ["draft", "active", "archived"])
// Plantillas del coach (docs/dashboard-coach/modelo-datos.md §3). `week` = plantilla de una semana.
export const trainingPlanKindEnum = pgEnum("training_plan_kind", ["meso", "week"])
// Fase de periodización (misma lista que usará `season_phase.kind` en F4)
export const seasonPhaseKindEnum = pgEnum("season_phase_kind", ["transition", "base", "build", "specific", "competition"])
export const trainingPlanAssignmentStatusEnum = pgEnum("training_plan_assignment_status", ["active", "cancelled"])

export const trainingPlan = pgTable(
  "training_plan",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    name: text("name").notNull(),
    description: text("description"),
    goal: text("goal"),
    weeksCount: integer("weeks_count").notNull(),
    status: trainingPlanStatusEnum("status").notNull().default("draft"),
    kind: trainingPlanKindEnum("kind").notNull().default("meso"),
    visibility: templateVisibilityEnum("visibility").notNull().default("personal"),
    publishedAt: timestamp("published_at"),
    publishedBy: text("published_by").references(() => user.id, { onDelete: "set null" }),
    level: text("level"),
    phase: seasonPhaseKindEnum("phase"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("training_plan_team_idx").on(t.teamId),
    check("training_plan_weeks_check", sql`${t.weeksCount} between 1 and 16`),
  ],
)

// Una fila por semana 1..weeksCount (nombre, enfoque y notas opcionales)
export const trainingPlanWeek = pgTable(
  "training_plan_week",
  {
    planId: uuid("plan_id")
      .notNull()
      .references(() => trainingPlan.id, { onDelete: "cascade" }),
    weekNumber: integer("week_number").notNull(),
    name: text("name"),
    focus: text("focus"),
    notes: text("notes"),
  },
  (t) => [primaryKey({ columns: [t.planId, t.weekNumber] })],
)

// Hueco de entrenamiento: semana + día + posición dentro del día. Si se borra la
// rutina el hueco queda sin rutina (se reporta como `no_routine` al programar).
export const trainingPlanWorkout = pgTable(
  "training_plan_workout",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id").notNull(),
    weekNumber: integer("week_number").notNull(),
    weekday: integer("weekday").notNull(),
    position: integer("position").notNull().default(0),
    routineId: uuid("routine_id").references(() => routine.id, { onDelete: "set null" }),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "training_plan_workout_week_fk",
      columns: [t.planId, t.weekNumber],
      foreignColumns: [trainingPlanWeek.planId, trainingPlanWeek.weekNumber],
    }).onDelete("cascade"),
    uniqueIndex("training_plan_workout_slot_unique").on(t.planId, t.weekNumber, t.weekday, t.position),
    index("training_plan_workout_routine_idx").on(t.routineId),
    check("training_plan_workout_weekday_check", sql`${t.weekday} between 1 and 7`),
  ],
)

// ─── Temporada (F4, flag `seasons`; docs/dashboard-coach/modelo-datos.md §2.2–2.6) ───────────
//
// Reglas que NO están en la BD y valida el servicio (T4.2): fases sin traslape dentro de la temporada
// (un EXCLUDE con rangos exige la extensión btree_gist, que no se puede asumir en el Postgres administrado)
// y que las fechas de fases/eventos caigan dentro de la temporada. Sí están en la BD: una sola A por temporada.

export const seasonStatusEnum = pgEnum("season_status", ["draft", "active", "archived"])
export const eventModalityEnum = pgEnum("event_modality", ["triathlon", "duathlon", "aquathlon", "swim", "bike", "run", "other"])
export const eventPriorityEnum = pgEnum("event_priority", ["A", "B", "C"])
export const athleteTestKindEnum = pgEnum("athlete_test_kind", ["ftp", "threshold_pace", "css", "hr_max", "other"])
export const athleteTestStatusEnum = pgEnum("athlete_test_status", ["planned", "done", "cancelled"])

/** Estructura de una plantilla de temporada (V50). Semanas contadas desde 0; solo se lee completa al aplicarla. */
export type SeasonTemplateStructure = {
  phases: { kind: (typeof seasonPhaseKindEnum.enumValues)[number]; startWeek: number; weeks: number }[]
  blocks: { planId: string; startWeek: number; phase?: (typeof seasonPhaseKindEnum.enumValues)[number] }[]
  events: { label: string; weekOffset: number; priority: "A" | "B" | "C" }[]
}

export const seasonTemplate = pgTable(
  "season_template",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    name: text("name").notNull(),
    description: text("description"),
    weeksCount: integer("weeks_count").notNull(),
    visibility: templateVisibilityEnum("visibility").notNull().default("personal"),
    level: text("level"),
    publishedAt: timestamp("published_at"),
    structure: jsonb("structure").$type<SeasonTemplateStructure>().notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("season_template_team_idx").on(t.teamId),
    check("season_template_weeks_check", sql`${t.weeksCount} between 1 and 54`),
  ],
)

// Temporada de UN atleta (V25, V48). La vista de equipo es la unión de las activas.
export const season = pgTable(
  "season",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    status: seasonStatusEnum("status").notNull().default("draft"),
    templateId: uuid("template_id").references(() => seasonTemplate.id, { onDelete: "set null" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("season_team_athlete_idx").on(t.teamId, t.athleteId, t.startDate),
    check("season_dates_check", sql`${t.endDate} >= ${t.startDate} AND ${t.endDate} - ${t.startDate} <= 380`),
  ],
)

// Fases como rangos de fechas (V29). Sin traslape: lo valida el servicio.
export const seasonPhase = pgTable(
  "season_phase",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    kind: seasonPhaseKindEnum("kind").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
  },
  (t) => [
    index("season_phase_season_idx").on(t.seasonId, t.startDate),
    check("season_phase_dates_check", sql`${t.endDate} >= ${t.startDate}`),
  ],
)

// Competencia del equipo (varios atletas van a la misma); la prioridad es del atleta (`season_event`).
export const teamEvent = pgTable(
  "team_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    eventDate: date("event_date", { mode: "string" }).notNull(),
    modality: eventModalityEnum("modality").notNull(),
    distanceLabel: text("distance_label"),
    location: text("location"),
    notes: text("notes"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("team_event_team_date_idx").on(t.teamId, t.eventDate)],
)

export const seasonEvent = pgTable(
  "season_event",
  {
    seasonId: uuid("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => teamEvent.id, { onDelete: "cascade" }),
    priority: eventPriorityEnum("priority").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.seasonId, t.eventId] }),
    index("season_event_event_idx").on(t.eventId),
    // A lo más una competencia A por temporada (ancla la periodización hacia atrás, V26)
    uniqueIndex("season_event_single_a_idx").on(t.seasonId).where(sql`${t.priority} = 'A'`),
  ],
)

export const athleteTest = pgTable(
  "athlete_test",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    seasonId: uuid("season_id").references(() => season.id, { onDelete: "set null" }),
    discipline: disciplineEnum("discipline").notNull(),
    kind: athleteTestKindEnum("kind").notNull(),
    testDate: date("test_date", { mode: "string" }).notNull(),
    status: athleteTestStatusEnum("status").notNull().default("planned"),
    result: jsonb("result").$type<AthleteZoneReference>(),
    zoneSetId: uuid("zone_set_id").references(() => athleteZoneSet.id, { onDelete: "set null" }),
    notes: text("notes"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("athlete_test_athlete_idx").on(t.teamId, t.athleteId, t.testDate),
    index("athlete_test_season_idx").on(t.seasonId),
    check("athlete_test_not_strength", sql`${t.discipline} <> 'strength'`),
  ],
)

// Aplicación de un plan a atletas a partir de `startDate`. Sobrevive al borrado del
// plan (plan_id → null) para no perder el vínculo de las sesiones ya creadas.
export const trainingPlanAssignment = pgTable("training_plan_assignment", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id").references(() => trainingPlan.id, { onDelete: "set null" }),
  teamId: uuid("team_id")
    .notNull()
    .references(() => team.id, { onDelete: "cascade" }),
  assignedBy: text("assigned_by")
    .notNull()
    .references(() => user.id),
  startDate: date("start_date").notNull(),
  status: trainingPlanAssignmentStatusEnum("status").notNull().default("active"),
  // Etiqueta del mesociclo dentro de una temporada (F4); borrar la temporada no borra lo asignado
  seasonId: uuid("season_id").references(() => season.id, { onDelete: "set null" }),
  phase: seasonPhaseKindEnum("phase"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  cancelledAt: timestamp("cancelled_at"),
})
