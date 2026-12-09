// Habilidades planeadas: solo metadatos (sin entrada ni `run`). Existen en el registro para que el
// documento docs/habilidades-ia-rutinas.md y el código no se desalineen. Al implementar una, muévela
// a skills-basic.ts o skills-compound.ts y cambia su estado en el documento.

import type { AnySkill, McpFit, SkillCategory, SkillExecution, SkillRisk, SkillScope } from "./types"

const REVIEWED = "2026-10-06"

function planned(id: string, name: string, description: string, category: SkillCategory, extra: { execution?: SkillExecution; scope?: SkillScope; risk?: SkillRisk; mcp?: McpFit; notes?: string } = {}): AnySkill {
  return {
    id, name, description, category,
    execution: extra.execution ?? "deterministic",
    scope: extra.scope ?? "draft",
    status: "planned",
    risk: extra.risk ?? "low",
    mcp: extra.mcp ?? "pending",
    reviewedAt: REVIEWED,
    notes: extra.notes,
  }
}

export const PLANNED_SKILLS: AnySkill[] = [
  // Consulta
  planned("routine_summary", "Resumen de la rutina", "Describe la rutina: duración estimada, zonas, patrones y carga total.", "read", { scope: "read", mcp: "yes" }),
  // Edición básica
  planned("duplicate_item", "Duplicar ejercicio o bloque", "Copia un ítem con ids nuevos justo debajo.", "edit", { mcp: "yes" }),
  planned("group_into_block", "Agrupar en bloque", "Junta ejercicios sueltos en un circuito o superserie.", "edit", { mcp: "yes" }),
  planned("split_block", "Separar bloque", "Saca los ejercicios de un bloque al nivel superior.", "edit", { mcp: "yes" }),
  // Intenciones compuestas
  planned("fit_to_duration", "Ajustar a una duración", "Recorta o amplía descansos y series para acercarse a N minutos.", "compound", { notes: "Falta un estimador de duración compartido (≈40 s por serie)." }),
  planned("scale_volume", "Escalar volumen", "Multiplica series o rondas por un factor acotado.", "compound", { notes: "Hoy cubierto en parte por `adjust_difficulty` con palanca de volumen (±1)." }),
  planned("convert_rpe_to_percent_rm", "Convertir RPE a % RM", "Cambia cargas RPE a % RM cuando hay RM registrados.", "compound", { mcp: "yes", notes: "Depende de RM por atleta ([rm-atleta.md](rm-atleta.md))." }),
  // Cuenta. Crear, duplicar, renombrar y listar rutinas o atletas ya no son habilidades del editor:
  // son herramientas del conector MCP (create_routine, duplicate_routine, update_routine,
  // list_routines, list_athletes; ver docs/mcp.md).
  planned("read_athlete_progress", "Leer progreso de un atleta", "Lee RM, marcas y avance de un atleta.", "account", { scope: "read", mcp: "yes", risk: "medium", notes: "Depende del flag `progress`." }),
]
