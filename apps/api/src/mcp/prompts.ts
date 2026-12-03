// Prompts del servidor MCP: plantillas de flujo que el cliente ofrece al usuario. Cada una describe
// los pasos con las herramientas reales y recuerda confirmar antes de escribir. El prompt
// planificar_mesociclo lo registra el módulo de planes (tools/plans.ts). Los de resistencia (planificar_mesociclo_resistencia,
// revisar_semana, ajustar_siguiente_bloque) solo existen con el flag `endurance` (y `training_plans` los que escriben planes).

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { GetPromptResult } from "@modelcontextprotocol/sdk/types.js"
import { z } from "zod"
import { MAX_PLAN_WEEKS } from "../services/training-plan-input"
import type { McpToolContext } from "./types"

const userText = (text: string): GetPromptResult => ({ messages: [{ role: "user", content: { type: "text", text } }] })

const line = (label: string, value: string | undefined) => (value?.trim() ? `- ${label}: ${value.trim()}\n` : "")

const NO_INVENT = "No inventes ritmos, potencias ni FTP: sin zonas del atleta usa zona o RPE."

/**
 * Prompts de resistencia (P4d). `planificar_mesociclo_resistencia` y `ajustar_siguiente_bloque` terminan en
 * create_plan/update_plan/schedule_plan, así que exigen escritura y `training_plans`; `revisar_semana` solo lee.
 */
