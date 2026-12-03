// Acceso a las zonas por atleta (athlete_zone_set). Append-only (D22d): cada cambio es una versión nueva con
// su `effective_from`; guardar otra vez el mismo día reemplaza esa versión (única sobrescritura permitida).
import { db } from "@atleta/db/client"
import { athleteZoneSet, type AthleteZoneReference } from "@atleta/db/schema"
import type { AthleteZones } from "@atleta/endurance"
import { and, desc, eq, inArray, lte } from "drizzle-orm"
import type { ZoneDiscipline } from "./athlete-zones-schema"

export type EffectiveZones = {
  id: string
  discipline: ZoneDiscipline
  /** En el formato del paquete: se pasa tal cual a `estimate(content, zones)` y `render(content, zones)`. */
  zones: AthleteZones
  reference: AthleteZoneReference | null
  effectiveFrom: string
  createdAt: Date
}

export type ZoneVersionSummary = {
  id: string
  discipline: ZoneDiscipline
  effectiveFrom: string
  zoneCount: number
  /** Referencia de la versión (FTP, ritmo umbral, CSS, FC); null si no se guardó (D57). */
  reference: AthleteZoneReference | null
  createdBy: string
  createdAt: Date
}

/** Tope del historial que devuelve `listZoneVersions`. */
export const MAX_ZONE_HISTORY = 100

const toEffective = (r: typeof athleteZoneSet.$inferSelect): EffectiveZones => ({
  id: r.id,
  discipline: r.discipline as ZoneDiscipline,
  zones: r.zones,
  reference: r.reference,
  effectiveFrom: r.effectiveFrom,
  createdAt: r.createdAt,
})

/** Zonas vigentes en `date` (YYYY-MM-DD): la versión más reciente con `effective_from <= date`, o null. */
export async function getEffectiveZones(athleteId: string, teamId: string, discipline: ZoneDiscipline, date: string): Promise<EffectiveZones | null> {
  const [row] = await db
    .select()
    .from(athleteZoneSet)
    .where(
      and(
        eq(athleteZoneSet.teamId, teamId),
        eq(athleteZoneSet.athleteId, athleteId),
        eq(athleteZoneSet.discipline, discipline),
        lte(athleteZoneSet.effectiveFrom, date),
      ),
    )
    .orderBy(desc(athleteZoneSet.effectiveFrom))
    .limit(1)
  return row ? toEffective(row) : null
}

type ZoneRow = typeof athleteZoneSet.$inferSelect

/**
 * Regla única de "zona vigente" (la misma de `getEffectiveZones`): de las versiones de UNA disciplina, la de
 * `effectiveFrom` más reciente que no supera `date`. Pura, sin importar el orden de entrada.
 */
export function pickEffectiveZoneRow<T extends { effectiveFrom: string }>(versions: T[], date: string): T | null {
  let best: T | null = null
  for (const v of versions) {
    if (v.effectiveFrom <= date && (best === null || v.effectiveFrom > best.effectiveFrom)) best = v
  }
  return best
}

/** Resuelve las zonas vigentes de un (atleta, equipo) por disciplina y fecha, sin consultar la base. */
export type ZonesResolver = (discipline: ZoneDiscipline, date: string) => EffectiveZones | null

/**
 * Zonas vigentes del atleta para varias disciplinas y fechas con UNA consulta (sin N+1): lee las versiones
 * relevantes (disciplinas pedidas, `effective_from` no posterior a la fecha más tardía) y resuelve en memoria
 * con la misma regla que `getEffectiveZones`.
 */
export async function getZonesForDates(athleteId: string, teamId: string, disciplines: ZoneDiscipline[], dates: string[]): Promise<ZonesResolver> {
  const resolvers = await getZonesForAthletes([{ athleteId, teamId }], disciplines, dates)
  return (discipline, date) => resolvers(athleteId, teamId, discipline, date)
}

/**
 * Igual que `getZonesForDates` para varios pares (atleta, equipo) a la vez, también con una sola consulta
 * (calendario del atleta en varios equipos; listas del coach con varios atletas).
 */
export async function getZonesForAthletes(
  pairs: { athleteId: string; teamId: string }[],
  disciplines: ZoneDiscipline[],
  dates: string[],
): Promise<(athleteId: string, teamId: string, discipline: ZoneDiscipline, date: string) => EffectiveZones | null> {
  const byKey = new Map<string, ZoneRow[]>()
  const key = (a: string, t: string, d: string) => `${a}|${t}|${d}`
  if (pairs.length > 0 && disciplines.length > 0 && dates.length > 0) {
    const maxDate = dates.reduce((a, b) => (a > b ? a : b))
    const rows = await db
      .select()
      .from(athleteZoneSet)
      .where(
        and(
          inArray(athleteZoneSet.athleteId, [...new Set(pairs.map((p) => p.athleteId))]),
          inArray(athleteZoneSet.teamId, [...new Set(pairs.map((p) => p.teamId))]),
          inArray(athleteZoneSet.discipline, disciplines),
          lte(athleteZoneSet.effectiveFrom, maxDate),
        ),
      )
    for (const r of rows) {
      const k = key(r.athleteId, r.teamId, r.discipline)
      byKey.set(k, [...(byKey.get(k) ?? []), r])
    }
  }
  return (athleteId, teamId, discipline, date) => {
    const row = pickEffectiveZoneRow(byKey.get(key(athleteId, teamId, discipline)) ?? [], date)
    return row ? toEffective(row) : null
  }
}

type ZoneDb = Pick<typeof db, "insert">

/** `client` permite guardar dentro de una transacción (por defecto, la conexión global). */
export async function saveZoneSet(input: {
  teamId: string
  athleteId: string
  discipline: ZoneDiscipline
  zones: AthleteZones
  reference?: AthleteZoneReference | null
  effectiveFrom: string
  createdBy: string
}, client: ZoneDb = db): Promise<EffectiveZones> {
  const [row] = await client
    .insert(athleteZoneSet)
    .values({
      teamId: input.teamId,
      athleteId: input.athleteId,
      discipline: input.discipline,
      zones: input.zones,
      reference: input.reference ?? null,
      effectiveFrom: input.effectiveFrom,
      createdBy: input.createdBy,
    })
    .onConflictDoUpdate({
      target: [athleteZoneSet.teamId, athleteZoneSet.athleteId, athleteZoneSet.discipline, athleteZoneSet.effectiveFrom],
      set: { zones: input.zones, reference: input.reference ?? null, createdBy: input.createdBy, createdAt: new Date() },
    })
    .returning()
  return toEffective(row!)
}

/** Historial resumido del atleta en el equipo (todas las disciplinas), de la más reciente a la más antigua. */
export async function listZoneVersions(athleteId: string, teamId: string): Promise<ZoneVersionSummary[]> {
  const rows = await db
    .select()
    .from(athleteZoneSet)
    .where(and(eq(athleteZoneSet.teamId, teamId), eq(athleteZoneSet.athleteId, athleteId)))
    .orderBy(desc(athleteZoneSet.effectiveFrom), desc(athleteZoneSet.createdAt))
    .limit(MAX_ZONE_HISTORY)
  return rows.map((r) => ({
    id: r.id,
    discipline: r.discipline as ZoneDiscipline,
    effectiveFrom: r.effectiveFrom,
    zoneCount: r.zones.length,
    reference: r.reference,
    createdBy: r.createdBy,
    createdAt: r.createdAt,
  }))
}
