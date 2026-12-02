// Ritmos por defecto por disciplina: se usan cuando un paso no trae ritmo explícito ni la zona del
// atleta lo da. Todo lo que dependa de ellos se marca como estimado (`estimated: true`).

/** Natación: 2:00 por 100 m. */
export const DEFAULT_SWIM_PACE_SECONDS_PER_100M = 120
/** Carrera: 6:00 por km. */
export const DEFAULT_RUN_PACE_SECONDS_PER_KM = 360
/** Ciclismo: 30 km/h, es decir 2:00 por km. */
export const DEFAULT_BIKE_PACE_SECONDS_PER_KM = 120

/** Segundos por metro por defecto, según la disciplina. */
export const DEFAULT_SECONDS_PER_METER = {
  swim: DEFAULT_SWIM_PACE_SECONDS_PER_100M / 100,
  run: DEFAULT_RUN_PACE_SECONDS_PER_KM / 1000,
  bike: DEFAULT_BIKE_PACE_SECONDS_PER_KM / 1000,
} as const
