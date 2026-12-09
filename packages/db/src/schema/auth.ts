import { boolean, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core"

// Estado de acceso de la cuenta. Con ADMIN_ACCESS activo, las cuentas nuevas nacen `pending` y un administrador
// las aprueba o rechaza desde /admin; sin el flag todas nacen `approved`. `rejected` deja rastro (no se borra).
export const userAccessStatusEnum = pgEnum("user_access_status", ["approved", "pending", "rejected"])

// better-auth required tables — do not rename columns
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull(),
  image: text("image"),
  // Rol global (independiente del rol por equipo de `team_member`): puede entrar al panel /admin.
  isAdmin: boolean("is_admin").notNull().default(false),
  accessStatus: userAccessStatusEnum("access_status").notNull().default("approved"),
  // Rastro de la última decisión del administrador sobre el acceso (aprobar, rechazar, reabrir)
  accessDecidedAt: timestamp("access_decided_at"),
  accessDecidedBy: text("access_decided_by"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
})

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
})

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
})

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
})
