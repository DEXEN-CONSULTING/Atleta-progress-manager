"use client"

// Tarjeta de resumen de fuerza (docs/diseno/editor-entrenamientos.md §3.2): duración estimada, ejercicios, series y
// barra de zonas del cuerpo. La usan el editor y la vista previa.

import { estimateMinutes } from "@/lib/ai-routine-diff"
import { zoneProfileFromContent, type BodyZone } from "@/lib/body-zones"
import type { RoutineContent } from "@atleta/db/schema"
import { useMemo } from "react"
import { ZONE_CHIP_LABEL } from "./catalog-logic"
import { setCount } from "./flow-logic"
import "./editor.css"

const TONES: Record<BodyZone, string> = { lower: "#7b3fc4", upper: "#a275dc", core: "#c9a8ee", full_body: "#56308f" }

export function StrengthSummary({ content, zoneOf }: { content: RoutineContent; zoneOf: (exerciseId: string) => BodyZone | null }) {
  const profile = useMemo(() => zoneProfileFromContent(content, zoneOf), [content, zoneOf])
  const minutes = estimateMinutes(content)
  const exerciseTotal = content.items.reduce((n, i) => n + (i.type === "exercise" ? 1 : i.exercises.length), 0)
  return (
    <section className="we-summary" aria-label="Resumen">
      <dl className="we-stats">
        <div><dt>Duración</dt><dd>{minutes ? `≈ ${minutes} min` : "—"}</dd></div>
        <div><dt>Ejercicios</dt><dd>{exerciseTotal}</dd></div>
        <div><dt>Series</dt><dd>{setCount(content) || "—"}</dd></div>
      </dl>
      {profile.shares.length > 0 && (
        <div className="we-zbar">
          <div className="we-zbar-bar" role="img" aria-label={`Zonas del cuerpo: ${profile.shares.map((s) => `${ZONE_CHIP_LABEL[s.zone]} ${Math.round(s.share * 100)} %`).join(", ")}`}>
            {profile.shares.map((s) => <i key={s.zone} style={{ flexGrow: s.share, background: TONES[s.zone] }} />)}
          </div>
          <p>{profile.shares.slice(0, 4).map((s) => `${ZONE_CHIP_LABEL[s.zone]} ${Math.round(s.share * 100)} %`).join(" · ")}</p>
        </div>
      )}
    </section>
  )
}
