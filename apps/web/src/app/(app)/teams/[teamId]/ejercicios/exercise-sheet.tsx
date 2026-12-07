"use client"

// Alta y edición de ejercicios en el diseño del coach: panel lateral (abajo en móvil) que se superpone con un
// velo, entra y sale deslizándose y se cierra con la X, Cancelar, el velo, Esc o el botón "atrás" del navegador.
// Al guardar o cancelar se vuelve a la lista desde la que se abrió (en la Biblioteca, la pestaña Ejercicios).

import { YouTubePlayer } from "@/components/youtube-player"
import { afterNextPaint } from "@/lib/after-paint"
import { ZONE_CONFIG } from "@/lib/body-zones"
import { trpc } from "@/lib/trpc/client"
import { isShortsUrl, parseYoutubeId, youtubeWatchUrl } from "@atleta/db/youtube"
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  ClipboardPasteIcon,
  FlameIcon,
  GlobeIcon,
  LoaderIcon,
  LockIcon,
  SparklesIcon,
  VideoIcon,
  XIcon,
  ZapIcon,
} from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import "@/app/(app)/teams/[teamId]/coach/coach-ui.css"
import "@/components/workout-ui/workout-ui.css"
import "./exercise-sheet.css"

// ── Tipos y constantes ────────────────────────────────────────────────────────

export type Orientation = "horizontal" | "vertical"
export type MuscleEntry = { muscleId: string; role: "primary" | "secondary" }
export type MuscleGroupData = { id: string; name: string; bodyZone: "upper" | "lower" | "core"; muscles: { id: string; name: string }[] }

export type FormState = {
  id?: string
  name: string
  description: string
  difficulty: "beginner" | "intermediate" | "advanced" | null
  movementPatterns: string[]
  suitableFor: "warmup" | "evaluation" | null
  contraindications: string
  youtubeVideoId: string | null
  youtubeTitle: string | null
  videoOrientation: Orientation
  isPublic: boolean
  ownerType: "user" | "team"
  muscles: MuscleEntry[]
  equipment: string[]
}

export const EMPTY_FORM: FormState = {
  name: "", description: "", difficulty: null, movementPatterns: [],
  suitableFor: null, contraindications: "",
  youtubeVideoId: null, youtubeTitle: null, videoOrientation: "horizontal",
  isPublic: true, ownerType: "user", muscles: [], equipment: [],
}

export const PATTERN_LABELS: Record<string, string> = {
  push: "Empuje", pull: "Jalón", squat: "Sentadilla", hinge: "Bisagra",
  carry: "Cargada", rotation: "Rotación", isometric: "Isométrico", mobility: "Movilidad", core: "Core",
}
const ALL_PATTERNS = ["push", "pull", "squat", "hinge", "carry", "rotation", "isometric", "mobility", "core"] as const

const DIFFICULTIES = [
  { value: "beginner", label: "Principiante" },
  { value: "intermediate", label: "Intermedio" },
  { value: "advanced", label: "Avanzado" },
] as const

/** Duración de la salida del panel (coincide con la transición de exercise-sheet.css). */
const EXIT_MS = 200

function summarize(names: string[]) {
  if (names.length === 0) return null
  return names.slice(0, 2).join(", ") + (names.length > 2 ? ` +${names.length - 2}` : "")
}

// ── Panel ─────────────────────────────────────────────────────────────────────

