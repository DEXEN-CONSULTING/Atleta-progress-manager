import { TRPCError } from "@trpc/server"
import { assertMember } from "./teams"

export async function isCoachOf(userId: string, teamId: string): Promise<boolean> {
  return (await assertMember(userId, teamId)).role === "coach"
}

/** Lectura de datos de un atleta: coach del equipo o el propio atleta (miembro). FORBIDDEN en otro caso. */
export async function assertCoachOrSelf(userId: string, teamId: string, athleteId: string) {
  const coach = await isCoachOf(userId, teamId)
  if (!coach && userId !== athleteId) throw new TRPCError({ code: "FORBIDDEN" })
}
