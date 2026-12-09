import { boolean, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { user } from "./auth"

export const teamRoleEnum = pgEnum("team_role", ["coach", "athlete"])

// Modo del equipo: classic = solo fuerza; multisport = suma natación, ciclismo y carrera (zonas, tests)
export const teamSportModeEnum = pgEnum("team_sport_mode", ["classic", "multisport"])

// Método de zonas del equipo: generic = plantilla genérica (`defaultZoneTemplate`); aiym = método AIYM (anclas Z2/Z4/Z6)
export const teamZoneMethodEnum = pgEnum("team_zone_method", ["generic", "aiym"])

export type BrandColor = { color: string }

export const team = pgTable("team", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  maxAthletes: integer("max_athletes").notNull().default(1),
  maxCoaches: integer("max_coaches").notNull().default(1),
  logoDataUrl: text("logo_data_url"),
  brandPalette: jsonb("brand_palette").$type<BrandColor>(),
  sportMode: teamSportModeEnum("sport_mode").notNull().default("classic"),
  zoneMethod: teamZoneMethodEnum("zone_method").notNull().default("generic"),
  // Ubicación de la filial (la administra el panel /admin); texto libre, ambos opcionales
  city: text("city"),
  address: text("address"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

export const teamMember = pgTable("team_member", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id")
    .notNull()
    .references(() => team.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  role: teamRoleEnum("role").notNull(),
  // Permite que un coach también aparezca como atleta en su propio equipo
  // (asignarse rutinas a sí mismo) sin cambiar su rol de gestión del equipo.
  selfAthlete: boolean("self_athlete").notNull().default(false),
  joinedAt: timestamp("joined_at").notNull().defaultNow(),
})

export const teamInvite = pgTable("team_invite", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id")
    .notNull()
    .references(() => team.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

export const teamGroup = pgTable("team_group", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  teamId: uuid("team_id")
    .notNull()
    .references(() => team.id, { onDelete: "cascade" }),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
})

export const teamGroupMember = pgTable(
  "team_group_member",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => teamGroup.id, { onDelete: "cascade" }),
    athleteId: text("athlete_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.athleteId] })],
)
