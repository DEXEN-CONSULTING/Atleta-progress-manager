"use client"

import { useOnboardingHint } from "@/components/onboarding"
import { ZoneBar, ZoneLegend } from "@/components/zone-profile"
import type { ZoneProfile } from "@/lib/body-zones"
import { ConfirmDialog } from "@/components/routine-row-actions"
import { isEndurance } from "@/lib/discipline"
import { disciplineLabel, formatEstimateInline } from "@/lib/endurance-format"
import { compareByPosition, KindBadge } from "@/lib/routine-kinds"
import { localDateStr, lockMessage } from "@/lib/session-lock"
import { trpc } from "@/lib/trpc/client"
import { cn } from "@/lib/utils"
import { CalendarIcon, CheckCircleIcon, ChevronRightIcon, CompassIcon, DumbbellIcon, PlayIcon, XIcon } from "lucide-react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useState } from "react"

type Session = {
  id: string
  routineName: string | null
  startedAt: string
  scheduledDate: string | null
  status: string
  routineCategory: string | null
  zoneProfile?: ZoneProfile
  kind?: string | null
  discipline?: string | null
  estimate?: { durationSeconds?: number | null; distanceMeters?: number | null; estimated?: boolean | null } | null
  position?: number | null
  scheduledTime?: string | null
  locked?: boolean
  lockReason?: string | null
}