export function ExerciseSheet({
  form, setForm, onSubmit, onClosed, closeRef, isPending, isError, isCoach, currentTeamName, muscleGroups, equipmentList,
}: {
  form: FormState
  setForm: React.Dispatch<React.SetStateAction<FormState | null>>
  onSubmit: (e: React.FormEvent) => void
  /** Se llama cuando el panel terminó de salir. */
  onClosed: () => void
  /** El padre lo usa para cerrar el panel (p. ej. al guardar) por el mismo camino que "atrás". */
  closeRef: React.MutableRefObject<(() => void) | null>
  isPending: boolean
  isError: boolean
  isCoach: boolean
  currentTeamName?: string
  muscleGroups: MuscleGroupData[]
  equipmentList: { id: string; name: string }[]
}) {
  const set = (patch: Partial<FormState>) => setForm((f) => f && { ...f, ...patch })
  const [open, setOpen] = useState(false)
  const [aiHighlight, setAiHighlight] = useState(false)
  const [aiFilledSections, setAiFilledSections] = useState<string[]>([])
  const panelRef = useRef<HTMLDivElement>(null)
  const closing = useRef(false)
  const pushed = useRef(false)
  const onClosedRef = useRef(onClosed)
  useEffect(() => { onClosedRef.current = onClosed })
  const titleId = useId()

  const autofillMutation = trpc.exercises.autofill.useMutation({
    onSuccess: (data) => {
      const filled: string[] = []
      const patch: Partial<FormState> = {}
      if (data.difficulty) { patch.difficulty = data.difficulty }
      if (data.movementPatterns?.length) { patch.movementPatterns = data.movementPatterns; filled.push("patterns") }
      if (data.suitableFor !== undefined) { patch.suitableFor = data.suitableFor; filled.push("context") }
      if (data.muscles?.length) { patch.muscles = data.muscles; filled.push("muscles") }
      if (data.equipment?.length) { patch.equipment = data.equipment; filled.push("equipment") }
      set(patch)
      setAiFilledSections(filled)
      setAiHighlight(true)
      setTimeout(() => setAiHighlight(false), 2000)
    },
  })

  function handleAutofill() {
    if (!form.name.trim()) return
    autofillMutation.mutate({ name: form.name, description: form.description || undefined })
  }

  // ── Entrada, salida e historial ──
  function leave() {
    if (closing.current) return
    closing.current = true
    setOpen(false)
    setTimeout(() => onClosedRef.current(), EXIT_MS)
  }

  // El "atrás" del navegador cierra el panel en vez de salir de la página. Si la URL aún tiene `?nuevo=1`
  // (la Biblioteca lo quita con un replace al abrir), se espera a que lo quite para no perder la entrada.
  const sp = useSearchParams()
  const urlSettled = sp.get("nuevo") !== "1"
  useEffect(() => {
    if (!urlSettled || pushed.current || closing.current) return
    pushed.current = true
    window.history.pushState({ ...window.history.state, exerciseSheet: true }, "")
  }, [urlSettled])

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null
    const cancelEnter = afterNextPaint(() => { setOpen(true); panelRef.current?.focus({ preventScroll: true }) })
    // Si la marca sigue tras el "atrás", lo que se cerró fue una capa encima de este panel
    const onPop = (e: PopStateEvent) => { if (!e.state?.exerciseSheet) leave() }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) close() }
    window.addEventListener("popstate", onPop)
    document.addEventListener("keydown", onKey)
    return () => {
      cancelEnter()
      window.removeEventListener("popstate", onPop)
      document.removeEventListener("keydown", onKey)
      prevFocus?.focus?.({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cerrar = retroceder la entrada propia del historial (el mismo camino que "atrás", sin entradas huérfanas)
  function close() {
    if (closing.current) return
    if (pushed.current && window.history.state?.exerciseSheet) window.history.back()
    else leave()
  }
  closeRef.current = close

  // ── Resúmenes de las secciones plegadas ──
  const muscleNameById = new Map(muscleGroups.flatMap((g) => g.muscles.map((m) => [m.id, m.name])))
  const equipmentNameById = new Map(equipmentList.map((e) => [e.id, e.name]))
  const muscleSummary = summarize(form.muscles.map((m) => muscleNameById.get(m.muscleId) ?? ""))
  const equipmentSummary = summarize(form.equipment.map((id) => equipmentNameById.get(id) ?? ""))
  const patternSummary = summarize(form.movementPatterns.map((p) => PATTERN_LABELS[p] ?? p))
  const contextSummary = form.suitableFor === "warmup" ? "Calentamiento"
    : form.suitableFor === "evaluation" ? "Evaluación"
    : form.contraindications ? "Con contraindicaciones" : null
  const aiFilled = (key: string) => aiFilledSections.includes(key)

  return (
    <div className="coach-ui wu-light ex-wrap" data-state={open ? "open" : "closed"}>
      <button type="button" className="ex-scrim" aria-label="Cerrar" tabIndex={-1} onClick={close} />
      <div ref={panelRef} className="ex-panel" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <form onSubmit={onSubmit} className="ex-form">
          <header className="ex-head">
            <div className="ex-grip" aria-hidden />
            <div className="ex-head-row">
              <div>
                <p className="ex-eyebrow">Ejercicios</p>
                <h2 id={titleId} className="ex-title">{form.id ? "Editar ejercicio" : "Nuevo ejercicio"}</h2>
              </div>
              <button type="button" className="wu-iconbtn" onClick={close} aria-label="Cerrar">
                <XIcon />
              </button>
            </div>
          </header>

          <div className="ex-body">
            {/* Video primero: al pegarlo se sugiere el nombre */}
            <section className="ex-sec">
              <YoutubeField form={form} set={set} />
            </section>

            <section className="ex-sec">
              <div className="wu-field">
                <label className="wu-label" htmlFor={`${titleId}-name`}>Nombre</label>
                <input
                  id={`${titleId}-name`}
                  required
                  value={form.name}
                  onChange={(e) => set({ name: e.target.value })}
                  placeholder="Ej. Sentadilla búlgara"
                  className="wu-input wu-input-big"
                  autoComplete="off"
                />
              </div>
              <div className="wu-field">
                <label className="wu-label" htmlFor={`${titleId}-desc`}>Descripción <span className="ex-opt">(opcional)</span></label>
                <textarea
                  id={`${titleId}-desc`}
                  value={form.description}
                  onChange={(e) => set({ description: e.target.value })}
                  placeholder="Cómo se hace, puntos clave…"
                  rows={2}
                  className="wu-textarea"
                />
              </div>
              <button
                type="button"
                className="ex-ai"
                onClick={handleAutofill}
                disabled={!form.name.trim() || autofillMutation.isPending}
                aria-busy={autofillMutation.isPending}
              >
                {autofillMutation.isPending ? <LoaderIcon className="ex-spin" /> : <SparklesIcon />}
                {autofillMutation.isPending ? "Analizando con IA…" : "Completar con IA"}
              </button>
              {autofillMutation.isError && (
                <p className="ex-err" role="alert"><AlertTriangleIcon /> No se pudo analizar el ejercicio. Intenta de nuevo.</p>
              )}
              <div className="wu-field">
                <span className="wu-label" id={`${titleId}-diff`}>Dificultad</span>
                <div className="wu-seg wu-seg-full" role="radiogroup" aria-labelledby={`${titleId}-diff`}>
                  {DIFFICULTIES.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      role="radio"
                      aria-checked={form.difficulty === d.value}
                      onClick={() => set({ difficulty: form.difficulty === d.value ? null : d.value })}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <div className="ex-accs">
              {!form.id && isCoach && (
                <Collapsible label="Propiedad" summary={form.ownerType === "team" && currentTeamName ? currentTeamName : "Personal"}>
                  <div className="wu-seg wu-seg-full" role="radiogroup" aria-label="Propiedad">
                    {(["user", "team"] as const).map((type) => (
                      <button key={type} type="button" role="radio" aria-checked={form.ownerType === type} onClick={() => set({ ownerType: type })}>
                        {type === "user" ? "Personal" : "Del equipo"}
                      </button>
                    ))}
                  </div>
                  {form.ownerType === "team" && currentTeamName && (
                    <p className="wu-hint">Se creará bajo <strong>{currentTeamName}</strong>.</p>
                  )}
                </Collapsible>
              )}

              <Collapsible label="Visibilidad" summary={form.isPublic ? "Público" : "Privado"}>
                <div className="wu-seg wu-seg-full" role="radiogroup" aria-label="Visibilidad">
                  <button type="button" role="radio" aria-checked={form.isPublic} onClick={() => set({ isPublic: true })}>
                    <GlobeIcon /> Público
                  </button>
                  <button type="button" role="radio" aria-checked={!form.isPublic} onClick={() => set({ isPublic: false })}>
                    <LockIcon /> Privado
                  </button>
                </div>
              </Collapsible>

              <Collapsible
                label="Músculos"
                summary={muscleSummary}
                badge={form.muscles.length || undefined}
                forceOpen={aiFilled("muscles")}
                highlight={aiHighlight && aiFilled("muscles")}
              >
                <MuscleSelector value={form.muscles} onChange={(muscles) => set({ muscles })} muscleGroups={muscleGroups} />
              </Collapsible>

              <Collapsible
                label="Equipamiento"
                summary={equipmentSummary}
                badge={form.equipment.length || undefined}
                forceOpen={aiFilled("equipment")}
                highlight={aiHighlight && aiFilled("equipment")}
              >
                <EquipmentSelector value={form.equipment} onChange={(equipment) => set({ equipment })} equipmentList={equipmentList} />
              </Collapsible>

              <Collapsible
                label="Patrones de movimiento"
                summary={patternSummary}
                badge={form.movementPatterns.length || undefined}
                forceOpen={aiFilled("patterns")}
                highlight={aiHighlight && aiFilled("patterns")}
              >
                <div className="ex-chips">
                  {ALL_PATTERNS.map((p) => {
                    const active = form.movementPatterns.includes(p)
                    return (
                      <button
                        key={p}
                        type="button"
                        className="ex-chip"
                        aria-pressed={active}
                        onClick={() => set({
                          movementPatterns: active ? form.movementPatterns.filter((x) => x !== p) : [...form.movementPatterns, p],
                        })}
                      >
                        {PATTERN_LABELS[p]}
                      </button>
                    )
                  })}
                </div>
              </Collapsible>

              <Collapsible
                label="Contexto de uso"
                summary={contextSummary}
                forceOpen={aiFilled("context")}
                highlight={aiHighlight && aiFilled("context")}
              >
                <div className="wu-seg wu-seg-full" role="radiogroup" aria-label="Contexto de uso">
                  {([
                    { value: null, label: "General", icon: null },
                    { value: "warmup", label: "Calentamiento", icon: <FlameIcon /> },
                    { value: "evaluation", label: "Evaluación", icon: <ZapIcon /> },
                  ] as const).map((opt) => (
                    <button key={String(opt.value)} type="button" role="radio" aria-checked={form.suitableFor === opt.value} onClick={() => set({ suitableFor: opt.value })}>
                      {opt.icon} {opt.label}
                    </button>
                  ))}
                </div>
                <textarea
                  value={form.contraindications}
                  onChange={(e) => set({ contraindications: e.target.value })}
                  placeholder="Contraindicaciones (opcional)"
                  aria-label="Contraindicaciones"
                  rows={2}
                  className="wu-textarea"
                />
              </Collapsible>
            </div>
          </div>

          <footer className="ex-foot">
            {isError && <p className="ex-err" role="alert"><AlertTriangleIcon /> No se pudo guardar. Revisa tu conexión e intenta de nuevo.</p>}
            <div className="ex-foot-row">
              <button type="button" className="cu-btn cu-btn-secondary" onClick={close}>Cancelar</button>
              <button type="submit" className="cu-btn cu-btn-primary" disabled={isPending || !form.name.trim()}>
                {isPending ? "Guardando…" : form.id ? "Guardar cambios" : "Crear ejercicio"}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  )
}

// ── Sección plegable ──────────────────────────────────────────────────────────

function Collapsible({ label, summary, badge, children, forceOpen, highlight }: {
  label: string
  summary?: string | null
  badge?: number
  children: ReactNode
  forceOpen?: boolean
  highlight?: boolean
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  useEffect(() => { if (forceOpen) setOpen(true) }, [forceOpen])

  return (
    <div className="ex-acc" data-open={open} data-highlight={highlight || undefined}>
      <button type="button" className="ex-acc-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        <span className="ex-acc-label">{label}</span>
        {badge !== undefined && <span className="ex-badge">{badge}</span>}
        {!open && summary && <span className="ex-acc-sum">{summary}</span>}
        <ChevronDownIcon className="ex-chev" aria-hidden />
      </button>
      {open && <div id={id} className="ex-acc-body">{children}</div>}
    </div>
  )
}

// ── Músculos ──────────────────────────────────────────────────────────────────

// Mismos colores de zona que las fichas de ejercicio (ZONE_CONFIG)
const ZONE_DOT: Record<"upper" | "lower" | "core", string> = { upper: "#14b8a6", lower: "#ef4444", core: "#f59e0b" }

function MuscleSelector({ value, onChange, muscleGroups }: {
  value: MuscleEntry[]
  onChange: (v: MuscleEntry[]) => void
  muscleGroups: MuscleGroupData[]
}) {
  const [openGroupId, setOpenGroupId] = useState<string | null>(null)
  const selectedIds = new Set(value.map((m) => m.muscleId))
  const muscleNameById = new Map(muscleGroups.flatMap((g) => g.muscles.map((m) => [m.id, m.name])))

  function toggleMuscle(muscleId: string) {
    if (selectedIds.has(muscleId)) onChange(value.filter((m) => m.muscleId !== muscleId))
    else onChange([...value, { muscleId, role: "primary" }])
  }
  function toggleRole(muscleId: string) {
    onChange(value.map((m) => m.muscleId === muscleId ? { ...m, role: m.role === "primary" ? "secondary" : "primary" } : m))
  }

  return (
    <>
      <div className="ex-groups">
        {muscleGroups.map((group) => {
          const isOpen = openGroupId === group.id
          const selectedInGroup = group.muscles.filter((m) => selectedIds.has(m.id)).length
          return (
            <div key={group.id} className="ex-group">
              <button type="button" className="ex-group-head" aria-expanded={isOpen} onClick={() => setOpenGroupId(isOpen ? null : group.id)}>
                <span className="ex-dot" style={{ background: ZONE_DOT[group.bodyZone] }} title={ZONE_CONFIG[group.bodyZone].label} />
                <span className="ex-group-name">{group.name}</span>
                {selectedInGroup > 0 && <span className="ex-badge">{selectedInGroup}</span>}
                <ChevronDownIcon className="ex-chev" aria-hidden />
              </button>
              {isOpen && (
                <div className="ex-chips ex-group-body">
                  {group.muscles.map((m) => {
                    const entry = value.find((v) => v.muscleId === m.id)
                    return (
                      <button key={m.id} type="button" className="ex-chip" aria-pressed={!!entry} onClick={() => toggleMuscle(m.id)}>
                        {m.name}{entry && <span className="ex-chip-role">{entry.role === "primary" ? "P" : "S"}</span>}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {value.length > 0 && (
        <div className="ex-chips">
          {value.map((entry) => {
            const name = muscleNameById.get(entry.muscleId) ?? ""
            const primary = entry.role === "primary"
            return (
              <span key={entry.muscleId} className="ex-tag">
                {name}
                <button
                  type="button"
                  className="ex-role"
                  data-primary={primary || undefined}
                  onClick={() => toggleRole(entry.muscleId)}
                  aria-label={`${name}: ${primary ? "principal" : "secundario"}. Cambiar`}
                  title={primary ? "Principal" : "Secundario"}
                >
                  {primary ? "P" : "S"}
                </button>
                <button type="button" className="ex-tag-x" onClick={() => onChange(value.filter((m) => m.muscleId !== entry.muscleId))} aria-label={`Quitar ${name}`}>
                  <XIcon />
                </button>
              </span>
            )
          })}
        </div>
      )}
      {value.length > 0 && <p className="wu-hint">Toca P/S para marcar el músculo como principal o secundario.</p>}
    </>
  )
}

// ── Equipamiento ──────────────────────────────────────────────────────────────

function EquipmentSelector({ value, onChange, equipmentList }: {
  value: string[]
  onChange: (v: string[]) => void
  equipmentList: { id: string; name: string }[]
}) {
  const [filter, setFilter] = useState("")
  const selected = new Set(value)
  const q = filter.trim().toLowerCase()
  const filtered = q ? equipmentList.filter((e) => e.name.toLowerCase().includes(q)) : equipmentList

  return (
    <>
      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filtrar equipamiento…"
        aria-label="Filtrar equipamiento"
        className="wu-input"
      />
      <div className="ex-chips">
        {filtered.map((eq) => {
          const active = selected.has(eq.id)
          return (
            <button
              key={eq.id}
              type="button"
              className="ex-chip"
              aria-pressed={active}
              onClick={() => onChange(active ? value.filter((v) => v !== eq.id) : [...value, eq.id])}
            >
              {eq.name}
            </button>
          )
        })}
        {filtered.length === 0 && <p className="wu-hint">Sin resultados</p>}
      </div>
    </>
  )
}

// ── Video de YouTube ──────────────────────────────────────────────────────────

type YoutubeStatus =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "ok"; title: string | null; verified: boolean }
  | { kind: "error"; message: string }

const RESOLVE_ERRORS = {
  invalid_url: "Ese enlace no parece de YouTube. Copia la dirección del video y pégala aquí.",
  not_found: "No encontramos ese video. Puede ser privado o haber sido eliminado.",
  not_embeddable: "El autor de este video no permite verlo fuera de YouTube. Elige otro.",
} as const

function YoutubeField({ form, set }: { form: FormState; set: (patch: Partial<FormState>) => void }) {
  const resolve = trpc.exercises.resolveYoutube.useMutation()
  const [url, setUrl] = useState(form.youtubeVideoId ? youtubeWatchUrl(form.youtubeVideoId) : "")
  const [status, setStatus] = useState<YoutubeStatus>(
    form.youtubeVideoId ? { kind: "ok", title: form.youtubeTitle, verified: true } : { kind: "idle" },
  )
  // Al editar un ejercicio existente no se vuelve a resolver (respeta la orientación elegida)
  const skipInitial = useRef(!!form.youtubeVideoId)
  const latest = useRef("")
  const nameRef = useRef(form.name)
  nameRef.current = form.name
  const inputId = useId()

  useEffect(() => {
    if (skipInitial.current) { skipInitial.current = false; return }
    const value = url.trim()
    latest.current = value
    if (!value) return

    const id = parseYoutubeId(value)
    if (!id) {
      setStatus({ kind: "error", message: RESOLVE_ERRORS.invalid_url })
      return
    }

    // Vista previa inmediata; la verificación llega después
    set({ youtubeVideoId: id, ...(isShortsUrl(value) ? { videoOrientation: "vertical" as const } : {}) })
    setStatus({ kind: "checking" })

    const timer = setTimeout(async () => {
      try {
        const r = await resolve.mutateAsync({ url: value })
        if (latest.current !== value) return
        if (!r.ok) {
          set({ youtubeVideoId: null, youtubeTitle: null })
          setStatus({ kind: "error", message: RESOLVE_ERRORS[r.reason] })
          return
        }
        set({
          youtubeVideoId: r.videoId,
          youtubeTitle: r.title,
          videoOrientation: r.orientation,
          ...(!nameRef.current.trim() && r.title ? { name: r.title } : {}),
        })
        setStatus({ kind: "ok", title: r.title, verified: r.verified })
      } catch {
        if (latest.current === value) setStatus({ kind: "ok", title: null, verified: false })
      }
    }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])

  function handleChange(value: string) {
    setUrl(value)
    if (!value.trim()) {
      latest.current = ""
      set({ youtubeVideoId: null, youtubeTitle: null })
      setStatus({ kind: "idle" })
    }
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText()
      if (text) handleChange(text)
    } catch { /* permiso denegado: el coach puede pegar a mano */ }
  }

  return (
    <>
      <label htmlFor={inputId} className="wu-label ex-label-icon"><VideoIcon /> Video de YouTube</label>
      <div className="ex-row">
        <input
          id={inputId}
          value={url}
          onChange={(e) => handleChange(e.target.value)}
          inputMode="url"
          autoComplete="off"
          placeholder="Pega aquí el enlace del video"
          className="wu-input"
        />
        <button type="button" className="cu-btn cu-btn-secondary" onClick={paste}>
          <ClipboardPasteIcon /> Pegar
        </button>
      </div>

      {status.kind === "checking" && (
        <p className="wu-hint ex-status"><LoaderIcon className="ex-spin" /> Comprobando el video…</p>
      )}
      {status.kind === "error" && <p className="ex-err" role="alert"><AlertTriangleIcon /> {status.message}</p>}

      {form.youtubeVideoId && status.kind !== "error" ? (
        <>
          <div className="ex-video">
            <YouTubePlayer videoId={form.youtubeVideoId} title={form.youtubeTitle ?? form.name} orientation={form.videoOrientation} />
          </div>
          {status.kind === "ok" && (
            <p className="ex-status" data-ok={status.verified || undefined}>
              {status.verified ? <CheckCircle2Icon /> : <AlertTriangleIcon />}
              <span>{status.verified ? (status.title ?? "Video verificado") : "No pudimos comprobar el video ahora; se guardará igual."}</span>
            </p>
          )}
          <div className="ex-row ex-row-wrap">
            <div className="wu-seg" role="radiogroup" aria-label="Formato del video">
              {(["horizontal", "vertical"] as const).map((o) => (
                <button key={o} type="button" role="radio" aria-checked={form.videoOrientation === o} onClick={() => set({ videoOrientation: o })}>
                  {o === "horizontal" ? "Horizontal" : "Vertical (Short)"}
                </button>
              ))}
            </div>
            <button type="button" className="wu-linkbtn ex-remove" onClick={() => handleChange("")}>
              <XIcon /> Quitar video
            </button>
          </div>
        </>
      ) : status.kind === "idle" && (
        <p className="wu-hint">Acepta enlaces normales, Shorts y youtu.be. El video no se sube: se reproduce desde YouTube.</p>
      )}
    </>
  )
}
