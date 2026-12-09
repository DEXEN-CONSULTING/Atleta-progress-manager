import { redirect } from "next/navigation"

// La lista de entrenamientos vive en la Biblioteca del coach.
export default async function PlantillasRedirect({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params
  redirect(`/teams/${teamId}/coach/biblioteca?tab=entrenamientos`)
}
