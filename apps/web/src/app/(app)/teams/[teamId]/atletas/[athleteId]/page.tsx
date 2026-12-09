import { redirect } from "next/navigation"

// El expediente del atleta vive en el portal del coach.
export default async function AtletaRedirect({ params }: { params: Promise<{ teamId: string; athleteId: string }> }) {
  const { teamId, athleteId } = await params
  redirect(`/teams/${teamId}/coach/atletas/${athleteId}`)
}
