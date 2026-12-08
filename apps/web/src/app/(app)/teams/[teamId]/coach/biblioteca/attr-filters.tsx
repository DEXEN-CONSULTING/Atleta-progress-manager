"use client"

// Facetas por atributos de plantilla en la Biblioteca (D59): deporte, distancia, nivel por disciplina y contenido.
// Se agregan al popover "+ Filtro" solo con el flag `endurance`. Nivel junta natación, bici y carrera en una sola faceta.

import { distancesForSport, TEMPLATE_CONTENT_OPTIONS, TEMPLATE_LEVEL_OPTIONS, TEMPLATE_SPORT_OPTIONS, type TemplateContentTag, type TemplateLevel, type TemplateSport } from "@atleta/endurance"
import type { Facet } from "./filter-bar"
import type { AttrFilters } from "./logic"

const opts = (list: readonly { value: string; label: string }[]) => list.map((o) => ({ value: o.value, label: o.label }))

export function attrFacets(value: AttrFilters, onChange: (patch: Partial<AttrFilters>) => void): Facet[] {
  return [
    { key: "sport", type: "single", label: "Deporte", value: value.sport, onChange: (v) => onChange({ sport: v as TemplateSport | null }), options: opts(TEMPLATE_SPORT_OPTIONS) },
    { key: "distance", type: "single", label: "Distancia", value: value.distance, onChange: (v) => onChange({ distance: v }), options: opts(distancesForSport(value.sport)) },
    {
      key: "level", type: "matrix", label: "Nivel", options: opts(TEMPLATE_LEVEL_OPTIONS),
      rows: [
        { key: "swim", label: "Natación", dot: "swim", value: value.levelSwim, onChange: (v) => onChange({ levelSwim: v as TemplateLevel | null }) },
        { key: "bike", label: "Bici", dot: "bike", value: value.levelBike, onChange: (v) => onChange({ levelBike: v as TemplateLevel | null }) },
        { key: "run", label: "Carrera", dot: "run", value: value.levelRun, onChange: (v) => onChange({ levelRun: v as TemplateLevel | null }) },
      ],
    },
    { key: "content", type: "single", label: "Contenido", value: value.content, onChange: (v) => onChange({ content: v as TemplateContentTag | null }), options: opts(TEMPLATE_CONTENT_OPTIONS) },
  ]
}
