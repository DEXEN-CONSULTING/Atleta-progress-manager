// Zonas por el método AIYM (decisión 59): esquema de entrada y puente entre `aiymZones` (paquete puro) y el
// formato de zonas del atleta. Sin base de datos.
import { AIYM_Z78_CRITERIA, AIYM_Z910_CRITERIA, aiymZones, AiymZonesError, type AiymZonesResult } from "@atleta/endurance"
import { TRPCError } from "@trpc/server"
import { z } from "zod"
import { athleteZoneListSchema, validateZonesForDiscipline, zoneDisciplineSchema, zoneReferenceSchema } from "./athlete-zones-schema"

export const ZONE_METHODS = ["generic", "aiym"] as const
export type ZoneMethod = (typeof ZONE_METHODS)[number]

const anchorsSchema = z
  .object({ z2: z.number().positive().finite(), z4: z.number().positive().finite(), z6: z.number().positive().finite() })
  .strict()

/** Entrada AIYM: anclas Z2/Z4/Z6 (FC y/o valor principal), datos máximos y criterios de Z7–Z8 y Z9–Z10. */
export const aiymInputBaseSchema = z
  .object({
    discipline: zoneDisciplineSchema,
    hr: anchorsSchema.optional(),
    main: anchorsSchema.optional(),
    max: z.number().positive().finite().optional(),
    oneMin: z.number().positive().finite().optional(),
    fiveSec: z.number().positive().finite().optional(),
    criteria: z
      .object({ z7z8: z.enum(AIYM_Z78_CRITERIA as unknown as [string, ...string[]]).optional(), z9z10: z.enum(AIYM_Z910_CRITERIA as unknown as [string, ...string[]]).optional() })
      .strict()
      .optional(),
    /** FC máxima vista (opcional): se guarda en la referencia. */
    hrMax: z.number().int().optional(),
  })
  .strict()
export type AiymInput = z.infer<typeof aiymInputBaseSchema>

/** Genera y valida (mismo esquema que `zones.set`). Errores de entrada → BAD_REQUEST con mensaje claro. */
export function buildAiymZoneSet(input: AiymInput): AiymZonesResult & { reference: z.infer<typeof zoneReferenceSchema> | undefined } {
  let result: AiymZonesResult
  try {
    const { hrMax: _h, ...rest } = input
    result = aiymZones(rest as Parameters<typeof aiymZones>[0])
  } catch (e) {
    if (e instanceof AiymZonesError) throw new TRPCError({ code: "BAD_REQUEST", message: e.message })
    throw e
  }
  const issues: string[] = []
  const parsed = athleteZoneListSchema.safeParse(result.zones)
  if (!parsed.success) issues.push(...parsed.error.issues.map((i) => i.message))
  else {
    const ctx = { addIssue: (i: { message?: string }) => void issues.push(i.message ?? "inválido"), path: [] } as unknown as z.RefinementCtx
    validateZonesForDiscipline(input.discipline, parsed.data, ctx)
  }
  if (issues.length > 0) throw new TRPCError({ code: "BAD_REQUEST", message: `Las zonas generadas no son válidas: ${issues[0]}` })
  let reference: z.infer<typeof zoneReferenceSchema> | undefined
  if (input.hrMax !== undefined) {
    const r = zoneReferenceSchema.safeParse({ hrMax: input.hrMax })
    if (!r.success) throw new TRPCError({ code: "BAD_REQUEST", message: r.error.issues[0]!.message })
    reference = r.data
  }
  return { ...result, reference }
}
