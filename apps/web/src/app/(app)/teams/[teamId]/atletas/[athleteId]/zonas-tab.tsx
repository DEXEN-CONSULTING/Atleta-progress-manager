"use client"

import { formatDayShort } from "@/lib/athlete-week-view"
import { DISCIPLINE_COLORS, disciplineLabel, zoneColor, type EnduranceDiscipline } from "@/lib/endurance-format"
import { trpc } from "@/lib/trpc/client"
import { cn } from "@/lib/utils"
import {
  applyTemplate, draftsToZones, hasErrors, initialZoneCount, isTemplateCount, manualFromSaved, manualKey, parseReference, pruneManual, referenceInputs,
  referenceSummary, referenceToDraft, replacedManualCount, scaleSegments, zoneColumns, zoneCountOptions, zonesToDrafts, type ManualKey, type ReferenceDraft, type ReferenceKey, type ZoneDraft, type ZoneErrors, type ZoneField,
} from "@/lib/zones-table"
import { todayLocal } from "@/lib/week"
import type { AthleteZone, ZoneReference } from "@atleta/endurance"
import { useEffect, useRef, useState } from "react"

const DISCIPLINES: EnduranceDiscipline[] = ["swim", "bike", "run"]

type CurrentZones = { id: string; discipline: EnduranceDiscipline; zones: AthleteZone[]; reference: ZoneReference | null; effectiveFrom: string; createdAt: unknown }
type VersionSummary = { id: string; discipline: EnduranceDiscipline; effectiveFrom: string; zoneCount: number; reference: ZoneReference | null }

export function ZonasTab({ teamId, athleteId }: { teamId: string; athleteId: string }) {
  const { data, isLoading, isError } = trpc.zones.list.useQuery({ teamId, athleteId })
  if (isLoading) return <p className="text-sm text-muted-foreground">Cargando…</p>
  if (isError || !data) return <p className="text-sm text-destructive">No se pudieron cargar las zonas. Intenta de nuevo.</p>
  const current = data.current as CurrentZones[]
  const history = data.history as VersionSummary[]
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Captura la referencia de cada disciplina y las zonas se calculan solas; cada límite se puede ajustar a mano. Cada guardado crea una versión nueva vigente desde la fecha elegida.
      </p>
      {DISCIPLINES.map((d) => {
        const cur = current.find((c) => c.discipline === d) ?? null
        return (
          <DisciplineZones
            key={`${d}:${cur?.id ?? "none"}:${String(cur?.createdAt ?? "")}`}
            teamId={teamId}
            athleteId={athleteId}
            discipline={d}
            current={cur}
            history={history.filter((h) => h.discipline === d)}
          />
        )
      })}
    </div>
  )
}

// ─── Barra a escala (solo lectura) ───────────────────────────────────────────

function ScaleBar({ discipline, zones }: { discipline: EnduranceDiscipline; zones: AthleteZone[] }) {
  const segments = scaleSegments(discipline, zones)
  if (!segments) return null
  return (
    <div
      className="flex h-6 w-full overflow-hidden rounded-md"
      role="img"
      aria-label={`Zonas a escala: ${segments.map((s) => `Z${s.zone} ${Math.round(s.fraction * 100)} %`).join(", ")}`}
    >
      {segments.map((s) => (
        <div
          key={s.zone}
          title={`Z${s.zone}`}
          className="flex items-center justify-center text-[10px] font-semibold text-black/70 border-r border-white/60 last:border-r-0"
          style={{ width: `${s.fraction * 100}%`, backgroundColor: zoneColor(s.zone), color: s.zone >= 6 ? "#fff" : undefined }}
        >
          {s.fraction > 0.05 ? `Z${s.zone}` : ""}
        </div>
      ))}
    </div>
  )
}

// ─── Tabla ───────────────────────────────────────────────────────────────────

