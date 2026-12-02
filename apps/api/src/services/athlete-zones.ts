// Acceso a las zonas por atleta (athlete_zone_set). Append-only (D22d): cada cambio es una versión nueva con
// su `effective_from`; guardar otra vez el mismo día reemplaza esa versión (única sobrescritura permitida).
import { db } from "@atleta/db/client"
import { athleteZoneSet, type AthleteZoneReference } from "@atleta/db/schema"
import type { AthleteZones } from "@atleta/endurance"
import { and, desc, eq, lte } from "drizzle-orm"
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

export async function saveZoneSet(input: {
  teamId: string
  athleteId: string
  discipline: ZoneDiscipline
  zones: AthleteZones
  reference?: AthleteZoneReference | null
  effectiveFrom: string
  createdBy: string
}): Promise<EffectiveZones> {
  const [row] = await db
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
    createdBy: r.createdBy,
    createdAt: r.createdAt,
  }))
}
