import { isEnduranceContent, type EnduranceContent, type RoutineContent } from "@atleta/db/schema"

/**
 * Proyección de salida de una fila `routine` (D27). La columna `content` sigue tipada v1 (D18), así que los
 * clientes existentes que leen `content.items` no deben recibir v2:
 *  - fuerza: la fila sale igual y `endurance: null`;
 *  - resistencia: `content` es el placeholder `{ v: 1, items: [] }` y el contenido real va en `endurance`.
 * `discipline` ya viene en la fila. Campos aditivos: los clientes viejos los ignoran.
 */
export function toRoutineOutput<T extends { content: RoutineContent }>(
  row: T,
): Omit<T, "content"> & { content: RoutineContent; endurance: EnduranceContent | null } {
  const raw: unknown = row.content
  if (isEnduranceContent(raw)) return { ...row, content: { v: 1, items: [] }, endurance: raw }
  return { ...row, endurance: null }
}
