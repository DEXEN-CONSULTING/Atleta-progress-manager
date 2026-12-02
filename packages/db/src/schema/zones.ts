import { sql } from "drizzle-orm"
import { check, date, index, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core"
import { user } from "./auth"
import { disciplineEnum } from "./routines"
import { team } from "./teams"

/**
 * Una zona del atleta (plan-fase-1 §3.4). Misma forma que `AthleteZone` de `@atleta/endurance`
 * (que depende de este paquete, por eso se repite aquí). Unidades: FC en lpm, potencia en W, ritmo en
 * segundos (por km en carrera y ciclismo, por 100 m en natación; `paceMin` es el más rápido) y RPE 1–10.
 */
export type AthleteZoneJson = {
  zone: number
  hrMin?: number
  hrMax?: number
  paceMin?: number
  paceMax?: number
  powerMin?: number
  powerMax?: number
  rpeMin?: number
  rpeMax?: number
  label?: string
}

/** Datos de origen de las zonas (opcionales): FC máx. y de umbral (lpm), FTP (W), ritmo de umbral y CSS (s por km / por 100 m). */
export type AthleteZoneReference = {
  hrMax?: number
  hrThreshold?: number
  ftp?: number
  thresholdPaceSecondsPerKm?: number
  cssSecondsPer100m?: number
}

// Versiones de las zonas de un atleta por equipo y disciplina (append-only, D22). La vigente en una fecha es la
// de `effective_from` más reciente que no la supera. Fuerza no tiene zonas (CHECK).
export const athleteZoneSet = pgTable(
  "athlete_zone_set",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    discipline: disciplineEnum("discipline").notNull(),
    zones: jsonb("zones").$type<AthleteZoneJson[]>().notNull(),
    reference: jsonb("reference").$type<AthleteZoneReference>(),
    effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("athlete_zone_set_version_unq").on(t.teamId, t.athleteId, t.discipline, t.effectiveFrom),
    index("athlete_zone_set_lookup_idx").on(t.teamId, t.athleteId, t.discipline, t.effectiveFrom.desc()),
    check("athlete_zone_set_not_strength", sql`${t.discipline} <> 'strength'`),
  ],
)

export type AthleteZoneSet = typeof athleteZoneSet.$inferSelect
