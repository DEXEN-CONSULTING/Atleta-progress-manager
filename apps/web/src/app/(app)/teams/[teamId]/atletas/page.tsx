"use client"

import { formatDecimal, formatPct, shiftWeek } from "@/lib/athlete-week-view"
import { FeatureGate, useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { ChevronRightIcon } from "lucide-react"
import Link from "next/link"
import { use } from "react"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { todayUtc } from "@/lib/week"
import { CoachShell } from "../coach/coach-shell"

export default function AtletasPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  const coachDashboard = useFeature("coach_dashboard")
  const gated = (
    <FeatureGate feature="endurance" teamId={teamId}>
      <AtletasList teamId={teamId} />
    </FeatureGate>
  )
  if (!coachDashboard) return gated
  return (
    <CoachShell teamId={teamId} active="atletas" title="Atletas">
      <div className="cu-legacy">{gated}</div>
    </CoachShell>
  )
}

function AtletasList({ teamId }: { teamId: string }) {
  const isCoach = useCoachGuard(teamId)
  const { data: members, isLoading } = trpc.teams.members.useQuery({ teamId }, { enabled: isCoach })
  const athletes = (members ?? []).filter((m) => m.role === "athlete" || m.selfAthlete)
  // Cumplimiento y RPE de la semana actual de todos, en una sola consulta (D57)
  const week = shiftWeek(todayUtc(), 0)
  const { data: weekly } = trpc.insights.teamWeek.useQuery({ teamId, from: week.from, to: week.to }, { enabled: isCoach })
  const weekOf = new Map((weekly ?? []).map((w) => [w.athleteId, w]))

  if (!isCoach) return null
  return (
    <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Atletas</h1>
        <p className="text-sm text-muted-foreground mt-1">Abre el expediente de un atleta para ver su semana y sus zonas. A la derecha, el cumplimiento y el RPE medio de esta semana.</p>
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
              <span className="flex items-center gap-3 shrink-0">
                {weekly && (
                  <span className="text-right text-xs tabular-nums text-muted-foreground">
                    <span className="block text-sm font-semibold text-foreground">{formatPct(weekOf.get(a.userId)?.compliance)}</span>
                    <span className="block">
                      {weekOf.get(a.userId)?.sessionsCompleted ?? 0}/{weekOf.get(a.userId)?.sessionsPlanned ?? 0} · RPE {formatDecimal(weekOf.get(a.userId)?.rpeAvg)}
                    </span>
                  </span>
                )}
                <ChevronRightIcon className="w-4 h-4 text-muted-foreground shrink-0" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
