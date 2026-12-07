// Textos de entrenamientos de fuerza (series, carga, descanso, fechas). Lógica pura, sin React.

import type { RoutineSet } from "@atleta/db/schema"

export const GOAL_LABEL: Record<string, string> = {
  strength: "Fuerza",
  hypertrophy: "Hipertrofia",
  endurance: "Resistencia",
  power: "Potencia",
  cardio: "Cardio",
  recovery: "Recuperación",
}

/** "Sentadilla trasera" a partir de "sentadilla trasera" (los nombres se guardan en minúsculas). */
export const sentence = (s: string | null | undefined): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "")

/** Segundos como "45 s", "1 min", "1 min 30 s". */
export function secondsText(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return ""
  const s = Math.round(sec)
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  const r = s % 60
  return r === 0 ? `${m} min` : `${m} min ${r} s`
}

/** Carga de una serie: "RPE 8", "80 % RM", "60 lbs" o "" (peso corporal). */
export function loadText(set: Pick<RoutineSet, "loadType" | "loadValue">): string {
  if (!set.loadType || set.loadValue == null) return ""
  if (set.loadType === "rpe") return `RPE ${set.loadValue}`
  if (set.loadType === "percent_rm") return `${set.loadValue} % RM`
  return `${set.loadValue} lbs`
}

/** Esfuerzo de una serie: "10 reps", "30 s", "libre". */
export function effortText(set: Pick<RoutineSet, "setType" | "targetReps" | "targetDurationSeconds">, perSide = false): string {
  const side = perSide ? " por lado" : ""
  if (set.setType === "time") return set.targetDurationSeconds ? `${secondsText(set.targetDurationSeconds)}${side}` : "tiempo libre"
  return set.targetReps ? `${set.targetReps} reps${side}` : `reps libres${side}`
}

/** Una serie completa: "10 reps · RPE 8". */
export function setText(set: RoutineSet, perSide = false): string {
  return [effortText(set, perSide), loadText(set)].filter(Boolean).join(" · ")
}

/**
 * Resumen de las series de un ejercicio: "3 × 10 reps · RPE 8" si todas son iguales; si no, "4 series".
 */
export function setsLine(sets: RoutineSet[], perSide = false): string {
  const n = sets.length
  if (n === 0) return "Sin series"
  const texts = sets.map((s) => setText(s, perSide))
  if (texts.every((t) => t === texts[0])) return `${n} × ${texts[0]}`
  return `${n} series`
}

/** Fecha YYYY-MM-DD como "jueves 5 de diciembre". */
export function longDate(iso: string | null | undefined): string {
  if (!iso) return ""
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })
}

/** "Hoy", "Mañana", "Ayer" o la fecha larga. */
export function relativeDay(iso: string | null | undefined, today: string): string {
  if (!iso) return ""
  const day = iso.slice(0, 10)
  const t = new Date(`${today}T12:00:00Z`).getTime()
  const d = new Date(`${day}T12:00:00Z`).getTime()
  const diff = Math.round((d - t) / 86_400_000)
  if (diff === 0) return "Hoy"
  if (diff === 1) return "Mañana"
  if (diff === -1) return "Ayer"
  return sentence(longDate(day))
}

/** Fecha local (YYYY-MM-DD) del navegador. */
export function localToday(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

/** Iniciales para el avatar: "Ana López" → "AL". */
export const initials = (name: string): string =>
  name.trim().split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase() || "?"

/** Solo rutas internas (`/…`, nunca `//host` ni esquemas): evita redirecciones abiertas con `?from=`. */
export function safeInternalPath(raw: string | null | undefined): string | null {
  if (!raw) return null
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return null
  return raw
}
