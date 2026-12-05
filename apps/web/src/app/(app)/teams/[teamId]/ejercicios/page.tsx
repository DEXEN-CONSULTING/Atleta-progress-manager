"use client"

import { useBibliotecaRedirect } from "@/lib/use-biblioteca-redirect"
import { useParams } from "next/navigation"
import { EjerciciosView } from "./ejercicios-view"

export default function EjerciciosPage() {
  const { teamId } = useParams<{ teamId: string }>()
  const legacy = useBibliotecaRedirect(teamId, "ejercicios")
  return legacy ? <EjerciciosView teamId={teamId} /> : null
}
