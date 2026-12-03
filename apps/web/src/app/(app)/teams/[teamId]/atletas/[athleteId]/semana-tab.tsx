"use client"

import {
  deltaOf, disciplineRows, formatDayShort, formatDecimal, formatDelta, formatPct, formatWeekRange, groupSessionsByDay, SESSION_STATE_LABELS,
  shiftWeek, weekdayLetter, zoneStack, type SessionState,
} from "@/lib/athlete-week-view"
import { DISCIPLINE_COLORS, disciplineLabel, formatEstimateInline, zoneColor, type Discipline } from "@/lib/endurance-format"
import { trpc } from "@/lib/trpc/client"
import { cn } from "@/lib/utils"
import { todayUtc } from "@/lib/week"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import Link from "next/link"
import { useState } from "react"

/** Estado por forma (no solo color): relleno con ✓ hecho, anillo pendiente, anillo punteado saltado, ✕ no hecho. */
function StateMark({ state, color }: { state: SessionState; color: string }) {
  const label = SESSION_STATE_LABELS[state]
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" role="img" aria-label={label} className="shrink-0">
      <title>{label}</title>
      {state === "done" && (
        <>
          <circle cx="8" cy="8" r="7" fill={color} />
          <path d="M4.8 8.3l2.2 2.2 4.2-4.6" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {state === "pending" && <circle cx="8" cy="8" r="6.2" fill="none" stroke={color} strokeWidth="1.8" />}
      {state === "skipped" && <circle cx="8" cy="8" r="6.2" fill="none" stroke={color} strokeWidth="1.8" strokeDasharray="2.6 2.2" />}
      {(state === "missed" || state === "cancelled") && (
        <>
          <circle cx="8" cy="8" r="6.2" fill="none" stroke={color} strokeWidth="1.8" />
          {state === "missed" ? (
            <path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          ) : (
            <path d="M4.6 8h6.8" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          )}
        </>
      )}
    </svg>
  )
}

function Hero({ label, value, delta, hint }: { label: string; value: string; delta: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card/60 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums leading-none" style={{ fontFamily: "var(--font-barlow-condensed)" }}>{value}</p>
      <p className="mt-2 text-xs text-muted-foreground min-h-4">
        {delta ? <>{delta} <span className="opacity-80">vs. semana anterior</span></> : hint}
      </p>
    </div>
  )
}

export function SemanaTab({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const today = todayUtc()
  const [anchor, setAnchor] = useState(today)
  const week = shiftWeek(anchor, 0)
  const prev = shiftWeek(anchor, -1)

  const current = trpc.insights.athleteWeek.useQuery({ teamId, athleteId, from: week.from, to: week.to })
  const previous = trpc.insights.athleteWeek.useQuery({ teamId, athleteId, from: prev.from, to: prev.to })

  const data = current.data
  const days = data ? groupSessionsByDay(data.sessions, week.from) : null
  const rows = data ? disciplineRows(data.disciplines) : []
  const zoneDisciplines = (data?.disciplines ?? []).filter((d) => d.byZone && d.byZone.length > 0)
  const isCurrentWeek = week.from === shiftWeek(today, 0).from

  const complianceDelta = deltaOf(data?.totals.compliancePct, previous.data?.totals.compliancePct)
  const rpeDelta = deltaOf(data?.totals.rpe.mean, previous.data?.totals.rpe.mean)
  const srpeDelta = deltaOf(data?.totals.srpe.total, previous.data?.totals.srpe.total)

  return (
    <div className="space-y-5">
      {/* Navegación de semana */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setAnchor(prev.from)}
          aria-label="Semana anterior"
          className="rounded-full border border-border p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted/60 cursor-pointer"
        >
          <ChevronLeftIcon className="w-4 h-4" />
        </button>
        <p className="text-sm font-semibold min-w-40 text-center">{formatWeekRange(week.from, week.to)}</p>
        <button
          type="button"
          onClick={() => setAnchor(shiftWeek(anchor, 1).from)}
          aria-label="Semana siguiente"
          className="rounded-full border border-border p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted/60 cursor-pointer"
        >
          <ChevronRightIcon className="w-4 h-4" />
        </button>
        {!isCurrentWeek && (
          <button type="button" onClick={() => setAnchor(today)} className="ml-1 text-xs text-primary hover:underline cursor-pointer">
            Esta semana
          </button>
        )}
      </div>

      {current.isError && (
        <p role="alert" className="text-sm text-destructive">
          No se pudo cargar la semana. <button type="button" onClick={() => void current.refetch()} className="underline cursor-pointer">Reintentar</button>
        </p>
      )}
      {previous.isError && !current.isError && (
        <p role="alert" className="text-sm text-destructive">
          No se pudo cargar la semana anterior: no se muestran las comparaciones.{" "}
          <button type="button" onClick={() => void previous.refetch()} className="underline cursor-pointer">Reintentar</button>
        </p>
      )}

      {/* Números héroe */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Hero
          label="Cumplimiento"
          value={formatPct(data?.totals.compliancePct)}
          delta={formatDelta(complianceDelta, " pp")}
          hint={data ? "Hechas entre las que ya tocaban" : undefined}
        />
        <Hero label="RPE medio" value={formatDecimal(data?.totals.rpe.mean)} delta={formatDelta(rpeDelta)} hint={data ? "De 1 a 10, en las sesiones hechas" : undefined} />
        <Hero
          label="Carga (sRPE)"
          value={data?.totals.srpe.total == null ? "—" : String(data.totals.srpe.total)}
          delta={formatDelta(srpeDelta)}
          hint={data ? "RPE × minutos de las sesiones con RPE" : undefined}
        />
      </div>

      {/* Semana L–D */}
      <section aria-label="Sesiones de la semana" className="space-y-2">
        <h2 className="text-sm font-semibold">Semana</h2>
        {current.isLoading && <p className="text-sm text-muted-foreground">Cargando…</p>}
        {days && (
          <ol className="grid grid-cols-1 md:grid-cols-7 gap-2">
            {days.map((day, i) => (
              <li
                key={day.date}
                className={cn("rounded-xl border bg-card/60 p-2 min-h-24 space-y-1.5", day.date === today ? "border-primary" : "border-border")}
              >
                <p className="text-xs text-muted-foreground flex items-baseline gap-1.5">
                  <span className="font-semibold text-foreground">{weekdayLetter(i)}</span>
                  {formatDayShort(day.date)}
                </p>
                {day.sessions.length === 0 && <p className="text-xs text-muted-foreground/60">—</p>}
                {day.sessions.map((s) => {
                  const color = DISCIPLINE_COLORS[s.discipline]
                  const summary = formatEstimateInline(s.estimate)
                  return (
                    <Link
                      key={s.id}
                      href={`/teams/${teamId}/sesiones/${s.id}`}
                      className="block rounded-lg border border-border/70 bg-background/60 px-2 py-1.5 hover:bg-muted/50 transition-colors"
                      style={{ borderLeftColor: color, borderLeftWidth: 3 }}
                    >
                      <span className="flex items-start gap-1.5">
                        <StateMark state={s.state} color={color} />
                        <span className="min-w-0">
                          <span className="block text-xs font-medium leading-tight break-words">{s.name}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {disciplineLabel(s.discipline)}
                            {summary && ` · ${summary}`}
                            {s.rpe != null && ` · RPE ${s.rpe}`}
                          </span>
                        </span>
                      </span>
                    </Link>
                  )
                })}
              </li>
            ))}
          </ol>
        )}
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground pt-1">
          {(["done", "pending", "skipped", "missed", "cancelled"] as SessionState[]).map((st) => (
            <li key={st} className="flex items-center gap-1.5">
              <StateMark state={st} color="#56564F" /> {SESSION_STATE_LABELS[st]}
            </li>
          ))}
        </ul>
      </section>

      {/* Programado contra terminado */}
      <section aria-label="Programado contra terminado" className="space-y-2">
        <h2 className="text-sm font-semibold">Programado y terminado</h2>
        {data && rows.length === 0 && <p className="text-sm text-muted-foreground">No hay sesiones programadas esta semana.</p>}
        {rows.length > 0 && (
          <div className="rounded-xl border border-border overflow-x-auto bg-card/60">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground border-b border-border">
                  <th className="text-left font-medium px-3 py-2">Disciplina</th>
                  <th className="text-right font-medium px-3 py-2">Sesiones</th>
                  <th className="text-right font-medium px-3 py-2">Minutos</th>
                  <th className="text-right font-medium px-3 py-2">Km</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {rows.map((r) => (
                  <tr key={r.discipline}>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-2">
                        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: DISCIPLINE_COLORS[r.discipline as Discipline] }} />
                        {disciplineLabel(r.discipline)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">{r.sessionsCompleted} / {r.sessionsPlanned}</td>
                    <td className="px-3 py-2 text-right">{r.minutesPlanned == null ? "—" : `${r.minutesCompleted} / ${r.minutesPlanned}`}</td>
                    <td className="px-3 py-2 text-right">{r.kmPlanned == null ? "—" : `${formatDecimal(r.kmCompleted)} / ${formatDecimal(r.kmPlanned)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-3 py-2 text-[11px] text-muted-foreground border-t border-border">Cada celda: terminado / programado.</p>
          </div>
        )}

        {zoneDisciplines.map((d) => {
          const stack = zoneStack(d.byZone!)
          if (!stack) return null
          return (
            <div key={d.discipline} className="rounded-xl border border-border bg-card/60 p-3 space-y-2">
              <p className="text-xs font-medium flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: DISCIPLINE_COLORS[d.discipline as Discipline] }} />
                {disciplineLabel(d.discipline)} por zona
              </p>
              {(["planned", "completed"] as const).map((kind) => (
                <div key={kind} className="flex items-center gap-2">
                  <span className="w-20 shrink-0 text-[11px] text-muted-foreground">{kind === "planned" ? "Programado" : "Terminado"}</span>
                  <div
                    className="flex h-3 flex-1 overflow-hidden rounded-full bg-muted"
                    role="img"
                    aria-label={stack[kind].map((s) => `Z${s.zone} ${Math.round(s.minutes)} min`).join(", ") || "Sin trabajo"}
                  >
                    {stack[kind].map((s) => (
                      <div key={s.zone} title={`Z${s.zone}: ${Math.round(s.minutes)} min`} style={{ width: `${s.fraction * 100}%`, backgroundColor: zoneColor(s.zone) }} />
                    ))}
                  </div>
                  <span className="w-14 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
                    {kind === "planned" ? stack.plannedTotal : stack.completedTotal} min
                  </span>
                </div>
              ))}
              <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                {d.byZone!.map((z) => (
                  <li key={z.zone} className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: zoneColor(z.zone) }} />
                    Z{z.zone}: {Math.round(z.completedMinutes)} / {Math.round(z.plannedMinutes)} min
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </section>

      {/* Voz del atleta */}
      <section aria-label="Comentarios del atleta" className="space-y-2">
        <h2 className="text-sm font-semibold">Comentarios del atleta</h2>
        {data && data.comments.length === 0 && <p className="text-sm text-muted-foreground">Sin comentarios esta semana.</p>}
        <ul className="space-y-2">
          {data?.comments.map((c) => (
            <li key={`${c.sessionId}-${c.date}`} className="rounded-xl border border-border bg-card/60 p-3 text-sm">
              <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2">
                <span>{formatDayShort(c.date)}</span>
                <Link href={`/teams/${teamId}/sesiones/${c.sessionId}`} className="hover:underline text-foreground">
                  {c.name ?? "Entrenamiento"}
                </Link>
                {c.rpe != null && <span>RPE {c.rpe}</span>}
              </p>
              <p className="mt-1 break-words">{c.comment}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
