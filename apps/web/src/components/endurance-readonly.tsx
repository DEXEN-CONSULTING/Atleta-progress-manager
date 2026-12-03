import { DISCIPLINE_COLORS, disciplineLabel, environmentLabel, formatEstimateInline, intensitySegments, zoneColor, type Discipline } from "@/lib/endurance-format"
import type { EnduranceEstimate } from "@atleta/endurance"

type Estimate = {
  durationSeconds?: number | null
  distanceMeters?: number | null
  estimated?: boolean | null
  byZone?: EnduranceEstimate["byZone"] | null
}

/** Barra apilada del tiempo por zona (Z1 a Zn), con la leyenda de las zonas que aparecen. */
export function IntensityBar({ byZone, className }: { byZone: Estimate["byZone"]; className?: string }) {
  const segments = intensitySegments(byZone)
  if (segments.length === 0) return null
  const label = segments.map((s) => `Z${s.zone} ${Math.round(s.fraction * 100)} %`).join(", ")
  return (
    <div className={className}>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`Intensidad por zona: ${label}`}>
        {segments.map((s) => (
          <div key={s.zone} style={{ width: `${s.fraction * 100}%`, backgroundColor: zoneColor(s.zone) }} />
        ))}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
        {segments.map((s) => (
          <li key={s.zone} className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: zoneColor(s.zone) }} />
            Z{s.zone} {Math.round(s.fraction * 100)} %
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Ficha de solo lectura de un entrenamiento o sesión de resistencia (swim|bike|run): encabezado con la disciplina
 * (color), el ambiente y "≈ duración · distancia"; barra de intensidad por zona y los pasos (`lines`).
 * Se usa igual en plantillas, asignados del coach y la sesión del atleta; la web no la edita ni la ejecuta.
 */
export function EnduranceReadOnly({
  name, discipline, lines, estimate, environment, note, className,
}: {
  name?: string
  discipline: string | null | undefined
  lines?: string[] | null
  estimate?: Estimate | null
  environment?: string | null
  note?: string
  className?: string
}) {
  const summary = formatEstimateInline(estimate)
  const env = environmentLabel(environment, discipline)
  const color = DISCIPLINE_COLORS[(discipline ?? "strength") as Discipline] ?? DISCIPLINE_COLORS.strength
  return (
    <div className={`rounded-xl border border-border bg-card/60 overflow-hidden ${className ?? ""}`}>
      <div className="h-1" style={{ backgroundColor: color }} />
      <div className="p-4 space-y-3">
        <div className="space-y-1">
          {name && <p className="font-semibold text-base break-words">{name}</p>}
          <div className="flex items-center gap-x-2 gap-y-1 flex-wrap text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
              {disciplineLabel(discipline)}
            </span>
            {env && <span>· {env}</span>}
            {summary && <span>· {summary}</span>}
          </div>
        </div>
        {estimate?.byZone && <IntensityBar byZone={estimate.byZone} />}
        {lines && lines.length > 0 && (
          <ol className="text-sm space-y-1 divide-y divide-border/60">
            {lines.map((l, i) => <li key={i} className="pt-1 first:pt-0">{l}</li>)}
          </ol>
        )}
        <p className="text-xs text-muted-foreground">
          {note ?? "Los entrenamientos de resistencia aún no se pueden editar ni ejecutar en la web."}
        </p>
      </div>
    </div>
  )
}
