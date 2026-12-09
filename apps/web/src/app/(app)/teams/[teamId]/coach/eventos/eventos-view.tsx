"use client"

// Vista Eventos del coach: tarjetas con los eventos que ven los equipos (los públicos de cualquiera y los propios),
// filtros por deporte, etiquetas y fecha, y la hoja de detalle donde se inscribe a los atletas.
// `?evento=<id>` abre el detalle (el calendario enlaza aquí).

import { Button, Reveal, Skeleton } from "@/components/coach-ui"
import { TAG_PRESETS } from "@/lib/events"
import { trpc } from "@/lib/trpc/client"
import { useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { FilterBar, type Facet, type PrimaryFacet } from "../biblioteca/filter-bar"
import { localToday } from "../calendario/logic"
import { EventCard } from "./event-card"
import { EventDetailSheet } from "./event-detail-sheet"
import { EventFormSheet } from "./event-form-sheet"
import type { EventDetail } from "./types"
import "./eventos.css"

type When = "upcoming" | "past" | "all"
type Scope = "all" | "mine" | "public"

// Chips principales: los deportes sueltos y el triatlón; el resto de combinaciones, en "+ Filtro"
const PRIMARY = ["swim", "bike", "run", "triathlon"] as const
const COMBOS = TAG_PRESETS.filter((p) => !(PRIMARY as readonly string[]).includes(p.key))
const DOT: Record<string, "swim" | "bike" | "run" | undefined> = { swim: "swim", bike: "bike", run: "run" }

export function EventosView({ teamId }: { teamId: string }) {
  const sp = useSearchParams()
  const [today] = useState(() => localToday())
  const [query, setQuery] = useState("")
  const [debounced, setDebounced] = useState("")
  const [sports, setSports] = useState<string[]>([])
  const [combos, setCombos] = useState<string[]>([])
  const [when, setWhen] = useState<When>("upcoming")
  const [scope, setScope] = useState<Scope>("all")
  const [openId, setOpenId] = useState<string | null>(() => sp.get("evento"))
  const [form, setForm] = useState<{ event?: EventDetail } | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250)
    return () => clearTimeout(t)
  }, [query])

  // El parámetro solo sirve para entrar: se limpia sin tocar el historial (la hoja lleva su propia entrada)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("evento")) window.history.replaceState(window.history.state, "", window.location.pathname)
  }, [])

  const tags = useMemo(() => [...sports, ...combos], [sports, combos])
  const q = trpc.globalEvents.list.useQuery(
    { teamId, query: debounced || undefined, when, scope, tags, localDate: today },
    { placeholderData: (prev) => prev },
  )
  const events = q.data ?? []
  const filtered = !!(debounced || tags.length || when !== "upcoming" || scope !== "all")

  const primary: PrimaryFacet = {
    label: "Deporte",
    options: PRIMARY.map((k) => ({ value: k, label: TAG_PRESETS.find((p) => p.key === k)!.label, dot: DOT[k] })),
    value: sports,
    onChange: setSports,
  }
  const facets: Facet[] = [
    { key: "combos", type: "multi", label: "Combinación", value: combos, onChange: setCombos, options: COMBOS.map((p) => ({ value: p.key, label: p.label })) },
    { key: "when", type: "single", label: "Mostrar", value: when === "upcoming" ? null : when, onChange: (v) => setWhen((v ?? "upcoming") as When), options: [{ value: "past", label: "Ya terminados" }, { value: "all", label: "Todos" }] },
    { key: "scope", type: "single", label: "Origen", value: scope === "all" ? null : scope, onChange: (v) => setScope((v ?? "all") as Scope), options: [{ value: "mine", label: "De mi equipo" }, { value: "public", label: "Públicos" }] },
  ]
  const clear = () => { setSports([]); setCombos([]); setWhen("upcoming"); setScope("all") }

  const openDetail = (id: string) => { setForm(null); setOpenId(id) }

  return (
    <div className="ev">
      <FilterBar
        search={{ value: query, onChange: setQuery, placeholder: "Buscar evento", label: "Buscar evento" }}
        primary={primary}
        facets={facets}
        onClearAll={clear}
        action={{ label: "Nuevo evento", onClick: () => setForm({}) }}
      />

      {q.isLoading ? (
        <div className="ev-cards" aria-busy="true" aria-label="Cargando eventos">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="ev-card ev-card-skel"><Skeleton width="100%" height={150} radius={0} /><div className="ev-card-body"><Skeleton width="70%" height={16} /><Skeleton width="45%" height={12} /></div></div>
          ))}
        </div>
      ) : q.isError ? (
        <div className="ev-state" role="alert">
          No se pudieron cargar los eventos. <Button variant="secondary" onClick={() => { void q.refetch() }}>Reintentar</Button>
        </div>
      ) : events.length === 0 ? (
        <div className="ev-empty">
          <h2 className="ev-empty-h">{filtered ? "Sin resultados" : "Aún no hay eventos próximos"}</h2>
          <p className="ev-empty-p">{filtered ? "Ningún evento cumple los filtros. Prueba quitar alguno." : "Crea el primero: una competencia, una evaluación grupal o una concentración. Después inscribes a tus atletas y aparece en su calendario."}</p>
          {!filtered && <Button onClick={() => setForm({})}>Crear evento</Button>}
        </div>
      ) : (
        <div className="ev-cards cu-stagger" aria-label="Eventos" data-fetching={q.isPlaceholderData}>
          {events.map((e, i) => (
            <Reveal key={e.id} index={Math.min(i, 8)} className="ev-card-wrap">
              <EventCard event={e} today={today} onOpen={() => openDetail(e.id)} />
            </Reveal>
          ))}
        </div>
      )}

      {openId && (
        <EventDetailSheet
          teamId={teamId} eventId={openId} today={today}
          onClose={() => setOpenId(null)}
          onEdit={(e) => { setOpenId(null); setForm({ event: e }) }}
          onDeleted={() => setOpenId(null)}
        />
      )}
      {form && (
        <EventFormSheet
          teamId={teamId} today={today} event={form.event}
          onClose={() => setForm(null)}
          onSaved={(id) => { setForm(null); setOpenId(id) }}
        />
      )}
    </div>
  )
}
