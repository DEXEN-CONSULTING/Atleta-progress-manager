// Iconos de disciplina en SVG (sin dependencias): nadar, bici, correr y fuerza. Los usan la biblioteca y la vista Eventos.

export function DisciplineIcon({ d, size = 28 }: { d: string; size?: number }) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const
  if (d === "swim") return <svg {...p}><path d="M2 17c2 0 2-1.5 5-1.5s3 1.5 5 1.5 3-1.5 5-1.5 2 1.5 5 1.5" /><path d="M2 21c2 0 2-1.5 5-1.5s3 1.5 5 1.5 3-1.5 5-1.5 2 1.5 5 1.5" /><circle cx="16" cy="6" r="2" /><path d="M7 13l4-4 3 2 2-1" /></svg>
  if (d === "bike") return <svg {...p}><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="M6 16l4-7h5l3 7M10 9l3 7M9 6h3" /></svg>
  if (d === "run") return <svg {...p}><circle cx="14" cy="5" r="2" /><path d="M10 21l2-5-3-3 2-4 4 2 3 1M9 9l-3 3" /></svg>
  return <svg {...p}><path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12" /></svg>
}

/** Bandera de meta: para los eventos sin deporte. Mismo trazo que los iconos de disciplina. */
export function EventFlagIcon({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 21V4" /><path d="M5 4h13l-3 4.5 3 4.5H5" />
    </svg>
  )
}
