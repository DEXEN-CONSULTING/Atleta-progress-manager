"use client"

// Edición de los atributos de plantilla (D59) en el panel de Propiedades del Constructor: deporte, distancia,
// nivel por disciplina y contenido. Catálogo en @atleta/endurance; el significado de niveles y de CA/DT está por
// confirmar con el cliente, así que se muestra el código.

import {
  distancesForSport,
  TEMPLATE_CONTENT_OPTIONS,
  TEMPLATE_LEVEL_OPTIONS,
  TEMPLATE_SPORT_OPTIONS,
  type TemplateAttributes,
  type TemplateContentTag,
  type TemplateLevel,
  type TemplateLevelDiscipline,
  type TemplateSport,
} from "@atleta/endurance"

const LEVEL_FIELDS: { key: TemplateLevelDiscipline; label: string }[] = [
  { key: "swim", label: "Nivel natación" },
  { key: "bike", label: "Nivel ciclismo" },
  { key: "run", label: "Nivel carrera" },
]

/** Payload de `attributes` para plans.update: todas las claves, así lo borrado también se guarda (null / []). */
export function attributesPayload(a: TemplateAttributes) {
  return { sport: a.sport, distance: a.distance, levels: { ...a.levels }, content: [...a.content] }
}

export const sameAttributes = (a: TemplateAttributes, b: TemplateAttributes): boolean =>
  a.sport === b.sport && a.distance === b.distance && a.levels.swim === b.levels.swim && a.levels.bike === b.levels.bike && a.levels.run === b.levels.run && a.content.join() === b.content.join()

export function AttributesFields({ value, onChange }: { value: TemplateAttributes; onChange: (next: TemplateAttributes) => void }) {
  const set = (patch: Partial<TemplateAttributes>) => onChange({ ...value, ...patch })
  // Un código guardado que ya no está en el catálogo se conserva como opción para no perderlo en silencio
  const distances = distancesForSport(value.sport)
  const extraDistance = value.distance && !distances.some((d) => d.value === value.distance) ? value.distance : null
  return (
    <fieldset className="cons-attrs">
      <legend>Atributos</legend>
      <label className="cons-field">
        <span>Deporte</span>
        <select value={value.sport ?? ""} onChange={(e) => set({ sport: (e.target.value || null) as TemplateSport | null })}>
          <option value="">Sin definir</option>
          {TEMPLATE_SPORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      <label className="cons-field">
        <span>Distancia</span>
        <select value={value.distance ?? ""} onChange={(e) => set({ distance: e.target.value || null })}>
          <option value="">Sin definir</option>
          {distances.map((o) => <option key={o.value} value={o.value}>{o.label === o.value ? o.label : `${o.value} · ${o.label}`}</option>)}
          {extraDistance && <option value={extraDistance}>{extraDistance}</option>}
        </select>
      </label>
      <div className="cons-attrs-levels">
        {LEVEL_FIELDS.map((f) => (
          <label key={f.key} className="cons-field">
            <span>{f.label}</span>
            <select value={value.levels[f.key] ?? ""} onChange={(e) => set({ levels: { ...value.levels, [f.key]: (e.target.value || null) as TemplateLevel | null } })}>
              <option value="">Sin definir</option>
              {TEMPLATE_LEVEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        ))}
      </div>
      <div className="cons-field">
        <span id="cons-attrs-content">Contenido</span>
        <div className="cons-attrs-tags" role="group" aria-labelledby="cons-attrs-content">
          {TEMPLATE_CONTENT_OPTIONS.map((o) => {
            const on = value.content.includes(o.value)
            return (
              <button key={o.value} type="button" aria-pressed={on} onClick={() => set({ content: (on ? value.content.filter((t) => t !== o.value) : [...value.content, o.value]) as TemplateContentTag[] })}>
                {o.label}
              </button>
            )
          })}
        </div>
      </div>
    </fieldset>
  )
}
