// Esquema zod de las zonas por atleta (plan-fase-1 §3.4, D12). Módulo puro, sin base de datos.
// Formato fijado en @atleta/endurance (types.ts): FC en lpm, potencia en W, ritmo en segundos
// (por km en carrera y ciclismo, por 100 m en natación; `paceMin` es el más rápido) y RPE 1–10.
import { REFERENCE_CSS_RANGE, REFERENCE_FTP_RANGE, REFERENCE_HR_RANGE, REFERENCE_THRESHOLD_PACE_RANGE } from "@atleta/endurance"
import { z } from "zod"
import { MAX_ZONE, MIN_ZONE } from "./endurance-content-schema"

/** Disciplinas con zonas: fuerza no tiene. */
export const ZONE_DISCIPLINES = ["swim", "bike", "run"] as const
export type ZoneDiscipline = (typeof ZONE_DISCIPLINES)[number]

export const MAX_ZONE_LABEL_CHARS = 40
/** Frecuencia cardiaca (lpm). */
export const HR_RANGE = [20, 260] as const
/** Potencia (W). */
export const POWER_WATTS_RANGE = [0, 3000] as const
/** Ritmo en segundos: por km (carrera, ciclismo) y por 100 m (natación). */
export const ZONE_PACE_SECONDS_PER_KM_RANGE = [30, 3600] as const
export const ZONE_PACE_SECONDS_PER_100M_RANGE = [10, 1200] as const
export const RPE_RANGE = [1, 10] as const
/** Años aceptados en `effective_from` (fuera de esto Postgres puede fallar con 500). */
export const EFFECTIVE_FROM_YEAR_RANGE = [1900, 2100] as const

const range = (r: readonly [number, number]) => z.number().min(r[0]).max(r[1])
const intRange = (r: readonly [number, number]) => z.number().int().min(r[0]).max(r[1])

const FIELD_PAIRS = [
  ["hrMin", "hrMax"],
  ["paceMin", "paceMax"],
  ["powerMin", "powerMax"],
  ["rpeMin", "rpeMax"],
] as const

/** Una zona. El tope de ritmo depende de la disciplina y se valida en `athleteZonesInputSchema`. */
export const athleteZoneSchema = z
  .object({
    zone: z.number().int().min(MIN_ZONE).max(MAX_ZONE),
    hrMin: intRange(HR_RANGE).optional(),
    hrMax: intRange(HR_RANGE).optional(),
    paceMin: z.number().positive().optional(),
    paceMax: z.number().positive().optional(),
    powerMin: intRange(POWER_WATTS_RANGE).optional(),
    powerMax: intRange(POWER_WATTS_RANGE).optional(),
    rpeMin: intRange(RPE_RANGE).optional(),
    rpeMax: intRange(RPE_RANGE).optional(),
    label: z.string().trim().min(1).max(MAX_ZONE_LABEL_CHARS).optional(),
  })
  .strict()
  .superRefine((z0, ctx) => {
    for (const [lo, hi] of FIELD_PAIRS) {
      if (z0[lo] !== undefined && z0[hi] !== undefined && z0[lo]! > z0[hi]!) {
        ctx.addIssue({ code: "custom", path: [lo], message: `${lo} no puede ser mayor que ${hi}` })
      }
    }
    const hasRange = FIELD_PAIRS.some(([lo, hi]) => z0[lo] !== undefined || z0[hi] !== undefined)
    if (!hasRange) ctx.addIssue({ code: "custom", message: "Cada zona necesita al menos un rango (FC, ritmo, potencia o RPE)" })
  })

export const athleteZoneListSchema = z
  .array(athleteZoneSchema)
  .min(MIN_ZONE)
  .max(MAX_ZONE)
  .superRefine((zones, ctx) => {
    // Numeradas 1..n, sin huecos ni repetidas, en orden
    zones.forEach((zone, i) => {
      if (zone.zone !== i + 1) {
        ctx.addIssue({ code: "custom", path: [i, "zone"], message: `Las zonas deben numerarse 1..${zones.length} en orden, sin huecos ni repetidas (se esperaba ${i + 1})` })
      }
    })
  })

export const zoneReferenceSchema = z
  .object({
    hrMax: intRange(REFERENCE_HR_RANGE).optional(),
    hrThreshold: intRange(REFERENCE_HR_RANGE).optional(),
    ftp: intRange(REFERENCE_FTP_RANGE).optional(),
    thresholdPaceSecondsPerKm: range(REFERENCE_THRESHOLD_PACE_RANGE).optional(),
    cssSecondsPer100m: range(REFERENCE_CSS_RANGE).optional(),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.hrMax !== undefined && r.hrThreshold !== undefined && r.hrThreshold > r.hrMax) {
      ctx.addIssue({ code: "custom", path: ["hrThreshold"], message: "La FC de umbral no puede superar la FC máxima" })
    }
  })

export const effectiveFromSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha con formato YYYY-MM-DD")
  .refine((d) => {
    const t = Date.parse(`${d}T00:00:00Z`)
    if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== d) return false
    const year = Number(d.slice(0, 4))
    return year >= EFFECTIVE_FROM_YEAR_RANGE[0] && year <= EFFECTIVE_FROM_YEAR_RANGE[1]
  }, "Fecha inexistente o fuera de 1900–2100")

export const zoneDisciplineSchema = z.enum(ZONE_DISCIPLINES)

/** Zonas de una disciplina: valida además el tope de ritmo según su unidad (s/km o s/100 m). */
export function validateZonesForDiscipline(discipline: ZoneDiscipline, zones: z.infer<typeof athleteZoneListSchema>, ctx: z.RefinementCtx, basePath: (string | number)[] = ["zones"]) {
  const [lo, hi] = discipline === "swim" ? ZONE_PACE_SECONDS_PER_100M_RANGE : ZONE_PACE_SECONDS_PER_KM_RANGE
  zones.forEach((zone, i) => {
    for (const k of ["paceMin", "paceMax"] as const) {
      const v = zone[k]
      if (v !== undefined && (v < lo || v > hi)) {
        ctx.addIssue({ code: "custom", path: [...basePath, i, k], message: `${k} fuera de rango (${lo}–${hi} s ${discipline === "swim" ? "por 100 m" : "por km"})` })
      }
    }
  })
}

/** Entrada de `zones.set` (sin los ids): disciplina, zonas, referencia opcional y vigencia opcional. */
export const athleteZonesBaseSchema = z
  .object({
    discipline: zoneDisciplineSchema,
    zones: athleteZoneListSchema,
    reference: zoneReferenceSchema.optional(),
    effectiveFrom: effectiveFromSchema.optional(),
  })
  .strict()

export const athleteZonesInputSchema = athleteZonesBaseSchema.superRefine((v, ctx) => validateZonesForDiscipline(v.discipline, v.zones, ctx))

export type AthleteZonesInput = z.infer<typeof athleteZonesInputSchema>
