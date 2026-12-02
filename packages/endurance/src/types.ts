// Tipos de entrada de las funciones puras. El contenido es `EnduranceContent` (@atleta/db/schema).

/**
 * Una zona del atleta (plan-fase-1 §3.4). Unidades: FC en lpm, potencia en W, ritmo en segundos
 * (por km en carrera y ciclismo, por 100 m en natación; `paceMin` es el más rápido) y RPE 1–10.
 */
export type AthleteZone = {
  zone: number
  hrMin?: number
  hrMax?: number
  paceMin?: number
  paceMax?: number
  powerMin?: number
  powerMax?: number
  rpeMin?: number
  rpeMax?: number
  label?: string
}

export type AthleteZones = AthleteZone[]
