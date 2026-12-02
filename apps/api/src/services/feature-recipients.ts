import { db } from "@atleta/db/client"
import { user } from "@atleta/db/schema"
import { inArray } from "drizzle-orm"
import { hasFeature, type FeatureKey } from "../lib/features"

/** Ids (de los dados) de usuarios que NO tienen el flag. Una sola consulta (el flag depende del id o del correo). */
export async function userIdsWithoutFeature(ids: readonly string[], key: FeatureKey): Promise<string[]> {
  if (ids.length === 0) return []
  const rows = await db.select({ id: user.id, email: user.email }).from(user).where(inArray(user.id, [...new Set(ids)]))
  return rows.filter((u) => !hasFeature(u, key)).map((u) => u.id)
}
