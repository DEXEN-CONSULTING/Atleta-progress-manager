// Vistas compactas (con ids) de lo que devuelven las herramientas MCP. Puro: recibe las filas que ya
// devolvieron los procedimientos tRPC. Nunca incluye datos de más (emails, contenido de sesiones…).

import type { EnduranceContent, RoutineContent, RoutineExerciseContent, RoutineKind, RoutineSet } from "@atleta/db/schema"
import type { EnduranceEstimate } from "@atleta/endurance"
import { buildEnduranceView, type EnduranceView } from "../services/endurance-view"
import { toEnduranceInput, type EnduranceContentInput } from "../services/endurance-content-input"
import { toContentInput, type RoutineContentInput } from "../services/routine-content-input"

export type RoutineFormat = "outline" | "detail"

const iso = (d: Date | string) => (d instanceof Date ? d : new Date(d)).toISOString()

// ─── Series ───────────────────────────────────────────────────────────────────

function describeSet(s: RoutineSet): string {
  const volume =
    s.setType === "time" ? `${s.targetDurationSeconds ?? "?"} s`
    : s.setType === "distance" ? `${s.targetDistanceMeters ?? "?"} m`
    : s.setType === "amrap" ? "AMRAP"
    : `${s.targetReps ?? "?"} reps`
  const load = s.loadType && s.loadValue != null
    ? ` @ ${s.loadType === "rpe" ? `RPE ${s.loadValue}` : s.loadType === "percent_rm" ? `${s.loadValue}% RM` : `${s.loadValue} kg`}`
    : ""
  return volume + load
}

/** "3 × 10 reps @ RPE 7" o, si las series difieren, "10 reps · 8 reps · 6 reps". */
export function summarizeSets(sets: readonly RoutineSet[]): string {
  if (sets.length === 0) return "sin series"
  const parts = [...sets].sort((a, b) => a.setNumber - b.setNumber).map(describeSet)
  return parts.every((p) => p === parts[0]) ? `${parts.length} × ${parts[0]}` : parts.join(" · ")
}

// ─── Rutinas ──────────────────────────────────────────────────────────────────

type RoutineRow = {
  id: string
  name: string
  category: "evaluation" | "training"
  kind: RoutineKind | null
  updatedAt: Date | string
  archivedAt: Date | string | null
  content: RoutineContent
  /** Resistencia (v2): el contenido real; `content` es un placeholder vacío (D27). */
  discipline?: string
  endurance?: EnduranceContent | null
}

export function countExercises(content: RoutineContent): number {
  return content.items.reduce((n, it) => n + (it.type === "exercise" ? 1 : it.exercises.length), 0)
}

export function toRoutineSummary(r: RoutineRow) {
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    kind: r.kind,
    updatedAt: iso(r.updatedAt),
    archived: r.archivedAt != null,
    ...(r.endurance && { discipline: r.discipline }),
    itemCount: r.endurance ? r.endurance.steps.length : r.content.items.length,
    exerciseCount: countExercises(r.content),
  }
}

function exerciseOutline(e: RoutineExerciseContent, position: number, names: Readonly<Record<string, string>>) {
  return {
    position,
    id: e.id,
    exerciseId: e.exerciseId,
    exercise: names[e.exerciseId] ?? "Ejercicio no disponible",
    sets: summarizeSets(e.sets),
    ...(e.restSeconds !== undefined && { restSeconds: e.restSeconds }),
    ...(e.tempo !== undefined && { tempo: e.tempo }),
    ...(e.goal !== undefined && { goal: e.goal }),
    ...(e.notes !== undefined && { notes: e.notes }),
    ...(e.perSide && { perSide: true }),
  }
}

/** Ítems legibles: posición (0 = primero), ids para editar, nombre del ejercicio y series resumidas. */
export function routineOutline(content: RoutineContent, names: Readonly<Record<string, string>>) {
  return [...content.items]
    .sort((a, b) => a.order - b.order)
    .map((it, position) =>
      it.type === "exercise"
        ? { type: "exercise" as const, ...exerciseOutline(it, position, names) }
        : {
            position,
            type: "block" as const,
            id: it.id,
            ...(it.name !== undefined && { name: it.name }),
            rounds: it.rounds,
            ...(it.restBetweenRoundsSeconds !== undefined && { restBetweenRoundsSeconds: it.restBetweenRoundsSeconds }),
            exercises: [...it.exercises].sort((a, b) => a.order - b.order).map((e, i) => exerciseOutline(e, i, names)),
          },
    )
}