function registerEndurancePrompts(server: McpServer, ctx: McpToolContext): void {
  if (!ctx.features.has("endurance")) return
  const canRead = ctx.principal.scopes.has("atleta:read")
  const canWrite = ctx.principal.scopes.has("atleta:write")
  const canPlan = canRead && canWrite && ctx.features.has("training_plans")

  if (canPlan) {
    server.registerPrompt(
      "planificar_mesociclo_resistencia",
      {
        title: "Planificar mesociclo de resistencia",
        description: "Arma un mesociclo de natación, ciclismo y/o carrera con las zonas y el historial del atleta, muestra el volumen por zona y lo programa tras tu confirmación.",
        argsSchema: {
          atleta: z.string().describe("Atleta (nombre o athleteId de list_athletes); de él se leen zonas e historial"),
          disciplinas: z.string().describe("Disciplinas del plan: natación, ciclismo, carrera (y fuerza si se complementa)"),
          semanas: z.string().describe(`Número de semanas (1..${MAX_PLAN_WEEKS})`),
          objetivo: z.string().describe("Objetivo del bloque y, si hay, la competencia (modalidad, distancia, fecha)"),
          dias_por_semana: z.string().optional().describe("Días de entrenamiento por semana, p. ej. 5"),
          nivel: z.string().optional().describe("principiante, intermedio o avanzado"),
          fecha_inicio: z.string().optional().describe("YYYY-MM-DD"),
        },
      },
      (args) =>
        userText(
          `Quiero planificar un mesociclo de resistencia en Atleta.
${line("Atleta", args.atleta)}${line("Disciplinas", args.disciplinas)}${line("Semanas", args.semanas)}${line("Objetivo", args.objetivo)}${line("Días por semana", args.dias_por_semana)}${line("Nivel", args.nivel)}${line("Fecha de inicio", args.fecha_inicio)}
Sigue este flujo con las herramientas de Atleta:
1. whoami: equipo, fecha de hoy (UTC) y límites (limits.endurance). list_athletes si necesitas el athleteId.
2. Lee atleta://guia/resistencia (formato de las sesiones) y atleta://guia/periodizacion-resistencia (reglas por defecto).
3. get_athlete_zones del atleta en cada disciplina y get_athlete_history (4 semanas o más). ${NO_INVENT} Si faltan zonas, dímelo y propón guardarlas con set_athlete_zones solo con mis datos y mi confirmación.
4. Si no di la fecha de inicio, pregúntamela ahora (antes de estimar): la usarás igual en estimate_plan y en schedule_plan. Haz un borrador en texto: semanas (con su enfoque, incluida una de descarga si corresponde), días, disciplina, objetivo y duración de cada sesión. Pregúntame lo que falte en vez de suponerlo.
5. Valídalo con estimate_plan (draft con la misma forma que create_plan, athleteId del atleta, startDate = la fecha de inicio acordada) y muéstrame una tabla de minutos por zona por semana y disciplina. Ajusta el borrador si la progresión o la distribución de intensidad no cumplen la guía y avísame si estimated es true.
6. Espera mi confirmación. Solo entonces create_plan con las rutinas en routines[] (key, name, discipline, endurance) y los entrenamientos en workouts[]; usa weekMeta para nombrar las semanas.
7. schedule_plan con dryRun: true para el atleta y startDate = la misma fecha de inicio acordada que usaste en estimate_plan; muéstrame las fechas y lo omitido (skipped) y espera mi confirmación.
8. Solo si confirmo, schedule_plan sin dryRun.

Calendario: weekday ISO (1 = lunes … 7 = domingo); la semana 1 es la semana lunes–domingo que contiene la fecha de inicio. No guardes, asignes ni programes nada sin mi confirmación.`,
        ),
    )

    server.registerPrompt(
      "ajustar_siguiente_bloque",
      {
        title: "Ajustar el siguiente bloque",
        description: "Compara un plan de resistencia con lo que el atleta hizo y propone cambios en las semanas que faltan, que se guardan solo tras tu confirmación.",
        argsSchema: {
          atleta: z.string().describe("Atleta (nombre o athleteId de list_athletes)"),
          plan: z.string().describe("Plan (planId de list_plans o su nombre)"),
          indicaciones: z.string().optional().describe("Qué quieres lograr o cuidar en el siguiente bloque"),
        },
      },
      (args) =>
        userText(
          `Quiero ajustar el siguiente bloque de un plan de resistencia en Atleta.
${line("Atleta", args.atleta)}${line("Plan", args.plan)}${line("Indicaciones", args.indicaciones)}
Sigue este flujo con las herramientas de Atleta:
1. whoami (equipo y fecha de hoy). Identifica el plan con list_plans o get_plan (anota su updatedAt y qué asignaciones tiene) y al atleta con list_athletes.
2. Lee atleta://guia/periodizacion-resistencia y atleta://guia/resistencia.
3. get_athlete_history (4 a 8 semanas) y list_assignments del atleta en el periodo del plan: cumplimiento, volumen por zona programado contra completado, RPE, sRPE y comentarios.
4. estimate_plan con planId y athleteId para ver lo que falta del plan por semana, disciplina y zona.
5. Compara lo hecho con lo previsto y propón cambios concretos solo en las semanas que faltan (volumen, intensidad, descarga), explicando el porqué con los datos. ${NO_INVENT} Espera mi confirmación.
6. Con mi visto bueno: edit_endurance_routine para cambios puntuales de una sesión (ids de get_routine format "detail", expectedUpdatedAt), o update_plan (expectedUpdatedAt de get_plan; addWorkouts, removeWorkoutIds, replaceWorkouts, weekMeta). Si responde CONFLICT, vuelve a leer y reintenta.
7. Lo ya programado no cambia al editar el plan ni las rutinas. Si hace falta que llegue al atleta, propón cancel_plan_assignment con fromDate y schedule_plan con dryRun: true, y espera mi confirmación antes de ejecutar cada paso.
8. Resume lo que cambió según las respuestas (changes, lines).

No guardes, cancelas ni programes nada sin mi confirmación.`,
        ),
    )
  }

  if (canRead) {
    server.registerPrompt(
      "revisar_semana",
      {
        title: "Revisar la semana de un atleta",
        description: "Resume una semana de resistencia de un atleta (cumplimiento, volumen por zona, RPE y comentarios) y sugiere ajustes sin guardar nada.",
        argsSchema: {
          atleta: z.string().describe("Atleta (nombre o athleteId de list_athletes)"),
          semana: z.string().optional().describe("Cualquier fecha YYYY-MM-DD de la semana (lunes–domingo); por defecto la semana anterior a hoy"),
        },
      },
      (args) =>
        userText(
          `Revisa la semana ${args.semana ? `del ${args.semana}` : "anterior"} del atleta ${args.atleta} en Atleta.
Sigue este flujo con las herramientas de Atleta:
1. whoami (equipo y fecha de hoy, UTC); list_athletes si necesitas el athleteId.
2. get_athlete_history con weeks: 4 y endDate${args.semana ? ` = ${args.semana}` : " = hoy menos 7 días (whoami da la fecha de hoy)"}: la última semana es la revisada y las anteriores sirven de comparación.
3. list_assignments del atleta con from y to de esa semana, para ver cada sesión (lines, estimate, estado, RPE y comentario).
4. Resume en español, por disciplina y en total: cumplimiento y sesiones completadas, saltadas o vencidas; minutos y metros programados contra completados; volumen por zona (avisa si estimated es true); RPE y sRPE; y los comentarios del atleta. Compara con las semanas previas y marca alertas (cumplimiento bajo, RPE alto o creciente, dolor o fatiga en los comentarios).
5. Termina con ajustes sugeridos para la semana siguiente según atleta://guia/periodizacion-resistencia. ${NO_INVENT}
No modifiques nada: es solo una revisión. Si quiero aplicar los ajustes, hazlo después con mi confirmación.`,
        ),
    )
  }
}