const sc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function dateLabel(session: Session) {
  if (session.scheduledDate) {
    const d = new Date(session.scheduledDate + "T12:00:00")
    const today = new Date()
    const tomorrow = new Date(Date.now() + 86400000)
    if (d.toDateString() === today.toDateString()) return "Hoy"
    if (d.toDateString() === tomorrow.toDateString()) return "Mañana"
    return sc(d.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" }))
  }
  return sc(new Date(session.startedAt).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" }))
}

function SessionCard({ teamId, session, tourTarget, onSkip }: { teamId: string; session: Session; tourTarget?: boolean; onSkip?: (s: Session) => void }) {
  const isCancelled = session.status === "cancelled"
  const action =
    session.status === "active"    ? { label: "Continuar",  icon: PlayIcon,        tone: "bg-primary text-primary-foreground" } :
    session.status === "scheduled" ? { label: "Empezar",    icon: PlayIcon,        tone: "bg-primary text-primary-foreground" } :
    session.status === "completed" ? { label: "Ver resumen", icon: CheckCircleIcon, tone: "bg-muted text-foreground" } :
                                     { label: "Cancelada",  icon: XIcon,           tone: "" }
  const Icon = action.icon
  // Resistencia: solo lectura en la web, así que no se ofrece "Empezar"/"Continuar"
  const endurance = isEndurance(session)
  if (endurance && (session.status === "scheduled" || session.status === "active")) action.label = "Ver"
  // Futura o bloqueada: no se ofrece "Empezar", se explica por qué
  const lockText = session.status === "scheduled" ? lockMessage(session.lockReason, session.scheduledDate) : null
  const canSkip = !!onSkip && (session.status === "scheduled" || session.status === "active") &&
    session.routineCategory === "training" && session.lockReason !== "FUTURE"

  const content = (
    <>
      <ZoneBar profile={session.zoneProfile} className="h-1 rounded-none" />
      <div className="p-4 sm:p-5">
        <div className="space-y-1">
          <div className="flex items-start gap-2">
            <p className="text-lg font-semibold leading-snug flex-1 min-w-0">{sc(session.routineName ?? "Entrenamiento")}</p>
            <KindBadge kind={session.kind} category={session.routineCategory} className="mt-1.5 text-xs" />
          </div>
          <p className="text-base text-muted-foreground flex items-center gap-1.5">
            <CalendarIcon className="w-4 h-4 shrink-0" />
            {dateLabel(session)}{session.scheduledTime ? ` · ${session.scheduledTime} h` : ""}
          </p>
          <ZoneLegend profile={session.zoneProfile} className="text-xs pt-1" />
          {endurance && (
            <p className="text-sm text-muted-foreground">
              {disciplineLabel(session.discipline)}{formatEstimateInline(session.estimate) ? ` · ${formatEstimateInline(session.estimate)}` : ""}
            </p>
          )}
        </div>
        <div className="flex justify-end mt-3 pt-3 border-t border-border">
          {lockText ? (
            <span className="inline-flex items-center gap-2 text-base text-muted-foreground text-right">
              {lockText}
              <ChevronRightIcon className="w-4 h-4 shrink-0 opacity-70" />
            </span>
          ) : isCancelled ? (
            <span className="inline-flex items-center gap-2 text-base text-muted-foreground">
              <Icon className="w-4 h-4" />
              {action.label}
            </span>
          ) : (
            <span className={cn("inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-base font-semibold", action.tone)}>
              <Icon className="w-5 h-5" />
              {action.label}
              <ChevronRightIcon className="w-4 h-4 -mr-1 opacity-70" />
            </span>
          )}
        </div>
      </div>
    </>
  )

  const cardClass = "border border-border rounded-2xl bg-card overflow-hidden"

  if (isCancelled) return <div className={cn(cardClass, "opacity-60")}>{content}</div>

  return (
    <div className={cn(cardClass, "hover:border-primary/50 transition-colors", lockText && "opacity-90")}>
      <Link href={`/teams/${teamId}/mis-rutinas/${session.id}`} data-tour={tourTarget ? "run-card" : undefined} className="block active:scale-[0.99] transition-transform">
        {content}
      </Link>
      {canSkip && (
        <div className="px-4 sm:px-5 pb-3 -mt-1 flex justify-end">
          <button
            type="button"
            onClick={() => onSkip!(session)}
            className="text-sm text-muted-foreground hover:text-foreground underline underline-offset-4 cursor-pointer min-h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
          >
            Saltar bloque
          </button>
        </div>
      )}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3" data-stagger>
      <h2 className="text-base font-semibold text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}

export default function MisRutinasPage() {
  const { teamId } = useParams<{ teamId: string }>()
  // Fecha local del navegador: el servidor la usa para decidir qué es "hoy"
  const [localDate] = useState(() => localDateStr())
  const utils = trpc.useUtils()
  const { data: sessions, isLoading } = trpc.sessions.myList.useQuery({ teamId, localDate })
  const [skipping, setSkipping] = useState<Session | null>(null)
  const skip = trpc.sessions.skipMyStep.useMutation({
    onSuccess: () => {
      setSkipping(null)
      utils.sessions.myList.invalidate()
      utils.sessions.myPending.invalidate()
    },
  })
  const { pendingSessionId } = useOnboardingHint(teamId)

  const active    = sessions?.filter((s) => s.status === "active") ?? []
  const scheduled = (sessions?.filter((s) => s.status === "scheduled" && s.routineCategory === "training") ?? [])
    .sort((a, b) => (a.scheduledDate ?? "").localeCompare(b.scheduledDate ?? "") || compareByPosition(a, b))
  const todayStr = localDate
  const forToday = scheduled.filter((s) => (s.scheduledDate ?? todayStr) <= todayStr)
  const upcoming = scheduled.filter((s) => (s.scheduledDate ?? todayStr) > todayStr)
  const past      = sessions?.filter((s) => s.status === "completed" || s.status === "cancelled") ?? []

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-4">
        <div className="h-9 w-48 bg-muted/40 rounded animate-pulse" />
        {[1, 2, 3].map((i) => <div key={i} className="h-24 bg-muted/40 rounded-2xl animate-pulse" />)}
      </div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold">Hoy</h1>
        <p className="text-base text-muted-foreground">Toca un entrenamiento para ver los ejercicios y sus videos.</p>
      </div>

      {active.length > 0 && (
        <Section title="En curso">
          {active.map((s) => <SessionCard key={s.id} teamId={teamId} session={s} tourTarget={s.id === pendingSessionId} onSkip={setSkipping} />)}
        </Section>
      )}

      {forToday.length > 0 && (
        <Section title="Para hoy">
          {forToday.map((s) => <SessionCard key={s.id} teamId={teamId} session={s} tourTarget={s.id === pendingSessionId} onSkip={setSkipping} />)}
        </Section>
      )}

      {upcoming.length > 0 && (
        <Section title="Próximos">
          {upcoming.map((s) => <SessionCard key={s.id} teamId={teamId} session={s} tourTarget={s.id === pendingSessionId} onSkip={setSkipping} />)}
        </Section>
      )}

      {scheduled.length === 0 && active.length === 0 && (
        <Section title="Para hoy">
          <div className="flex flex-col items-center justify-center py-16 gap-4 text-center border border-dashed border-border rounded-2xl px-6">
            <DumbbellIcon className="w-12 h-12 text-muted-foreground/50" />
            <p className="text-lg">No tienes entrenamientos pendientes.</p>
            <Link
              href={`/teams/${teamId}/explorar`}
              className="inline-flex items-center gap-2 mt-1 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-base font-semibold hover:bg-primary/90 transition-colors"
            >
              <CompassIcon className="w-5 h-5" /> Puedes explorar ejercicios
            </Link>
          </div>
        </Section>
      )}

      {skipping && (
        <ConfirmDialog
          title="¿Saltar este bloque?"
          description={<><span className="font-medium text-foreground">{sc(skipping.routineName ?? "Entrenamiento")}</span> no se registrará y podrás pasar al siguiente.</>}
          confirmLabel="Saltar bloque"
          pendingLabel="Saltando…"
          pending={skip.isPending}
          error={skip.isError ? skip.error.message : undefined}
          onCancel={() => { skip.reset(); setSkipping(null) }}
          onConfirm={() => skip.mutate({ sessionId: skipping.id, localDate })}
        />
      )}

      {past.length > 0 && (
        <Section title="Terminadas">
          {past.map((s) => <SessionCard key={s.id} teamId={teamId} session={s} tourTarget={s.id === pendingSessionId} onSkip={setSkipping} />)}
        </Section>
      )}
    </div>
  )
}
