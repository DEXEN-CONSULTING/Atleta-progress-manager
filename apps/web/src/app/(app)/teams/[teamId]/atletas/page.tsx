"use client"

import { FeatureGate } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { ChevronRightIcon } from "lucide-react"
import Link from "next/link"
import { use } from "react"

export default function AtletasPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
    <FeatureGate feature="endurance" teamId={teamId}>
      <AtletasList teamId={teamId} />
    </FeatureGate>
  )
}

function AtletasList({ teamId }: { teamId: string }) {
  const { data: members, isLoading } = trpc.teams.members.useQuery({ teamId })
  const athletes = (members ?? []).filter((m) => m.role === "athlete" || m.selfAthlete)

  return (
    <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Atletas</h1>
        <p className="text-sm text-muted-foreground mt-1">Abre el expediente de un atleta para ver su semana y sus zonas.</p>
      </div>
      {isLoading && <p className="text-sm text-muted-foreground">Cargando…</p>}
      {!isLoading && athletes.length === 0 && (
        <p className="text-sm text-muted-foreground">Aún no hay atletas en el equipo. Invítalos desde Equipo.</p>
      )}
      <ul className="rounded-xl border border-border divide-y divide-border bg-card/60 overflow-hidden">
        {athletes.map((a) => (
          <li key={a.userId}>
            <Link
              href={`/teams/${teamId}/atletas/${a.userId}`}
              className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-muted/50 transition-colors"
            >
              <span className="min-w-0">
                <span className="block font-medium truncate">{a.userName ?? a.userEmail}</span>
                {a.userName && <span className="block text-xs text-muted-foreground truncate">{a.userEmail}</span>}
              </span>
              <ChevronRightIcon className="w-4 h-4 text-muted-foreground shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
