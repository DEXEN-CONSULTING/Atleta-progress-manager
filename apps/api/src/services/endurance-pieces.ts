import type { EnduranceContent, EnduranceNode } from "@atleta/db/schema"
import { z } from "zod"
import { enduranceContentSchema } from "./endurance-content-schema"

// Piezas del equipo (tabla `endurance_piece`): reglas puras de validación.

export const PIECE_GROUPS = ["warmup", "main", "drills"] as const
export const PIECE_DISCIPLINES = ["swim", "bike", "run"] as const
export const MAX_PIECE_NAME = 80
/** Piezas por equipo y disciplina (evita catálogos que crecen sin control). */
export const MAX_PIECES_PER_DISCIPLINE = 200

export const pieceNameSchema = z.string().trim().min(1, "Ponle un nombre a la pieza").max(MAX_PIECE_NAME)

/**
 * Valida los nodos de una pieza como si fueran un entrenamiento de esa disciplina (mismos límites y reglas que el
 * contenido v2). Devuelve el mensaje del primer problema, o null si es válida.
 */
export function pieceNodesError(discipline: EnduranceContent["discipline"], nodes: EnduranceNode[]): string | null {
  if (nodes.length === 0) return "La pieza no tiene pasos"
  const res = enduranceContentSchema.safeParse({ v: 2, format: "endurance", discipline, steps: nodes })
  return res.success ? null : (res.error.issues[0]?.message ?? "La pieza no es válida")
}
