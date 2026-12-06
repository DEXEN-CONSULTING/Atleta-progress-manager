"use client"

import { FeatureGate } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { cn } from "@/lib/utils"
import { ChevronDownIcon, ChevronLeftIcon } from "lucide-react"
import Link from "next/link"
import { useCoachPortal } from "@/lib/coach-portal"
import { useRouter } from "next/navigation"
import { use, useEffect, useState } from "react"
import { SemanaTab } from "./semana-tab"
import { ZonasTab } from "./zonas-tab"

// Plan e Historial quedan para la fase 1b (D54): no se muestran pestañas vacías
const TABS = [
  { key: "semana", label: "Semana" },
  { key: "zonas", label: "Zonas" },
] as const
type TabKey = (typeof TABS)[number]["key"]

export default function AtletaExpedientePage({ params }: { params: Promise<{ teamId: string; athleteId: string }> }) {
  const { teamId, athleteId } = use(params)
  return (
    <FeatureGate feature="endurance" teamId={teamId}>
      <Expediente teamId={teamId} athleteId={athleteId} />
    </FeatureGate>
  )
}

function Expediente({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const router = useRouter()
  const portal = useCoachPortal(teamId)
  // Coaches con el portal nuevo: el expediente vive en /coach/atletas/[athleteId]
  useEffect(() => {
    if (portal.active) router.replace(`/teams/${teamId}/coach/atletas/${athleteId}`)
  }, [portal.active, router, teamId, athleteId])
  const [tab, setTab] = useState<TabKey>("semana")
  const [pickerOpen, setPickerOpen] = useState(false)
  const isCoach = useCoachGuard(teamId)
  const { data: members } = trpc.teams.members.useQuery({ teamId }, { enabled: isCoach })
  const athletes = (members ?? []).filter((m) => m.role === "athlete" || m.selfAthlete)
  const current = athletes.find((a) => a.userId === athleteId)

  if (!isCoach || portal.loading || portal.active) return null
  return (
    <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      <div className="space-y-2">
        <Link href={`/teams/${teamId}/atletas`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeftIcon className="w-4 h-4" /> Atletas
        </Link>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h1 className="text-xl font-semibold break-words min-w-0">{current?.userName ?? current?.userEmail ?? "Atleta"}</h1>
          {athletes.length > 1 && (
            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              aria-expanded={pickerOpen}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
            >
              Cambiar de atleta
              <ChevronDownIcon className={cn("w-3.5 h-3.5 transition-transform", pickerOpen && "rotate-180")} />
            </button>
          )}
        </div>
        {pickerOpen && (
          <ul className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card/60 p-2">
            {athletes.map((a) => (
              <li key={a.userId}>
                <Link
                  href={`/teams/${teamId}/atletas/${a.userId}`}
                  onClick={() => setPickerOpen(false)}
                  className={cn(
                    "block rounded-full px-3 py-1 text-xs transition-colors",
                    a.userId === athleteId ? "bg-primary/10 text-primary font-semibold" : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                  )}
                >
                  {a.userName ?? a.userEmail}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div role="tablist" className="flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "px-4 py-2 text-sm -mb-px border-b-2 transition-colors cursor-pointer",
              tab === t.key ? "border-primary text-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "semana" ? <SemanaTab teamId={teamId} athleteId={athleteId} /> : <ZonasTab teamId={teamId} athleteId={athleteId} />}
    </div>
  )
}
