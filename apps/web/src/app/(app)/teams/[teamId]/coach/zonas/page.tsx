import { redirect } from "next/navigation"

// Las zonas viven en la pestaña "Zonas" del expediente de cada atleta; esta ruta redirige al directorio.
export default async function ZonasPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params
  redirect(`/teams/${teamId}/atletas`)
}
