import { redirect } from "next/navigation"

// Ruta legacy (ya nadie la enlaza): la asignación vive en /teams/[teamId]/sesiones/new.
export default async function NewSessionPage({ searchParams }: { searchParams: Promise<{ teamId?: string }> }) {
  const { teamId } = await searchParams
  redirect(teamId ? `/teams/${encodeURIComponent(teamId)}/sesiones/new` : "/dashboard")
}
