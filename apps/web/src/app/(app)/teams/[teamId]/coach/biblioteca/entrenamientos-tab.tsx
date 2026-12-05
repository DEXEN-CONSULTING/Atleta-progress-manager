"use client"

// Pestaña "Entrenamientos" de la Biblioteca: sesiones/rutinas como tarjetas (o lista) con acciones de fila.

import { Button, Reveal, Skeleton } from "@/components/coach-ui"
import { ConfirmDialog } from "@/components/routine-row-actions"
import { ZoneBar } from "@/components/zone-profile"
import { DISCIPLINE_LABELS, formatEstimateInline } from "@/lib/endurance-format"
import { kindLabel } from "@/lib/routine-kinds"
import { trpc } from "@/lib/trpc/client"
import { MoreHorizontalIcon } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import { muscleSummary } from "./catalogo-logic"
import { coverGradient, type Discipline, type Kind, type Scope } from "./logic"

export type SessionFilters = { query: string; scope: Scope; disciplines: Discipline[]; kinds: Kind[] }
export type SessionView = "grid" | "list"

const sc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()

function DisciplineIcon({ d }: { d: string }) {
  // Iconos simples en SVG (sin dependencias): nadar, bici, correr, pesa
  const p = { width: 28, height: 28, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const
  if (d === "swim") return <svg {...p}><path d="M2 17c2 0 2-1.5 5-1.5s3 1.5 5 1.5 3-1.5 5-1.5 2 1.5 5 1.5" /><path d="M2 21c2 0 2-1.5 5-1.5s3 1.5 5 1.5 3-1.5 5-1.5 2 1.5 5 1.5" /><circle cx="16" cy="6" r="2" /><path d="M7 13l4-4 3 2 2-1" /></svg>
  if (d === "bike") return <svg {...p}><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="M6 16l4-7h5l3 7M10 9l3 7M9 6h3" /></svg>
  if (d === "run") return <svg {...p}><circle cx="14" cy="5" r="2" /><path d="M10 21l2-5-3-3 2-4 4 2 3 1M9 9l-3 3" /></svg>
  return <svg {...p}><path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12" /></svg>
}

export function EntrenamientosTab({ teamId, filters, view, onCreate }: { teamId: string; filters: SessionFilters; view: SessionView; onCreate: () => void }) {
  const router = useRouter()
  const utils = trpc.useUtils()
  // Paginado en servidor (50 por página); búsqueda, ámbito, disciplina y tipo también se resuelven allí
  const [debouncedQuery, setDebouncedQuery] = useState(filters.query.trim())
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(filters.query.trim()), 250)
    return () => clearTimeout(t)
  }, [filters.query])
  const q = trpc.routines.page.useInfiniteQuery(
    {
      teamId,
      category: "training",
      limit: 50,
      query: debouncedQuery || undefined,
      published: filters.scope === "team" ? true : filters.scope === "mine" ? false : undefined,
      disciplines: filters.disciplines.length ? filters.disciplines : undefined,
      kinds: filters.kinds.length ? filters.kinds : undefined,
    },
    { getNextPageParam: (last) => last.nextCursor ?? undefined, placeholderData: (prev) => prev },
  )
  const refresh = () => { void utils.routines.page.invalidate({ teamId }) }
  const duplicate = trpc.routines.duplicate.useMutation({ onSuccess: refresh })
  const archive = trpc.routines.archive.useMutation({ onSuccess: () => { refresh(); setArchiving(null) } })
  const [archiving, setArchiving] = useState<{ id: string; name: string } | null>(null)

  const filtered = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data])
  const hasFilters = !!(debouncedQuery || filters.scope !== "all" || filters.disciplines.length || filters.kinds.length)

  if (q.isLoading) {
    return (
      <div className="bib-cards" aria-busy="true" aria-label="Cargando entrenamientos">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="bib-card"><Skeleton width="100%" height={96} radius={0} /><div className="bib-card-body"><Skeleton width="70%" height={16} /><Skeleton width="45%" height={12} /></div></div>
        ))}
      </div>
    )
  }
  if (q.isError) {
    return (
      <div className="bib-state" role="alert">
        No se pudieron cargar los entrenamientos. <Button variant="secondary" onClick={() => { void q.refetch() }}>Reintentar</Button>
      </div>
    )
  }
  if (filtered.length === 0) {
    const none = !hasFilters
    return (
      <div className="bib-empty-card">
        <h2 className="bib-h">{none ? "Aún no tienes entrenamientos" : "Sin resultados"}</h2>
        <p className="bib-p">{none ? "Un entrenamiento es una sesión que guardas para asignarla a tus atletas. Crea el primero." : "Ningún entrenamiento cumple los filtros. Prueba quitar alguno."}</p>
        {none && <Button onClick={onCreate}>Crear entrenamiento</Button>}
      </div>
    )
  }

  const actions = (r: { id: string; name: string }) => ({
    edit: () => router.push(`/teams/${teamId}/plantillas/${r.id}`),
    duplicate: () => duplicate.mutate({ id: r.id }),
    assign: () => router.push(`/teams/${teamId}/sesiones/new?routineId=${r.id}`),
    archive: () => setArchiving({ id: r.id, name: r.name }),
  })

  return (
    <>
      <div className={view === "grid" ? "bib-cards cu-stagger" : "bib-rows"} aria-label="Entrenamientos">
        {filtered.map((r, i) => {
          const est = formatEstimateInline(r.estimate)
          const kind = kindLabel(r.kind, r.category)
          const href = `/teams/${teamId}/plantillas/${r.id}`
          const act = actions(r)
          const discName = DISCIPLINE_LABELS[(r.discipline ?? "strength") as keyof typeof DISCIPLINE_LABELS] ?? "Resistencia"
          const meta = [discName, est].filter(Boolean).join(" · ")
          if (view === "list") {
            return (
              <Reveal key={r.id} index={Math.min(i, 8)} className="bib-lrow">
                <span className="bib-lcover" style={{ background: coverGradient(r.discipline) }}><DisciplineIcon d={r.discipline} /></span>
                <Link href={href} className="bib-lmain"><b>{sc(r.name)}</b><small>{meta}</small></Link>
                {kind && <span className="bib-badge">{kind}</span>}
                <div className="bib-lbar"><Intensity profile={r.zoneProfile} discipline={r.discipline} /></div>
                <RowMenu {...act} />
              </Reveal>
            )
          }
          return (
            <Reveal key={r.id} index={Math.min(i, 8)} className="bib-card">
              <Link href={href} className="bib-cover" style={{ background: coverGradient(r.discipline) }} aria-label={`Abrir ${sc(r.name)}`}>
                <DisciplineIcon d={r.discipline} />
              </Link>
              <div className="bib-card-body">
                <div className="bib-card-top">
                  <Link href={href} className="bib-card-title">{sc(r.name)}</Link>
                  <RowMenu {...act} />
                </div>
                <small className="bib-card-meta">{meta}</small>
                <Intensity profile={r.zoneProfile} discipline={r.discipline} />
                {kind && <span className="bib-badge bib-kind">{kind}</span>}
              </div>
            </Reveal>
          )
        })}
      </div>
      {q.hasNextPage && (
        <div className="bib-more"><Button variant="secondary" disabled={q.isFetchingNextPage} onClick={() => { void q.fetchNextPage() }}>{q.isFetchingNextPage ? "Cargando…" : "Cargar más"}</Button></div>
      )}
      {archiving && (
        <ConfirmDialog
          title="Archivar entrenamiento"
          description={`${sc(archiving.name)} saldrá de la biblioteca y no se podrá asignar. Lo ya asignado se conserva.`}
          confirmLabel="Archivar"
          pendingLabel="Archivando…"
          pending={archive.isPending}
          onCancel={() => setArchiving(null)}
          onConfirm={() => archive.mutate({ id: archiving.id })}
        />
      )}
    </>
  )
}

