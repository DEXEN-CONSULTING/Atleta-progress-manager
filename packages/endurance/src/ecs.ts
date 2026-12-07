// ECS (escala subjetiva de carga, 0–5) derivada del RPE 1–10 que registra el atleta (decisión 59): lineal, RPE ÷ 2
// con un decimal. Se muestra junto a los ECOs; no se guarda.
/** RPE 0–10 → ECS 0–5 (un decimal). `null` si no hay RPE o no es un número entre 0 y 10. */
export function ecsFromRpe(rpe: number | null | undefined): number | null {
  if (rpe === null || rpe === undefined || !Number.isFinite(rpe) || rpe < 0 || rpe > 10) return null
  return Math.round((rpe / 2) * 10) / 10
}