function ZoneTable({
  discipline, drafts, errors, manual, readOnly, onChange,
}: {
  discipline: EnduranceDiscipline
  drafts: ZoneDraft[]
  errors?: ZoneErrors[]
  manual?: ReadonlySet<ManualKey>
  readOnly?: boolean
  onChange?: (zone: number, field: ZoneField, value: string) => void
}) {
  const columns = zoneColumns(discipline)
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground border-b border-border">
            <th className="text-left font-medium py-1.5 pr-2 w-24">Zona</th>
            {columns.map((c) => (
              <th key={c.key} className="text-left font-medium py-1.5 px-2">{c.label} <span className="opacity-70">({c.unit})</span></th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {drafts.map((d, i) => (
            <tr key={d.zone}>
              <td className="py-1.5 pr-2 align-top">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: zoneColor(d.zone) }} />
                  Z{d.zone}
                </span>
                {d.keep.label && <span className="block text-[11px] text-muted-foreground">{d.keep.label}</span>}
                {errors?.[i]?.row && <span className="block text-[11px] text-destructive">{errors[i]!.row}</span>}
              </td>
              {columns.map((c) => (
                <td key={c.key} className="py-1.5 px-2 align-top">
                  {readOnly ? (
                    <span className="tabular-nums">
                      {d.fields[c.min] || d.fields[c.max] ? `${d.fields[c.min] || "…"} – ${d.fields[c.max] || "…"}` : "—"}
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {([c.min, c.max] as const).map((f, k) => {
                        const isManual = manual?.has(manualKey(d.zone, f))
                        const err = errors?.[i]?.[f]
                        return (
                          <div key={f} className="flex items-center gap-1.5">
                            {k === 1 && <span className="text-muted-foreground">–</span>}
                            <input
                              value={d.fields[f]}
                              onChange={(e) => onChange?.(d.zone, f, e.target.value)}
                              inputMode={c.kind === "pace" ? "text" : "numeric"}
                              placeholder={c.kind === "pace" ? "m:ss" : ""}
                              aria-label={`Zona ${d.zone}, ${c.label} ${k === 0 ? (c.kind === "pace" ? "rápido" : "mínimo") : (c.kind === "pace" ? "lento" : "máximo")}${isManual ? " (ajustado a mano)" : ""}`}
                              aria-invalid={!!err}
                              title={err ?? (isManual ? "Ajustado a mano" : undefined)}
                              className={cn(
                                "w-16 rounded-md border bg-background px-2 py-1 text-sm tabular-nums",
                                err ? "border-destructive" : isManual ? "border-amber-500 bg-amber-500/10" : "border-border",
                              )}
                            />
                          </div>
                        )
                      })}
                    </div>
                  )}
                  {!readOnly && (errors?.[i]?.[c.min] ?? errors?.[i]?.[c.max]) && (
                    <span className="block text-[11px] text-destructive mt-0.5">{errors?.[i]?.[c.min] ?? errors?.[i]?.[c.max]}</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!readOnly && columns[0]?.kind === "pace" && (
        <p className="mt-1 text-[11px] text-muted-foreground">En ritmo, el primer valor es el más rápido.</p>
      )}
    </div>
  )
}

// ─── Una disciplina ──────────────────────────────────────────────────────────

function DisciplineZones({
  teamId, athleteId, discipline, current, history,
}: {
  teamId: string
  athleteId: string
  discipline: EnduranceDiscipline
  current: CurrentZones | null
  history: VersionSummary[]
}) {
  const utils = trpc.useUtils()
  const color = DISCIPLINE_COLORS[discipline]
  const [refDraft, setRefDraft] = useState<ReferenceDraft>(() => referenceToDraft(discipline, current?.reference))
  // N real de lo guardado (puede ser otro, p. ej. 9: la plantilla solo calcula 5, 7, 8 o 10); solo cambia cuando llega la plantilla
  const [zoneCount, setZoneCount] = useState<number>(() => initialZoneCount(current?.zones))
  const [rows, setRows] = useState<ZoneDraft[]>(() => zonesToDrafts(current?.zones ?? []))
  const [manual, setManual] = useState<Set<ManualKey>>(() => new Set())
  // Hoy en la zona horaria del coach: es el día que ve en su calendario
  const today = todayLocal()
  const [effectiveFrom, setEffectiveFrom] = useState(today)
  const [refErrors, setRefErrors] = useState<Partial<Record<ReferenceKey, string>>>({})
  const [rowErrors, setRowErrors] = useState<ZoneErrors[]>([])
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [viewing, setViewing] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  // Recálculo en curso (deshabilita Guardar) y confirmación antes de pisar ajustes a mano de una versión guardada
  const [calculating, setCalculating] = useState(false)
  const [pendingReplace, setPendingReplace] = useState<{ template: AthleteZone[]; count: number; kept: Set<ManualKey>; replaced: number } | null>(null)
  // El efecto de montaje que calcula manualFromSaved sigue en curso: hasta que termine no se recalcula ni se guarda
  // (un recálculo antes pisaría ajustes a mano que todavía no se marcaron)
  const [loadingManual, setLoadingManual] = useState(() => {
    const ref = current?.reference
    return !!current && !!ref && Object.keys(ref).length > 0 && isTemplateCount(initialZoneCount(current.zones))
  })
  // Contador de petición: una respuesta vieja (otro blur o otro número de zonas llegó después) se descarta
  const requestId = useRef(0)
  // Última referencia + número de zonas con que se calculó/abrió la tabla: un blur sin cambios no recalcula
  const lastCalc = useRef<string>("")

  const save = trpc.zones.set.useMutation({
    onSuccess: async () => {
      setConfirming(false)
      setDirty(false)
      setMessage({ kind: "ok", text: `Zonas guardadas, vigentes desde ${formatDayShort(effectiveFrom)}.` })
      // Las zonas cambian la lectura de sesiones ya hechas: estimaciones, minutos por zona y cumplimiento
      await Promise.all([
        utils.zones.list.invalidate({ teamId, athleteId }),
        utils.insights.athleteWeek.invalidate(),
        utils.insights.teamWeek.invalidate(),
        utils.sessions.list.invalidate(),
        utils.sessions.get.invalidate(),
      ])
    },
    onError: (e) => {
      setConfirming(false)
      setMessage({ kind: "error", text: e.message })
    },
  })

  const calcKey = (reference: unknown, count: number) => JSON.stringify([reference, count])

  // Al abrir una versión guardada con referencia, las celdas que difieren de su plantilla son ajustes a mano: se marcan
  // para que un recálculo posterior no las pise. Si la plantilla no está disponible, no se marca nada.
  useEffect(() => {
    const ref = current?.reference
    const count = initialZoneCount(current?.zones)
    if (!current || !ref || Object.keys(ref).length === 0) return
    lastCalc.current = calcKey(ref, count)
    if (!isTemplateCount(count)) return
    let cancelled = false
    utils.zones.template
      .fetch({ discipline, reference: ref, zoneCount: count })
      .then((template) => {
        if (cancelled) return
        const found = manualFromSaved(zonesToDrafts(current.zones), template as AthleteZone[])
        if (found.size > 0) setManual((prev) => new Set([...prev, ...found]))
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingManual(false) })
    return () => { cancelled = true }
    // Solo al montar: el padre remonta la disciplina al guardar (key con createdAt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * Recalcula con la plantilla. `count` solo se aplica (setZoneCount) cuando llega la plantilla; si la referencia es
   * inválida se avisa y se conserva lo que hay. `force` ignora la comprobación de "sin cambios".
   */
  async function recalc(nextRef: ReferenceDraft, count: number, manualKeys: ReadonlySet<ManualKey>, force = false) {
    if (loadingManual) return
    // Cualquier confirmación pendiente es de un cálculo anterior: ya no vale
    setPendingReplace(null)
    const { reference, errors } = parseReference(discipline, nextRef)
    setRefErrors(errors)
    if (Object.keys(errors).length > 0) {
      setMessage({ kind: "error", text: "Revisa la referencia marcada: se conservan las zonas actuales." })
      return
    }
    if (Object.keys(reference).length === 0) {
      // Sin referencia no hay plantilla; sin zonas en pantalla solo cambia el número elegido
      if (rows.length === 0) setZoneCount(count)
      else if (count !== zoneCount) setMessage({ kind: "error", text: "Escribe la referencia para recalcular con otro número de zonas; se conservan las actuales." })
      return
    }
    const key = calcKey(reference, count)
    if (!force && key === lastCalc.current) return
    if (!isTemplateCount(count)) {
      setMessage({ kind: "error", text: `Esta versión tiene ${count} zonas. Elige 5, 7, 8 o 10 para calcular desde la plantilla; se conservan las actuales.` })
      return
    }
    const id = ++requestId.current
    setCalculating(true)
    try {
      const template = (await utils.zones.template.fetch({ discipline, reference, zoneCount: count })) as AthleteZone[]
      if (id !== requestId.current) return
      const kept = pruneManual(manualKeys, count)
      // Con zonas guardadas, pisar límites ajustados a mano pide confirmación
      const replaced = current ? replacedManualCount(rows, template, manualKeys, kept) : 0
      if (replaced > 0) {
        setPendingReplace({ template, count, kept, replaced })
        return
      }
      applyResult(template, count, kept, key)
    } catch (e) {
      if (id !== requestId.current) return
      setMessage({ kind: "error", text: `${e instanceof Error ? e.message : "No se pudieron calcular las zonas"}. Se conservan las zonas actuales.` })
    } finally {
      if (id === requestId.current) setCalculating(false)
    }
  }

  function applyResult(template: AthleteZone[], count: number, kept: Set<ManualKey>, key: string) {
    lastCalc.current = key
    setZoneCount(count)
    setManual(kept)
    setRows((prev) => applyTemplate(prev, template, kept))
    setRowErrors([])
    setPendingReplace(null)
    setDirty(true)
    setMessage(null)
  }

  function confirmReplace() {
    if (!pendingReplace) return
    const { reference } = parseReference(discipline, refDraft)
    applyResult(pendingReplace.template, pendingReplace.count, pendingReplace.kept, calcKey(reference, pendingReplace.count))
  }

  function onCell(zone: number, field: ZoneField, value: string) {
    setPendingReplace(null)
    setRows((prev) => prev.map((r) => (r.zone === zone ? { ...r, fields: { ...r.fields, [field]: value } } : r)))
    setManual((prev) => new Set(prev).add(manualKey(zone, field)))
    setDirty(true)
    setMessage(null)
  }

  function onSaveClick() {
    const { zones, errors } = draftsToZones(discipline, rows)
    setRowErrors(errors)
    const { errors: refErr } = parseReference(discipline, refDraft)
    setRefErrors(refErr)
    if (!zones || hasErrors(errors) || Object.keys(refErr).length > 0) {
      setMessage({ kind: "error", text: "Revisa los campos marcados antes de guardar." })
      return
    }
    setMessage(null)
    setConfirming(true)
  }

  function confirmSave() {
    const { zones } = draftsToZones(discipline, rows)
    if (!zones) return
    const { reference } = parseReference(discipline, refDraft)
    save.mutate({
      teamId, athleteId, discipline, zones, effectiveFrom,
      reference: Object.keys(reference).length > 0 ? reference : undefined,
    })
  }

  const inputs = referenceInputs(discipline)
  const main = inputs[0]!
  const savedHere = history.some((h) => h.effectiveFrom === effectiveFrom)

  return (
    <section className="rounded-xl border border-border bg-card/60 overflow-hidden" aria-label={`Zonas de ${disciplineLabel(discipline)}`}>
      <div className="h-1" style={{ backgroundColor: color }} />
      <div className="p-4 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-semibold flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
              {disciplineLabel(discipline)}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {current ? `Vigente desde ${formatDayShort(current.effectiveFrom)} · ${current.zones.length} zonas` : "Sin zonas todavía"}
            </p>
          </div>
        </div>

        {/* Referencia grande */}
        <div className="flex flex-wrap gap-3 items-end">
          {inputs.map((inp) => (
            <label key={inp.key} className="block">
              <span className={cn("block text-muted-foreground", inp.main ? "text-xs" : "text-[11px]")}>{inp.label} ({inp.unit})</span>
              <input
                value={refDraft[inp.key] ?? ""}
                onChange={(e) => { setPendingReplace(null); setRefDraft((p) => ({ ...p, [inp.key]: e.target.value })); setDirty(true) }}
                onBlur={() => void recalc(refDraft, zoneCount, manual)}
                onKeyDown={(e) => { if (e.key === "Enter") void recalc(refDraft, zoneCount, manual) }}
                inputMode={inp.kind === "pace" ? "text" : "numeric"}
                placeholder={inp.kind === "pace" ? "m:ss" : ""}
                aria-invalid={!!refErrors[inp.key]}
                className={cn(
                  "mt-0.5 rounded-md border bg-background tabular-nums",
                  inp.main ? "w-28 px-3 py-1.5 text-2xl font-bold" : "w-20 px-2 py-1 text-sm",
                  refErrors[inp.key] ? "border-destructive" : "border-border",
                )}
                style={inp.main ? { fontFamily: "var(--font-barlow-condensed)" } : undefined}
              />
              {refErrors[inp.key] && <span className="block text-[11px] text-destructive">{refErrors[inp.key]}</span>}
            </label>
          ))}
          <label className="block">
            <span className="block text-[11px] text-muted-foreground">Número de zonas</span>
            <select
              value={zoneCount}
              onChange={(e) => void recalc(refDraft, Number(e.target.value), manual)}
              className="mt-0.5 rounded-md border border-border bg-background px-2 py-1 text-sm"
            >
              {zoneCountOptions(zoneCount).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>

        {/* Barra a escala de lo guardado */}
        {current && <ScaleBar discipline={discipline} zones={current.zones} />}

        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Escribe {main.label} (y, si quieres, la FC) para calcular las zonas.</p>
        ) : (
          <>
            <ZoneTable discipline={discipline} drafts={rows} errors={rowErrors} manual={manual} onChange={onCell} />
            {manual.size > 0 && (
              <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                <span className="inline-block h-3 w-3 rounded-sm border border-amber-500 bg-amber-500/10" />
                Ajustado a mano ({manual.size}). Al cambiar la referencia se conserva.
                <button type="button" className="text-primary hover:underline cursor-pointer" onClick={() => { const none = new Set<ManualKey>(); void recalc(refDraft, zoneCount, none, true) }}>
                  Volver a la fórmula
                </button>
              </p>
            )}

            <div className="flex flex-wrap items-end gap-3 pt-1">
              <label className="block">
                <span className="block text-[11px] text-muted-foreground">Vigente desde</span>
                <input
                  type="date"
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="mt-0.5 rounded-md border border-border bg-background px-2 py-1 text-sm"
                />
                <span className="block text-[11px] text-muted-foreground mt-0.5">Vigente desde el día que elijas (tu fecha local)</span>
              </label>
              <button
                type="button"
                onClick={onSaveClick}
                disabled={!dirty || !effectiveFrom || save.isPending || calculating || loadingManual || !!pendingReplace}
                className="rounded-full bg-primary text-primary-foreground px-4 py-1.5 text-sm font-medium disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                Guardar zonas
              </button>
            </div>
            {savedHere && <p className="text-[11px] text-muted-foreground">Ya hay una versión con esa fecha: se reemplaza.</p>}
            {effectiveFrom && effectiveFrom < today && (
              <p className="text-[11px] text-amber-600">Esta fecha es anterior a hoy: cambiará la lectura de las sesiones anteriores (estimaciones y minutos por zona).</p>
            )}
            {calculating && <p className="text-[11px] text-muted-foreground">Calculando zonas…</p>}
          </>
        )}

        {pendingReplace && (
          <div role="alertdialog" aria-label="Confirmar recálculo" className="rounded-lg border border-amber-500 bg-background p-3 space-y-2 text-sm">
            <p>Esto reemplaza {pendingReplace.replaced} {pendingReplace.replaced === 1 ? "límite ajustado" : "límites ajustados"} a mano por los de la plantilla.</p>
            <div className="flex gap-2">
              <button type="button" onClick={confirmReplace} className="rounded-full bg-primary text-primary-foreground px-4 py-1 text-sm font-medium cursor-pointer">Reemplazar</button>
              <button type="button" onClick={() => setPendingReplace(null)} className="rounded-full border border-border px-4 py-1 text-sm cursor-pointer">Cancelar</button>
            </div>
          </div>
        )}

        {confirming && (
          <div role="alertdialog" aria-label="Confirmar guardado" className="rounded-lg border border-border bg-background p-3 space-y-2 text-sm">
            <p>
              Se guardarán las zonas de {disciplineLabel(discipline).toLowerCase()} vigentes desde el {formatDayShort(effectiveFrom)}.
              {savedHere ? " Esa fecha ya tiene una versión y se reemplaza." : " Las versiones anteriores se conservan en el historial."}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={confirmSave} disabled={save.isPending} className="rounded-full bg-primary text-primary-foreground px-4 py-1 text-sm font-medium cursor-pointer disabled:opacity-50">
                {save.isPending ? "Guardando…" : "Confirmar"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="rounded-full border border-border px-4 py-1 text-sm cursor-pointer">Cancelar</button>
            </div>
          </div>
        )}

        {message && <p role="status" className={cn("text-sm", message.kind === "error" ? "text-destructive" : "text-emerald-600")}>{message.text}</p>}

        {/* Historial */}
        {history.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <h3 className="text-xs font-semibold text-muted-foreground">Historial</h3>
            <ul className="space-y-1">
              {history.map((h) => (
                <li key={h.id} className="text-sm">
                  <button
                    type="button"
                    onClick={() => setViewing(viewing === h.effectiveFrom ? null : h.effectiveFrom)}
                    aria-expanded={viewing === h.effectiveFrom}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-muted/50 cursor-pointer text-left"
                  >
                    <span className="min-w-0">
                      <span className="block">Desde {formatDayShort(h.effectiveFrom)} {h.effectiveFrom.slice(0, 4)} · {h.zoneCount} zonas</span>
                      {referenceSummary(discipline, h.reference) && (
                        <span className="block text-xs text-muted-foreground">{referenceSummary(discipline, h.reference)}</span>
                      )}
                    </span>
                    <span className="text-xs text-primary">{viewing === h.effectiveFrom ? "Ocultar" : "Ver"}</span>
                  </button>
                  {viewing === h.effectiveFrom && <PastVersion teamId={teamId} athleteId={athleteId} discipline={discipline} date={h.effectiveFrom} />}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}

function PastVersion({ teamId, athleteId, discipline, date }: { teamId: string; athleteId: string; discipline: EnduranceDiscipline; date: string }) {
  const { data, isLoading } = trpc.zones.get.useQuery({ teamId, athleteId, discipline, date })
  if (isLoading) return <p className="px-2 py-2 text-xs text-muted-foreground">Cargando…</p>
  if (!data) return <p className="px-2 py-2 text-xs text-muted-foreground">No se encontró esa versión.</p>
  const refText = referenceSummary(discipline, data.reference as ZoneReference | null)
  return (
    <div className="mt-1 mb-2 ml-2 rounded-lg border border-border bg-background/60 p-3 space-y-2">
      <p className="text-xs text-muted-foreground">Solo lectura{refText ? ` · ${refText}` : ""}</p>
      <ScaleBar discipline={discipline} zones={data.zones as AthleteZone[]} />
      <ZoneTable discipline={discipline} drafts={zonesToDrafts(data.zones as AthleteZone[])} readOnly />
    </div>
  )
}
