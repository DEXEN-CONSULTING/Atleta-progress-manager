// Anillos del calendario por atleta (SVG, decorativos: el texto accesible va en el botón que los contiene).
// `SegmentRing`: un arco por entrenamiento del día (color = disciplina, relleno = estado). `WeekRing`: doble anillo de la
// semana (exterior cumplimiento, interior volumen).

import { DISCIPLINE_VAR } from "@/components/coach-ui/logic"
import { arcPath, ringSegments, type RingSegment, type ZoomSession } from "./zoom-logic"

const tint = (color: string) => `color-mix(in srgb, ${color} 9%, #fff)`

function Shape({ seg, cx, r, a0, a1, ...rest }: { seg: RingSegment; cx: number; r: number; a0: number; a1: number } & React.SVGProps<SVGPathElement>) {
  // Un solo entrenamiento: círculo completo (un arco de 360° no se dibuja)
  if (seg.full && a1 - a0 > 6) return <circle cx={cx} cy={cx} r={r} fill="none" {...(rest as React.SVGProps<SVGCircleElement>)} />
  return <path d={arcPath(cx, cx, r, a0, a1)} fill="none" {...rest} />
}

function Segment({ seg, cx, r, sw }: { seg: RingSegment; cx: number; r: number; sw: number }) {
  const color = DISCIPLINE_VAR[seg.discipline]
  const inner = Math.max(1, sw - 3.2)
  const base = { seg, cx, r, a0: seg.start, a1: seg.end }
  const thick = { strokeWidth: sw, strokeLinecap: "round" as const }
  switch (seg.fill) {
    case "done":
      return <Shape {...base} {...thick} style={{ stroke: color }} />
    case "pending":
      return <><Shape {...base} {...thick} style={{ stroke: color }} /><Shape {...base} strokeWidth={inner} strokeLinecap="round" style={{ stroke: tint(color) }} /></>
    case "partial":
      // Contorno con la primera mitad rellena
      return (
        <>
          <Shape {...base} {...thick} style={{ stroke: color }} />
          <Shape {...base} strokeWidth={inner} strokeLinecap="round" style={{ stroke: tint(color) }} />
          <Shape {...base} a1={seg.start + (seg.end - seg.start) / 2} {...thick} style={{ stroke: color }} />
        </>
      )
    case "missed":
      // No hecha (pasó el día sin registro): contorno rojo continuo, sin el color de la disciplina: pide atención
      return <><Shape {...base} {...thick} style={{ stroke: "var(--zm-missed)" }} /><Shape {...base} strokeWidth={inner} strokeLinecap="round" style={{ stroke: "var(--zm-missed-in)" }} /></>
    case "skipped":
      // Saltada (el atleta la saltó o abandonó en la app): punteado en el color de la disciplina, atenuado
      return <Shape {...base} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`0.01 ${(sw * 0.95).toFixed(2)}`} style={{ stroke: color, strokeOpacity: 0.6 }} />
  }
}

/** Anillo segmentado de un día. Sin entrenamientos: círculo punteado. */
export function SegmentRing({ sessions, size, stroke }: { sessions: readonly ZoomSession[]; size: number; stroke: number }) {
  const c = size / 2
  const r = c - stroke / 2 - 1
  const segs = ringSegments(sessions, r, stroke)
  return (
    <svg className="zm-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false">
      {segs.length === 0 && <circle cx={c} cy={c} r={r} fill="none" strokeWidth={1.5} strokeDasharray="3 4" style={{ stroke: "var(--cu-line)" }} />}
      {segs.map((seg) => <Segment key={seg.sessionId} seg={seg} cx={c} r={r} sw={stroke} />)}
    </svg>
  )
}

/** Doble anillo de una semana: exterior = cumplimiento (verde), interior = volumen hecho / planificado (acento). */
export function WeekRing({ outer, inner, size }: { outer: number; inner: number; size: number }) {
  const c = size / 2
  const sw = Math.max(3, Math.round(size * 0.12))
  const r1 = c - sw / 2 - 1
  const r2 = r1 - sw - 1.5
  const arc = (r: number, p: number, color: string) => {
    if (p <= 0) return null
    const L = 2 * Math.PI * r
    return <circle cx={c} cy={c} r={r} fill="none" strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${(L * p).toFixed(2)} ${L.toFixed(2)}`} style={{ stroke: color }} />
  }
  return (
    <svg className="zm-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false">
      <g transform={`rotate(-90 ${c} ${c})`}>
        <circle cx={c} cy={c} r={r1} fill="none" strokeWidth={sw} style={{ stroke: "var(--zm-track-good)" }} />
        {arc(r1, outer, "var(--cu-good)")}
        {r2 > sw / 2 && <circle cx={c} cy={c} r={r2} fill="none" strokeWidth={sw} style={{ stroke: "var(--zm-track-vol)" }} />}
        {r2 > sw / 2 && arc(r2, inner, "var(--cu-accent)")}
      </g>
    </svg>
  )
}