/**
 * Prompt de temporada (T5.1): termina en create_season / create_event / schedule_test, así que exige lectura, escritura y `seasons`.
 */
function registerSeasonPrompts(server: McpServer, ctx: McpToolContext): void {
  if (!ctx.features.has("seasons")) return
  if (!ctx.principal.scopes.has("atleta:read") || !ctx.principal.scopes.has("atleta:write")) return

  server.registerPrompt(
    "periodizar_hacia_atras_desde_a",
    {
      title: "Periodizar hacia atrás desde la competencia A",
      description: "Arma la temporada de un atleta desde su competencia A hacia atrás (fases, otras competencias y tests) y la guarda tras tu confirmación.",
      argsSchema: {
        atleta: z.string().describe("Atleta (nombre o athleteId de list_athletes)"),
        competencia_a: z.string().describe("La competencia A: nombre, fecha, modalidad y distancia"),
        fecha_inicio: z.string().optional().describe("Inicio de la temporada YYYY-MM-DD; si falta se pregunta"),
        otras_competencias: z.string().optional().describe("Competencias B y C con su fecha"),
        indicaciones: z.string().optional().describe("Días y horas por semana, nivel, lesiones, restricciones"),
      },
    },
    (args) =>
      userText(
        `Quiero periodizar la temporada de un atleta en Atleta, hacia atrás desde su competencia A.
${line("Atleta", args.atleta)}${line("Competencia A", args.competencia_a)}${line("Inicio de la temporada", args.fecha_inicio)}${line("Otras competencias", args.otras_competencias)}${line("Indicaciones", args.indicaciones)}
Sigue este flujo con las herramientas de Atleta:
1. whoami (equipo y fecha de hoy, UTC) y list_athletes para el athleteId. list_seasons del atleta: si ya hay una temporada que cubra esas fechas, dímelo antes de crear otra.
2. Lee atleta://guia/periodizacion-temporada (una sola A, rampa de fases, tests) y atleta://guia/periodizacion-resistencia (progresión, descarga, taper). Parte de lo real con get_athlete_zones y get_athlete_history. ${NO_INVENT}
3. Si no di la fecha de inicio, pregúntamela. Confírmame cuál es la A y las demás competencias (B/C); no elijas la A por mí. Cuenta las semanas lunes–domingo entre el inicio y la A.
4. Propón en texto la tabla de fases hacia atrás desde la A (competition, specific, build, base y, si cabe, transition: kind, fechas, semanas y enfoque), la prioridad de cada competencia y los tests (tipo y fecha). Las reglas son orientativas: si algo no cabe, dime qué recortas. Espera mi confirmación.
5. Con mi visto bueno: create_season con phases (sin traslape y dentro de las fechas), luego create_event con assign para cada competencia (una sola A por temporada; si responde CONFLICT, cambia la prioridad de la actual antes) y schedule_test para cada test.
6. Resume lo creado (seasonId, fases, competencias con prioridad, tests). Si quiero planificar el mesociclo de una fase, hazlo después con planificar_mesociclo_resistencia.

No crees nada sin mi confirmación.`,
      ),
  )
}

