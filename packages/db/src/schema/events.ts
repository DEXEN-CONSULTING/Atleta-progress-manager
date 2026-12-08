import { sql } from "drizzle-orm"
import { check, date, index, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { user } from "./auth"
import { team } from "./teams"

// ─── Eventos globales (flag `events`) ──────────────────────────────────────────
//
// Distintos de `team_event` (competencias de la temporada de un equipo): estos los crea cualquier coach, duran
// uno o varios días (sin hora) y los ven los demás según su visibilidad. El coach inscribe a SUS atletas y la
// inscripción hace que el evento aparezca en el calendario.
//
//   public  = lo ven todos los coaches de la app (eventos importantes).
//   team    = solo el equipo que lo creó (la filial: p. ej. una evaluación grupal).
//   athlete = solo el equipo que lo creó y un atleta (`athlete_id`), que queda inscrito.

export const globalEventVisibilityEnum = pgEnum("global_event_visibility", ["public", "team", "athlete"])

export const globalEvent = pgTable(
  "global_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Equipo que lo creó (la "filial" autora); puede editarlo y borrarlo
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    name: text("name").notNull(),
    description: text("description"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    visibility: globalEventVisibilityEnum("visibility").notNull().default("public"),
    // Solo con visibility = 'athlete'
    athleteId: text("athlete_id").references(() => user.id, { onDelete: "cascade" }),
    // Claves predefinidas (swim, bike, run, swim_bike, swim_run, bike_run, triathlon) y etiquetas libres
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    // Imagen opcional como data URL (la web la reduce antes de enviarla): miniatura para tarjetas y versión grande para el detalle
    imageThumbDataUrl: text("image_thumb_data_url"),
    imageDataUrl: text("image_data_url"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("global_event_dates_idx").on(t.startDate, t.endDate),
    index("global_event_team_idx").on(t.teamId),
    check("global_event_dates_check", sql`${t.endDate} >= ${t.startDate}`),
    check("global_event_athlete_check", sql`(${t.visibility} = 'athlete') = (${t.athleteId} IS NOT NULL)`),
  ],
)

// Atleta inscrito por el coach de su equipo (`team_id` = equipo desde el que se inscribió)
export const globalEventEnrollment = pgTable(
  "global_event_enrollment",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => globalEvent.id, { onDelete: "cascade" }),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    enrolledBy: text("enrolled_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.eventId, t.athleteId] }),
    index("global_event_enrollment_team_idx").on(t.teamId, t.athleteId),
  ],
)
