"use client"

import { useBibliotecaRedirect } from "@/lib/use-biblioteca-redirect"
import { useParams } from "next/navigation"
import { ExplorarView } from "./explorar-view"

export default function ExplorarPage() {
  const { teamId } = useParams<{ teamId: string }>()
  const legacy = useBibliotecaRedirect(teamId, "explorar")
  return legacy ? <ExplorarView /> : null
}
