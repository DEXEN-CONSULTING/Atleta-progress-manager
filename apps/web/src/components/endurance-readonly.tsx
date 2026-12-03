import { disciplineLabel, formatEstimateInline } from "@/lib/endurance-format"

type Estimate = { durationSeconds?: number | null; distanceMeters?: number | null; estimated?: boolean | null }

/**
 * Placeholder neutro de solo lectura para rutinas y sesiones de resistencia (swim|bike|run).
 * La web aún no edita ni ejecuta resistencia; la ficha visual definitiva llegará con el diseño.
 */
export function EnduranceReadOnly({
  name, discipline, lines, estimate, note, className,
}: {
  name?: string
  discipline: string | null | undefined
  lines?: string[] | null
  estimate?: Estimate | null
  note?: string
  className?: string
}) {
  const summary = formatEstimateInline(estimate)
  return (
    <div className={`rounded-xl border border-border bg-card/60 p-4 space-y-2 ${className ?? ""}`}>
      <div className="flex items-baseline gap-2 flex-wrap">
        {name && <p className="font-medium text-sm break-words">{name}</p>}
        <span className="text-xs text-muted-foreground">{disciplineLabel(discipline)}</span>
        {summary && <span className="text-xs text-muted-foreground">{summary}</span>}
      </div>
      {lines && lines.length > 0 && (
        <ul className="text-xs space-y-0.5 list-disc pl-4">
          {lines.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        {note ?? "Los entrenamientos de resistencia aún no se pueden editar ni ejecutar en la web."}
      </p>
    </div>
  )
}
