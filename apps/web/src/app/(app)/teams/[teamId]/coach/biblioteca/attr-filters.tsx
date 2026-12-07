"use client"

// Filtros por atributos de plantilla en la Biblioteca (D59): deporte, distancia, nivel por disciplina y contenido.
// Mismos FilterSelect que el resto de la barra; solo se montan con el flag `endurance`.

import { FilterSelect } from "@/components/coach-ui"
import { distancesForSport, TEMPLATE_CONTENT_OPTIONS, TEMPLATE_LEVEL_OPTIONS, TEMPLATE_SPORT_OPTIONS, type TemplateContentTag, type TemplateLevel, type TemplateSport } from "@atleta/endurance"
import type { AttrFilters } from "./logic"

export function AttrFilterSelects({ value, onChange }: { value: AttrFilters; onChange: (patch: Partial<AttrFilters>) => void }) {
  const levels = TEMPLATE_LEVEL_OPTIONS.map((o) => ({ value: o.value, label: o.label }))
  return (
    <>
      <FilterSelect label="Deporte" value={value.sport} onChange={(v) => onChange({ sport: v as TemplateSport | null })} options={TEMPLATE_SPORT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} />
      <FilterSelect label="Distancia" value={value.distance} onChange={(v) => onChange({ distance: v })} options={distancesForSport(value.sport).map((o) => ({ value: o.value, label: o.label }))} />
      <FilterSelect label="Nivel natación" value={value.levelSwim} onChange={(v) => onChange({ levelSwim: v as TemplateLevel | null })} options={levels} />
      <FilterSelect label="Nivel bici" value={value.levelBike} onChange={(v) => onChange({ levelBike: v as TemplateLevel | null })} options={levels} />
      <FilterSelect label="Nivel carrera" value={value.levelRun} onChange={(v) => onChange({ levelRun: v as TemplateLevel | null })} options={levels} />
      <FilterSelect label="Contenido" value={value.content} onChange={(v) => onChange({ content: v as TemplateContentTag | null })} options={TEMPLATE_CONTENT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} />
    </>
  )
}
