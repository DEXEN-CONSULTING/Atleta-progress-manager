// Entrada "amigable" de contenido de resistencia (v: 2) para clientes externos (herramientas MCP:
// create_routine, update_routine). Módulo puro, sin base de datos. Es el equivalente de
// routine-content-input.ts para fuerza (D43).
//
// Frente a EnduranceContent (lo que se guarda) la entrada:
//   - no lleva `v`, `format` ni `discipline` (la disciplina es la de la rutina; ver normalizeEnduranceContent);
//   - el `id` de pasos y bloques es opcional (se genera si falta o se repite; conservarlo mantiene estable
//     la identidad del paso, p. ej. al reemplazar el contenido con update_routine);
//   - el resto de campos son exactamente los del schema que se guarda (enduranceStepSchema, objetivo,
//     medida, descanso…), así que lo que devuelve get_routine "detail" vuelve a entrar tal cual.
// normalizeEnduranceContent la convierte a EnduranceContent y la valida con enduranceContentSchema (topes,
// ids únicos, ambiente según disciplina…); toEnduranceInput es la inversa (formato "detail").

import type { EnduranceContent, EnduranceNode } from "@atleta/db/schema"
import { z } from "zod"
import {
  enduranceContentSchema,
  enduranceStepSchema,
  MAX_ENDURANCE_NODES,
  MAX_REPEAT_TIMES,
  MAX_SESSION_SECONDS,
  MAX_TEXT_CHARS,
  MIN_REPEAT_TIMES,
} from "./endurance-content-schema"

/** Disciplinas de resistencia que acepta la herramienta (y `strength` para fuerza). */
export const ROUTINE_DISCIPLINES = ["strength", "swim", "bike", "run"] as const
/** Tamaño máximo del contenido serializado (JSON) que acepta la entrada. */
export const MAX_ENDURANCE_INPUT_JSON_CHARS = 60_000

const optionalId = z.string().uuid().optional()

const stepInputSchema = enduranceStepSchema.extend({ id: optionalId })

const repeatFields = {
  type: z.literal("repeat"),
  id: optionalId,
  times: z.number().int().min(MIN_REPEAT_TIMES).max(MAX_REPEAT_TIMES),
  restAfterSeconds: z.number().int().positive().max(MAX_SESSION_SECONDS).optional(),
  label: z.string().max(MAX_TEXT_CHARS).optional(),
}

// Anidación explícita (sin z.lazy), igual que el schema que se guarda: el bloque interno solo contiene pasos
const innerRepeatInputSchema = z
  .object({ ...repeatFields, steps: z.array(stepInputSchema).min(1).max(MAX_ENDURANCE_NODES) })
  .strict()

const outerRepeatInputSchema = z
  .object({ ...repeatFields, steps: z.array(z.union([stepInputSchema, innerRepeatInputSchema])).min(1).max(MAX_ENDURANCE_NODES) })
  .strict()

export const enduranceNodeInputSchema = z.union([stepInputSchema, outerRepeatInputSchema])

export const enduranceContentInputSchema = z
  .object({
    environment: z.enum(["pool_25", "pool_50", "open_water", "indoor", "outdoor", "track", "trail"]).optional(),
    notes: z.string().max(2000).optional(),
    steps: z.array(enduranceNodeInputSchema).max(MAX_ENDURANCE_NODES),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (JSON.stringify(value).length > MAX_ENDURANCE_INPUT_JSON_CHARS) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `El contenido supera ${MAX_ENDURANCE_INPUT_JSON_CHARS} caracteres` })
    }
  })

export type EnduranceContentInput = z.infer<typeof enduranceContentInputSchema>
export type EnduranceNodeInput = z.infer<typeof enduranceNodeInputSchema>

// ─── Entrada → EnduranceContent ───────────────────────────────────────────────

/**
 * Convierte la entrada (`EnduranceContentInput`; se acepta `unknown` porque la herramienta MCP publica un
 * schema compacto y la validación completa ocurre aquí) a EnduranceContent de la `discipline` dada: genera los ids que faltan o se repiten y
 * valida el resultado con enduranceContentSchema. Lanza ZodError si no cumple el schema de entrada o el
 * guardado (topes de la sesión, ambiente que no corresponde a la disciplina, pasos de natación en bici…).
 */
export function normalizeEnduranceContent(
  raw: unknown,
  discipline: "swim" | "bike" | "run",
  opts: { newId?: () => string } = {},
): EnduranceContent {
  const input = enduranceContentInputSchema.parse(raw)
  const newId = opts.newId ?? (() => crypto.randomUUID())
  const used = new Set<string>()
  const idFor = (id: string | undefined) => {
    let next = id && !used.has(id) ? id : newId()
    while (used.has(next)) next = newId()
    used.add(next)
    return next
  }

  const toNode = (node: EnduranceNodeInput): EnduranceNode => {
    if (node.type === "step") return { ...node, id: idFor(node.id) } as EnduranceNode
    const id = idFor(node.id)
    return { ...node, id, steps: node.steps.map((s) => toNode(s)) } as EnduranceNode
  }

  return enduranceContentSchema.parse({
    v: 2,
    format: "endurance",
    discipline,
    ...(input.environment !== undefined && { environment: input.environment }),
    ...(input.notes !== undefined && { notes: input.notes }),
    steps: input.steps.map(toNode),
  })
}

// ─── EnduranceContent → entrada (inversa) ─────────────────────────────────────

/**
 * Inversa de normalizeEnduranceContent: quita `v`, `format` y `discipline` y conserva los ids. Se usa para
 * devolver la rutina en un formato que update_routine acepta tal cual. No valida.
 */
export function toEnduranceInput(content: EnduranceContent): EnduranceContentInput {
  return {
    ...(content.environment !== undefined && { environment: content.environment }),
    ...(content.notes !== undefined && { notes: content.notes }),
    steps: structuredClone(content.steps) as EnduranceContentInput["steps"],
  }
}
