// Dependencias inyectables del runtime de habilidades: acceso al catálogo (base de datos). La interfaz va aquí
// para que las habilidades se prueben con un catálogo simulado, sin base de datos.

import type { Ctx } from "../ai-routines"
import type { AlternativeInfo } from "./alternatives"

export type CatalogDeps = {
  searchExercises(args: unknown, ctx: Ctx): Promise<unknown>
  /** Ejercicio objetivo + candidatos visibles del catálogo con su patrón o músculo primario. */
  findAlternativePool(exerciseId: string, ctx: Ctx): Promise<{ target: AlternativeInfo | null; pool: AlternativeInfo[] }>
}
