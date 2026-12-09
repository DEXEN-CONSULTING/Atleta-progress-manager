import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { user } from "./auth"
import { disciplineEnum, type EnduranceNode } from "./routines"
import { team } from "./teams"

// ─── Piezas del equipo (catálogo del editor de resistencia) ────────────────────
//
// Series, calentamientos o bloques que un coach guarda desde el editor para reutilizarlos. Son del EQUIPO: los ven
// y usan todos sus coaches. `nodes` es una copia (pasos y bloques, ya validada con el esquema v2); al agregarla a un
// entrenamiento se copia con ids nuevos, así que editar una pieza o el entrenamiento nunca cambia al otro.
// `uses` cuenta cuántas veces se agregó: alimenta las sugerencias del catálogo. Fuerza no tiene piezas.

export const endurancePiece = pgTable(
  "endurance_piece",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    discipline: disciplineEnum("discipline").notNull(),
    name: text("name").notNull(),
    // warmup = calentamiento y enfriamiento; main = principal; drills = técnica
    group: text("group").notNull().default("main"),
    nodes: jsonb("nodes").$type<EnduranceNode[]>().notNull(),
    uses: integer("uses").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("endurance_piece_team_idx").on(t.teamId, t.discipline)],
)
