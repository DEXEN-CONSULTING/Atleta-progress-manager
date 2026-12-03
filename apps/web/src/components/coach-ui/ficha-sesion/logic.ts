// Lógica pura de la ficha de sesión (T1.6): filas de pasos y resumen, sin React ni valores inventados.
import { estimate as estimateContent, renderStep, type EnduranceEstimate } from "@atleta/endurance"
import type { EnduranceContent, EnduranceNode, EndurancePhase } from "@atleta/db/schema"
import { formatEstimateInline, intensitySegments, zoneLabel, type IntensitySegment } from "@/lib/endurance-format"

export const PHASE_LABELS: Record<EndurancePhase, string> = {
  warmup: "Calentamiento",
  main: "Principal",
  cooldown: "Enfriamiento",
  drills: "Técnica",
  recovery: "Recuperación",
}

export type FichaRow = {
  id: string
  kind: "step" | "repeat"
  /** Nivel de anidación (0 = primer nivel). */
  depth: number
  /** Fase del paso; solo en pasos. */
  phase?: EndurancePhase
  phaseLabel?: string
  /** Texto del paso (medida, zona o rango, ritmo, descanso) o encabezado "4 ×". */
  text: string
  /** Zona o rango ("Z3", "Z3–Z4"); solo si el paso lo trae. */
  zone?: string
  notes?: string
}

/** Aplana los pasos y bloques repeat en filas con su profundidad. */
export function buildEnduranceRows(content: EnduranceContent): FichaRow[] {
  const rows: FichaRow[] = []
  const walk = (nodes: EnduranceNode[], depth: number) => {
    for (const n of nodes) {
      if (n.type === "step") {
        const t = n.target
        rows.push({
          id: n.id,
          kind: "step",
          depth,
          phase: n.phase,
          phaseLabel: PHASE_LABELS[n.phase],
          text: renderStep(content, n),
          zone: t?.zone !== undefined ? zoneLabel(t.zone, t.zoneTo) : undefined,
          notes: n.notes?.trim() || undefined,
        })
      } else {
        const rest = n.restAfterSeconds ? ` · desc. entre series ${Math.round(n.restAfterSeconds)} s` : ""
        rows.push({ id: n.id, kind: "repeat", depth, text: `${n.label ? `${n.label}: ` : ""}${n.times} ×${rest}` })
        walk(n.steps, depth + 1)
      }
    }
  }
  walk(content.steps, 0)
  return rows
}

export type FichaEstimate = {
  durationSeconds?: number | null
  distanceMeters?: number | null
  estimated?: boolean | null
  byZone?: EnduranceEstimate["byZone"] | null
}

export type FichaSummary = {
  /** "≈45 min · 8,5 km" o vacío si no hay datos. */
  totals: string
  zones: IntensitySegment[]
  /** Carga estimada (ECO) solo si el llamador la entrega; nunca se calcula aquí. */
  load: number | null
  estimated: boolean
}

/** Resumen: usa la estimación del servidor (con las zonas del atleta); sin ella, la calcula del contenido. */
export function buildSummary(content: EnduranceContent | null | undefined, est?: FichaEstimate | null, load?: number | null): FichaSummary {
  const e: FichaEstimate | null = est ?? (content ? estimateContent(content) : null)
  return {
    totals: formatEstimateInline(e),
    zones: intensitySegments(e?.byZone),
    load: typeof load === "number" && Number.isFinite(load) ? load : null,
    estimated: e?.estimated ?? false,
  }
}

export type FichaExercise = { id?: string; name: string; setsText?: string | null; notes?: string | null }

export type FichaInput = {
  endurance?: EnduranceContent | null
  exercises?: FichaExercise[] | null
  loading?: boolean
  error?: boolean
}

export type FichaState = "loading" | "error" | "empty" | "endurance" | "strength"

export function fichaState({ endurance, exercises, loading, error }: FichaInput): FichaState {
  if (error) return "error"
  if (loading) return "loading"
  if (endurance && endurance.steps.length > 0) return "endurance"
  if (!endurance && exercises && exercises.length > 0) return "strength"
  return "empty"
}