export function registerPrompts(server: McpServer, ctx: McpToolContext): void {
  registerEndurancePrompts(server, ctx)
  registerSeasonPrompts(server, ctx)
  const canWrite = ctx.principal.scopes.has("atleta:write")
  const canRead = ctx.principal.scopes.has("atleta:read")

  if (canWrite && canRead) {
    server.registerPrompt(
      "crear_entrenamiento",
      {
        title: "Crear un entrenamiento",
        description: "Diseña una rutina con ejercicios del catálogo de Atleta y la guarda tras tu confirmación.",
        argsSchema: {
          objetivo: z.string().describe("Qué se busca: fuerza, hipertrofia, resistencia, movilidad…"),
          duracion_minutos: z.string().optional().describe("Duración aproximada en minutos"),
          nivel: z.string().optional().describe("principiante, intermedio o avanzado"),
          equipamiento: z.string().optional().describe("Equipo disponible (o \"peso corporal\")"),
        },
      },
      (args) =>
        userText(
          `Quiero crear un entrenamiento en Atleta.\n${line("Objetivo", args.objetivo)}${line("Duración (min)", args.duracion_minutos)}${line("Nivel", args.nivel)}${line("Equipamiento", args.equipamiento)}
Pasos:
1. Llama a whoami para conocer mi equipo, la fecha de hoy y los límites.
2. Lee el resource atleta://guia/contenido-rutina (formato) y atleta://guia/programacion (convenciones).
3. Elige ejercicios con search_exercises (usa avoid para el equipo que no tengo); usa solo ids devueltos.
4. Propón la rutina en texto (ejercicios, series, cargas en RPE salvo que te dé pesos, descansos) y espera mi confirmación.
5. Con mi visto bueno, guárdala con create_routine y dime su nombre. No la asignes a nadie salvo que te lo pida.`,
        ),
    )

    server.registerPrompt(
      "ajustar_entrenamiento",
      {
        title: "Ajustar un entrenamiento",
        description: "Modifica una rutina existente con cambios acotados y guardados con control de versión.",
        argsSchema: {
          routine_id: z.string().describe("Id de la rutina (list_routines)"),
          cambio: z.string().describe("Qué cambiar, p. ej. \"más difícil\", \"sin barra\", \"descansos de 90 s\""),
        },
      },
      (args) =>
        userText(
          `Quiero ajustar la rutina ${args.routine_id} de Atleta: ${args.cambio}
Pasos:
1. Léela con get_routine (anota su updatedAt y los ids de cada elemento).
2. Elige la herramienta más acotada: adjust_difficulty o adjust_rest para dificultad/descansos; replace_exercise (con search_exercises) para sustituir; update_sets, update_item_fields, update_block, move_item, remove_item o add_exercise para cambios puntuales; edit_routine para varios cambios juntos.
3. Explícame el cambio antes de guardarlo y espera mi confirmación.
4. Envía expectedUpdatedAt con el updatedAt que leíste. Si responde CONFLICT, vuelve a leerla y repite.
5. Resume lo que cambió según la respuesta (changes).`,
        ),
    )
  }

  if (canRead) {
    server.registerPrompt(
      "revisar_adherencia",
      {
        title: "Revisar adherencia",
        description: "Resume qué sesiones asignadas se completaron, están pendientes o se cancelaron.",
        argsSchema: {
          athlete_id: z.string().optional().describe("Atleta (list_athletes); omítelo para todo el equipo"),
          desde: z.string().optional().describe("Fecha inicial YYYY-MM-DD"),
        },
      },
      (args) =>
        userText(
          `Revisa la adherencia en Atleta${args.athlete_id ? ` del atleta ${args.athlete_id}` : " de mi equipo"}${args.desde ? ` desde ${args.desde}` : " en las últimas 4 semanas"}.
Pasos:
1. Llama a whoami (fecha de hoy y equipo) y, si hace falta, a list_athletes para los nombres.
2. Usa list_assignments con athleteId y from${args.desde ? "" : " (hoy menos 28 días)"}.
3. Resume por atleta: sesiones completadas, activas o pendientes, programadas a futuro y canceladas, y señala atrasos.
No modifiques nada: es solo una revisión.`,
        ),
    )
  }
}
