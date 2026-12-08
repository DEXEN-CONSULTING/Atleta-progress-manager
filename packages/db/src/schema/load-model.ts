import { sql } from "drizzle-orm"
import { check, date, jsonb, pgEnum, pgTable, smallint, timestamp, unique, uuid, text } from "drizzle-orm/pg-core"
import { user } from "./auth"
import { team } from "./teams"

/** Método de carga del equipo: `eco` usa la tabla de puntajes; `srpe` = explícitamente sin tabla (V12). */
export const loadMethodEnum = pgEnum("load_method", ["eco", "srpe"])

/** Factor por disciplina de la tabla de ECOs. Fuerza no lleva factor (D40). */
export type LoadDisciplineFactors = { swim: number; bike: number; run: number }

// Modelo de carga del equipo (V45–V47). Append-only como las zonas: la vigente en una fecha es la de
// `effective_from` más reciente que no la supera; guardar el mismo día reemplaza esa versión.
// Los rangos de puntajes y factores (0 < p ≤ 50, no decreciente, 0 < f ≤ 2) se validan en el servicio.
export const teamLoadModel = pgTable(
  "team_load_model",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    method: loadMethodEnum("method").notNull(),
    zoneCount: smallint("zone_count").notNull(),
    zoneScores: jsonb("zone_scores").$type<number[]>().notNull(),
    disciplineFactors: jsonb("discipline_factors").$type<LoadDisciplineFactors>().notNull(),
    effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("team_load_model_version_unq").on(t.teamId, t.effectiveFrom),
    check("team_load_model_zone_count", sql`${t.zoneCount} IN (5, 7, 8, 10)`),
    check("team_load_model_scores_len", sql`jsonb_typeof(${t.zoneScores}) = 'array' AND jsonb_array_length(${t.zoneScores}) = ${t.zoneCount}`),
  ],
)

export type TeamLoadModel = typeof teamLoadModel.$inferSelect
