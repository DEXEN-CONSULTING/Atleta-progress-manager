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

/**
 * Opciones aditivas de `estimate` y `render` (D22): `ftp` es el FTP del atleta en W (`reference.ftp` de sus zonas
 * de ciclismo). Con él, `render` muestra `% FTP` también en W. `estimate` la acepta por simetría; hoy no cambia
 * el cálculo (el ritmo de ciclismo no depende de la potencia).
 */
export type RenderOptions = { ftp?: number }