export type RoutineView = ReturnType<typeof toRoutineSummary> & {
  teamId: string
  items?: ReturnType<typeof routineOutline>
  content?: RoutineContentInput
  /** Resistencia, formato "detail": el contenido en el formato exacto que aceptan create_routine y update_routine (con ids). */
  endurance?: EnduranceContentInput
  /** Resistencia, formato "outline": líneas en notación y estimación (zonas del atleta o, sin ellas, ritmos por defecto). */
  lines?: string[]
  estimate?: EnduranceEstimate
  exerciseNames?: Record<string, string>
}

/**
 * Rutina para el cliente MCP.
 * - "outline": `items` legibles (series resumidas) con los ids que piden las herramientas de edición.
 * - "detail": `content` en el formato exacto que aceptan update_routine y create_routine (ids conservados)
 *   más `exerciseNames` (exerciseId → nombre).
 * - Resistencia (v2): "outline" devuelve `lines` (notación) y `estimate`; "detail" devuelve `endurance` (con ids)
 *   y no `content`. `view` trae la estimación con las zonas del atleta; sin ella se usan los ritmos por
 *   defecto (`estimate.estimated: true`).
 */
export function toRoutineView(
  r: RoutineRow & { teamId: string; exerciseNames: Readonly<Record<string, string>> },
  format: RoutineFormat = "outline",
  opts: { view?: EnduranceView } = {},
): RoutineView {
  const base = { ...toRoutineSummary(r), teamId: r.teamId }
  if (r.endurance) {
    if (format === "detail") return { ...base, endurance: toEnduranceInput(r.endurance) }
    const view = opts.view ?? buildEnduranceView(r.endurance)
    return { ...base, lines: view.lines, estimate: view.estimate }
  }
  if (format === "detail") return { ...base, content: toContentInput(r.content), exerciseNames: { ...r.exerciseNames } }
  return { ...base, items: routineOutline(r.content, r.exerciseNames) }
}

// ─── Asignados (sesiones) ─────────────────────────────────────────────────────

type AssignmentAthlete = { userId: string; name: string | null; status: string; rpe?: number | null; comment?: string | null; completedAt?: Date | string | null }

type SessionRow = {
  id: string
  status: "scheduled" | "active" | "completed" | "cancelled"
  startedAt: Date | string
  scheduledDate: string | null
  kind?: RoutineKind | null
  position?: number
  scheduledTime?: string | null
  routineId: string | null
  routineName: string | null
  planAssignmentId?: string | null
  /** Ausente o "strength": la salida es la de siempre (D49). */
  discipline?: string
  estimate?: EnduranceEstimate | null
  lines?: string[] | null
  athletes: AssignmentAthlete[]
}

/** Estimación resumida (minutos, metros y minutos por zona) que acompaña a las sesiones de resistencia. */
export function summarizeEstimate(e: EnduranceEstimate) {
  return {
    minutes: Math.round((e.durationSeconds / 60) * 10) / 10,
    meters: Math.round(e.distanceMeters),
    estimated: e.estimated,
    byZone: Object.entries(e.byZone)
      .map(([zone, v]) => ({ zone: Number(zone), minutes: Math.round((v.seconds / 60) * 10) / 10, meters: Math.round(v.meters) }))
      .sort((a, b) => a.zone - b.zone),
  }
}

const closing = (a: { rpe?: number | null; comment?: string | null; completedAt?: Date | string | null }) => ({
  rpe: a.rpe ?? null,
  comment: a.comment ?? null,
  completedAt: a.completedAt ? iso(a.completedAt) : null,
})

/**
 * Sesión asignada. `athletes` solo si quien consulta es coach (la API no los da a los atletas). En resistencia
 * (`discipline` ≠ strength) añade `discipline`, `estimate` (resumen), `lines` y, por atleta, rpe/comment/completedAt; el
 * atleta recibe lo suyo en `mine` (`own`). La salida de fuerza no cambia.
 */
export function toAssignmentView(
  s: SessionRow,
  opts: { includeAthletes: boolean; own?: { rpe?: number | null; comment?: string | null; completedAt?: Date | string | null } },
) {
  const endurance = s.discipline !== undefined && s.discipline !== "strength"
  return {
    sessionId: s.id,
    routineId: s.routineId,
    routineName: s.routineName,
    scheduledDate: s.scheduledDate,
    kind: s.kind ?? null,
    position: s.position ?? 0,
    scheduledTime: s.scheduledTime ?? null,
    startedAt: iso(s.startedAt),
    status: s.status,
    planAssignmentId: s.planAssignmentId ?? null,
    ...(endurance && {
      discipline: s.discipline,
      estimate: s.estimate ? summarizeEstimate(s.estimate) : null,
      lines: s.lines ?? null,
    }),
    ...(opts.includeAthletes && {
      athletes: s.athletes.map((a) => ({ athleteId: a.userId, name: a.name, status: a.status, ...(endurance && closing(a)) })),
    }),
    ...(endurance && opts.own && { mine: closing(opts.own) }),
  }
}
