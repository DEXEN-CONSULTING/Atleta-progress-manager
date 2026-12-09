"use client"

// Catálogo de ejercicios de la Biblioteca (públicos/sistema y guardados): paginado en servidor,
// búsqueda y filtros en una fila, miniaturas de YouTube cargadas bajo demanda.

import { Button, Skeleton, Table } from "@/components/coach-ui"
import { CoachExerciseDetail } from "@/components/coach-ui/exercise-detail"
import type { ExerciseDetail } from "@/components/exercise-detail-sheet"
import { trpc } from "@/lib/trpc/client"
import { BookmarkIcon } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { FilterBar } from "./filter-bar"
import { ExerciseTile } from "./exercise-tile"
import { PATTERN_LABELS, PATTERN_KEYS, DIFFICULTY_LABELS, ZONE_OPTIONS, primaryMuscleNames } from "./catalogo-logic"

type Row = ExerciseDetail & { isSaved: boolean }

export function CatalogoView({ scope, leading, trailing, view = "list", action }: { scope: "catalog" | "saved"; leading: ReactNode; trailing?: ReactNode; view?: "grid" | "list"; action: { label: string; onClick: () => void } }) {
  const [query, setQuery] = useState("")
  const [debounced, setDebounced] = useState("")
  const [pattern, setPattern] = useState("")
  const [zone, setZone] = useState("")
  const [equipmentId, setEquipmentId] = useState("")
  const [selected, setSelected] = useState<Row | null>(null)
  const utils = trpc.useUtils()

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250)
    return () => clearTimeout(t)
  }, [query])

  const { data: equipmentList } = trpc.exercises.listEquipment.useQuery()
  const input = {
    scope,
    query: debounced || undefined,
    movementPattern: (pattern || undefined) as (typeof PATTERN_KEYS)[number] | undefined,
    bodyZone: (zone || undefined) as "upper" | "lower" | "core" | undefined,
    equipmentId: equipmentId || undefined,
    limit: 48,
  }
  const q = trpc.exercises.catalogPage.useInfiniteQuery(input, {
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: (prev) => prev,
  })
  const rows = (q.data?.pages.flatMap((p) => p.items) ?? []) as Row[]

  const invalidate = () => { void utils.exercises.catalogPage.invalidate() }
  const save = trpc.exercises.saveExercise.useMutation({ onSuccess: invalidate })
  const unsave = trpc.exercises.unsaveExercise.useMutation({ onSuccess: invalidate })
  const mutating = save.isPending || unsave.isPending
  const toggleSave = (r: Row) => (r.isSaved ? unsave.mutate({ exerciseId: r.id }) : save.mutate({ exerciseId: r.id }))

  // Mantiene la ficha abierta sincronizada con el estado guardado
  const selectedRow = selected ? rows.find((r) => r.id === selected.id) ?? selected : null

  // Carga automática al llegar al final de la lista
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el || !q.hasNextPage || q.isFetchingNextPage) return
    const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting) void q.fetchNextPage() }, { rootMargin: "300px" })
    io.observe(el)
    return () => io.disconnect()
  }, [q.hasNextPage, q.isFetchingNextPage, q.fetchNextPage, rows.length])

  const filtered = !!(debounced || pattern || zone || equipmentId)

  return (
    <div className="bib-cat bib">
      <FilterBar
        search={{ value: query, onChange: setQuery, placeholder: "Buscar ejercicio", label: "Buscar ejercicio" }}
        leading={leading}
        trailing={trailing}
        facets={[
          { key: "pattern", type: "single", label: "Patrón", value: pattern || null, onChange: (v) => setPattern(v ?? ""), options: PATTERN_KEYS.map((k) => ({ value: k, label: PATTERN_LABELS[k] ?? k })) },
          { key: "zone", type: "single", label: "Músculo", value: zone || null, onChange: (v) => setZone(v ?? ""), options: ZONE_OPTIONS.map((z) => ({ value: z.key, label: z.label })) },
          { key: "equipment", type: "single", label: "Equipo", value: equipmentId || null, onChange: (v) => setEquipmentId(v ?? ""), options: (equipmentList ?? []).map((e) => ({ value: e.id, label: e.name })), searchable: true },
        ]}
        onClearAll={() => { setPattern(""); setZone(""); setEquipmentId("") }}
        action={action}
      />

      {q.isLoading ? (
        <div aria-busy="true" aria-label="Cargando ejercicios">
          {Array.from({ length: 8 }, (_, i) => <div key={i} style={{ padding: "8px 0" }}><Skeleton width="100%" height={44} /></div>)}
        </div>
      ) : q.isError ? (
        <div className="bib-state" role="alert">No se pudieron cargar los ejercicios. <Button variant="secondary" onClick={() => { void q.refetch() }}>Reintentar</Button></div>
      ) : rows.length === 0 ? (
        <div className="bib-empty-card">
          <h2 className="bib-h">{filtered ? "Sin resultados" : scope === "saved" ? "Aún no guardas ejercicios" : "El catálogo está vacío"}</h2>
          <p className="bib-p">{filtered ? "Ningún ejercicio cumple los filtros. Prueba quitar alguno." : scope === "saved" ? "Guarda ejercicios del Catálogo con el marcador para tenerlos aquí." : "Todavía no hay ejercicios públicos."}</p>
        </div>
      ) : (
        <>
          {view === "grid" ? (
            <div data-stagger className="bib-cards" aria-label={scope === "saved" ? "Ejercicios guardados" : "Catálogo de ejercicios"}>
              {rows.map((r) => (
                <ExerciseTile
                  key={r.id}
                  name={r.name}
                  youtubeVideoId={r.youtubeVideoId ?? null}
                  meta={[r.movementPatterns.map((p) => PATTERN_LABELS[p] ?? p).join(", "), primaryMuscleNames(r.muscles)].filter(Boolean).join(" · ")}
                  badge={r.difficulty ? DIFFICULTY_LABELS[r.difficulty] : null}
                  onOpen={() => setSelected(r)}
                  actions={
                    <button type="button" className="bib-menu-btn" disabled={mutating} aria-pressed={r.isSaved}
                      aria-label={r.isSaved ? `Quitar ${r.name} de guardados` : `Guardar ${r.name}`} onClick={() => toggleSave(r)}>
                      <BookmarkIcon width={18} height={18} fill={r.isSaved ? "currentColor" : "none"} aria-hidden />
                    </button>
                  }
                />
              ))}
            </div>
          ) : (
          <Table label={scope === "saved" ? "Ejercicios guardados" : "Catálogo de ejercicios"}>
            <thead>
              <tr><th style={{ width: 72 }} aria-label="Video" /><th>Ejercicio</th><th className="bib-hide-sm">Patrón</th><th className="bib-hide-sm">Músculo principal</th><th className="bib-hide-sm">Nivel</th><th style={{ width: 48 }} aria-label="Guardar" /></tr>
            </thead>
            <tbody data-stagger>
              {rows.map((r) => (
                <tr key={r.id} className="bib-xrow" tabIndex={0} onClick={() => setSelected(r)} onKeyDown={(e) => { if (e.key === "Enter") setSelected(r) }}>
                  <td>
                    {r.youtubeVideoId
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img className="bib-thumb" src={`https://i.ytimg.com/vi/${r.youtubeVideoId}/mqdefault.jpg`} alt="" loading="lazy" decoding="async" width={64} height={36} />
                      : <span className="bib-thumb bib-thumb-empty" aria-hidden />}
                  </td>
                  <td><b className="bib-xname">{r.name}</b></td>
                  <td className="bib-hide-sm bib-muted">{r.movementPatterns.map((p) => PATTERN_LABELS[p] ?? p).join(", ") || "—"}</td>
                  <td className="bib-hide-sm bib-muted">{primaryMuscleNames(r.muscles) || "—"}</td>
                  <td className="bib-hide-sm bib-muted">{r.difficulty ? DIFFICULTY_LABELS[r.difficulty] : "—"}</td>
                  <td>
                    <button
                      type="button"
                      className="bib-menu-btn"
                      disabled={mutating}
                      aria-pressed={r.isSaved}
                      aria-label={r.isSaved ? `Quitar ${r.name} de guardados` : `Guardar ${r.name}`}
                      onClick={(e) => { e.stopPropagation(); toggleSave(r) }}
                    >
                      <BookmarkIcon width={18} height={18} fill={r.isSaved ? "currentColor" : "none"} aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          )}
          {q.hasNextPage && (
            <div className="bib-more" ref={sentinel}>
              <Button variant="secondary" disabled={q.isFetchingNextPage} onClick={() => { void q.fetchNextPage() }}>{q.isFetchingNextPage ? "Cargando…" : "Cargar más"}</Button>
            </div>
          )}
        </>
      )}

      {selectedRow && (
        <CoachExerciseDetail
          exercise={selectedRow}
          onClose={() => setSelected(null)}
          isSaved={selectedRow.isSaved}
          onToggleSave={() => toggleSave(selectedRow)}
          isMutating={mutating}
        />
      )}
    </div>
  )
}