/** Resistencia: barra de zonas de intensidad. Fuerza: sin barra, solo una línea tenue con las zonas trabajadas. */
function Intensity({ profile, discipline }: { profile: Parameters<typeof ZoneBar>[0]["profile"]; discipline: string }) {
  if (discipline === "strength") {
    const text = muscleSummary(profile)
    return text ? <span className="bib-line">{text}</span> : null
  }
  if (!profile?.shares?.length) return <span className="bib-neutral" aria-hidden />
  return <ZoneBar profile={profile} />
}

function RowMenu({ edit, duplicate, assign, archive }: { edit: () => void; duplicate: () => void; assign: () => void; archive: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", off)
    document.addEventListener("keydown", esc)
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc) }
  }, [open])
  const item = (label: string, fn: () => void) => (
    <button type="button" role="menuitem" onClick={() => { setOpen(false); fn() }}>{label}</button>
  )
  return (
    <div className="bib-menu" ref={ref}>
      <button type="button" className="bib-menu-btn" aria-label="Acciones" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MoreHorizontalIcon width={18} height={18} aria-hidden />
      </button>
      {open && (
        <div className="bib-menu-pop" role="menu">
          {item("Editar", edit)}
          {item("Duplicar", duplicate)}
          {item("Asignar", assign)}
          {item("Archivar", archive)}
        </div>
      )}
    </div>
  )
}
