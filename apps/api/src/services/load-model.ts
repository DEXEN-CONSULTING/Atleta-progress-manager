// Acceso a team_load_model. Append-only: cada cambio es una versión con su `effective_from`; guardar otra vez el
// mismo día reemplaza esa versión (misma regla que las zonas).
import { db } from "@atleta/db/client"
import { athleteZoneSet, teamLoadModel, teamMember, user, type TeamLoadModel } from "@atleta/db/schema"
import { pickLoadModel } from "@atleta/endurance"
import { and, desc, eq, inArray, lte, or } from "drizzle-orm"
import type { LoadModelInput } from "./load-model-schema"

/** Tope del historial que devuelve `listLoadModelVersions`. */
export const MAX_LOAD_MODEL_HISTORY = 100

export async function getEffectiveLoadModel(teamId: string, date: string): Promise<TeamLoadModel | null> {
  const [row] = await db
    .select()
    .from(teamLoadModel)
    .where(and(eq(teamLoadModel.teamId, teamId), lte(teamLoadModel.effectiveFrom, date)))
    .orderBy(desc(teamLoadModel.effectiveFrom))
    .limit(1)
  return row ?? null
}

export async function listLoadModelVersions(teamId: string): Promise<TeamLoadModel[]> {
  return db
    .select()
    .from(teamLoadModel)
    .where(eq(teamLoadModel.teamId, teamId))
    .orderBy(desc(teamLoadModel.effectiveFrom))
    .limit(MAX_LOAD_MODEL_HISTORY)
}

export async function saveLoadModel(input: Omit<LoadModelInput, "effectiveFrom"> & { teamId: string; effectiveFrom: string; createdBy: string }): Promise<TeamLoadModel> {
  const values = {
    method: input.method,
    zoneCount: input.zoneCount,
    zoneScores: input.zoneScores,
    disciplineFactors: input.disciplineFactors,
  }
  const [row] = await db
    .insert(teamLoadModel)
    .values({ teamId: input.teamId, effectiveFrom: input.effectiveFrom, createdBy: input.createdBy, ...values })
    .onConflictDoUpdate({
      target: [teamLoadModel.teamId, teamLoadModel.effectiveFrom],
      set: { ...values, createdBy: input.createdBy, createdAt: new Date() },
    })
    .returning()
  return row!
}

export type ZoneChangeImpactVersion = { discipline: "swim" | "bike" | "run"; effectiveFrom: string; zoneCount: number }
export type ZoneChangeImpactAthlete = { athleteId: string; name: string; versions: ZoneChangeImpactVersion[] }

/**
 * Atletas del equipo cuyas zonas vigentes en `date` tienen un nº de zonas distinto de `newCount`, con las
 * versiones afectadas. Solo lectura. Atletas sin zonas no cuentan (no hay nada que actualizar).
 */
export async function zoneChangeImpact(teamId: string, newCount: number, date: string): Promise<ZoneChangeImpactAthlete[]> {
  const members = await db
    .select({ id: teamMember.userId, name: user.name })
    .from(teamMember)
    .innerJoin(user, eq(user.id, teamMember.userId))
    .where(and(eq(teamMember.teamId, teamId), or(eq(teamMember.role, "athlete"), eq(teamMember.selfAthlete, true))))
  if (members.length === 0) return []
  const rows = await db
    .select()
    .from(athleteZoneSet)
    .where(
      and(
        eq(athleteZoneSet.teamId, teamId),
        inArray(athleteZoneSet.athleteId, members.map((m) => m.id)),
        lte(athleteZoneSet.effectiveFrom, date),
      ),
    )
  // Vigente por (atleta, disciplina)
  const groups = new Map<string, (typeof rows)[number][]>()
  for (const r of rows) {
    const k = `${r.athleteId}|${r.discipline}`
    const g = groups.get(k)
    if (g) g.push(r)
    else groups.set(k, [r])
  }
  const best = [...groups.values()].map((g) => pickLoadModel(g, date)!)
  const out: ZoneChangeImpactAthlete[] = []
  for (const m of members) {
    const versions: ZoneChangeImpactVersion[] = []
    for (const r of best) {
      if (r.athleteId === m.id && r.zones.length !== newCount) {
        versions.push({ discipline: r.discipline as ZoneChangeImpactVersion["discipline"], effectiveFrom: r.effectiveFrom, zoneCount: r.zones.length })
      }
    }
    if (versions.length > 0) out.push({ athleteId: m.id, name: m.name, versions })
  }
  return out
}
