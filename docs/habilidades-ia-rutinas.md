# Habilidades de edición de rutinas (conector MCP)

Registro único y revisable de las **habilidades** (skills) con las que el conector MCP edita rutinas. El código vive en `apps/api/src/services/ai-routine-editor/` (registro en `skills.ts`); este documento es la fuente de verdad para gestionarlas y hay una prueba (`registry-doc.test.ts`) que falla si el registro y las tablas se desalinean.

> **Última revisión:** 2026-12-09.
> **Contexto:** hasta noviembre de 2026 las habilidades también las usaba un editor con IA interno en la web (OpenAI, flags `ai_generator` y `ai_routine_tweaks`). Se retiró porque el conector MCP lo sustituye por completo: el modelo es el del cliente (Claude, ChatGPT…) y no hay LLM interno. Estado del conector en [mcp.md](mcp.md) y [funcionalidades.md](funcionalidades.md).

## 1. Propósito y principios

Cada habilidad es una operación acotada sobre el contenido de una rutina que el cliente MCP puede invocar como herramienta.

1. **Una habilidad = una operación bien acotada.** Entrada validada (zod), salida compacta, sin efectos ocultos.
2. **Determinista.** Subir dificultad o ajustar descansos son reglas con límites, no una decisión de un modelo. La elección (qué ejercicio, cuánto) la hace el cliente MCP, que ya es un modelo.
3. **Independiente del proveedor.** Las definiciones no usan tipos de ningún proveedor de IA; `adapters/mcp.ts` las convierte en herramientas MCP. Otro adaptador (REST) podría usar el mismo registro.
4. **Poco contexto, poco costo.** Los resultados son un resumen del cambio, nunca la rutina completa.

Vocabulario de las tablas:

| Campo | Valores |
|---|---|
| Ejecución | **Determinista** (código, sin LLM) |
| Alcance | **Lectura** (no toca nada), **Borrador** (cambia solo el contenido que se le pasa; en MCP el conector lo guarda), **Guardado** (escribe en base de datos) |
| Riesgo | Bajo / Medio / Alto: daño posible si la habilidad se equivoca o se abusa |
| Estado | **Disponible** o **Planeada** (solo diseñada; sin código ejecutable) |
| MCP | **Sí** (apta tal cual), **No**, **Pendiente** (por decidir) |

## 2. Cómo agregar, modificar o retirar una habilidad

**Agregar**
1. Define la habilidad con `defineSkill` en `skills-basic.ts` (atómicas) o `skills-compound.ts` (compuestas): id en `snake_case`, `inputSchema` (zod), `parameters` (JSON Schema), `run` y metadatos (categoría, alcance, riesgo, MCP, fecha de revisión).
2. Escribe pruebas de la habilidad.
3. Agrega o actualiza su fila aquí (mismos id, ejecución, estado y MCP que el código) y actualiza la fecha de revisión.
4. Si cambia lo que ve el usuario, actualiza [funcionalidades.md](funcionalidades.md) y [mcp.md](mcp.md).

**Modificar:** cambia código y fila a la vez (entradas, salidas, riesgo, notas) y sube la fecha de revisión.

**Retirar:** quítala del registro, bórrala de las tablas (o déjala como Planeada si se reanudará) y anótalo en el registro de decisiones (§5).

**Pasar de planeada a disponible:** mueve la definición al archivo correspondiente, cambia `status` a `available` y actualiza la tabla en el mismo commit.

## 4. Catálogo de habilidades

### Consulta

| Id | Nombre | Descripción | Ejecución | Alcance | Entradas | Salidas | Riesgo | Estado | MCP | Revisión | Notas |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `routine_summary` | Resumen de la rutina | Describe la rutina: duración estimada, zonas, patrones y carga total. | Determinista | Lectura | — | — | Bajo | Planeada | Sí | 2026-10-06 |  |

### Catálogo

| Id | Nombre | Descripción | Ejecución | Alcance | Entradas | Salidas | Riesgo | Estado | MCP | Revisión | Notas |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `search_exercises` | Buscar ejercicios | Busca ejercicios en el catálogo disponible para el equipo (la mayoría de los nombres están en inglés: prefiere filtrar por movementPattern o bodyZone, y si usas query que sea una o dos palabras en inglés). Devuelve hasta 12 resultados; excluye lo que el mensaje pidió evitar. | Determinista | Lectura | `query?`, `movementPattern?`, `bodyZone?`, `difficulty?`, `warmupOnly?` | ≤ 12 ejercicios `{id, name, patterns, equipment, contraindications}` sin los excluidos por `avoid` | Bajo | Disponible | Sí | 2026-10-06 | Aplica `avoid` (nombre o equipamiento, sin acentos ni mayúsculas) antes de registrar ids válidos. |
| `find_alternatives` | Buscar alternativas | Devuelve hasta 8 ejercicios equivalentes a uno de la rutina (mismo patrón de movimiento y músculo primario, dificultad no mayor, equipo permitido), ordenados del mejor al peor, sin reemplazar nada. | Determinista | Lectura | `itemId` | ≤ 8 candidatos `{id, name, pattern, muscles, equipment, difficulty}` | Bajo | Disponible | Sí | 2026-10-06 | Consulta el catálogo por metadatos, no por nombre (el catálogo está en inglés). Excluye lo ya presente en la rutina y lo evitado (`avoid`, con equivalentes español→inglés y «sin equipo»); un hold isométrico o un salto solo sustituye a uno de su misma naturaleza; prioriza la misma familia de ejercicio (remo con remo); con «más fácil» exige menor dificultad; descarta ejercicios que cargan una molestia dicha en el mensaje (rodilla, lumbar, hombro, muñeca, codo, tobillo); registra los ids devueltos como válidos. Lo ejecuta el servidor antes del modelo en `replace_with_alternative`. |

### Retiradas

| Habilidad | Retirada | Motivo |
|---|---|---|
| `propose_new_exercise` | 2026-10-06 | Ninguna IA escribe en el catálogo de ejercicios. Los ejercicios creados quedaban vacíos (sin músculos, equipo ni dificultad), eludían `avoid` (H-02), no se podían validar y ensuciaban el catálogo del equipo aunque se rechazara la propuesta. Si no hay alternativa, el tweak lo dice y no cambia nada; el generador (`routines.generateWithAI`) usa solo ejercicios del catálogo. El conector MCP conserva el alta como herramienta propia, `create_exercise` (la dirige el coach, no la IA interna; `services/exercise-create.ts`). |

### Edición básica

| Id | Nombre | Descripción | Ejecución | Alcance | Entradas | Salidas | Riesgo | Estado | MCP | Revisión | Notas |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `replace_exercise` | Reemplazar ejercicio | Cambia el ejercicio de un ítem por otro (id obtenido con search_exercises). Conserva series, descanso, tempo y objetivo salvo que envíes sets. | Determinista | Borrador | `itemId`, `newExerciseId`, `keepSets?`, `sets?`, `notes?` | Resumen del cambio; `RoutineChange` | Bajo | Disponible | Sí | 2026-10-06 | El ítem conserva su id; conserva sus notas (el guardián descarta `notes` que el entrenador no pidió). Exige un exerciseId devuelto por el catálogo en el mismo tweak. |
| `add_exercise` | Agregar ejercicio | Agrega un ejercicio (id obtenido con search_exercises) al nivel superior o dentro de un bloque. | Determinista | Borrador | `exerciseId`, `sets`, `blockId?`, `position?`, `goal?`, `restSeconds?`, `tempo?`, `notes?`, `perSide?` | Resumen del cambio; `RoutineChange` | Bajo | Disponible | Sí | 2026-10-08 | Máximo 20 ítems por rutina y 10 ejercicios por bloque. Rechaza un ejercicio que ya está en la rutina salvo que el mensaje pida repetirlo. |
| `remove_item` | Quitar ejercicio o bloque | Elimina un ejercicio o un bloque completo. No se puede vaciar un bloque quitando su único ejercicio: elimina el bloque. | Determinista | Borrador | `itemId` | Resumen del cambio; `RoutineChange` | Medio | Disponible | Sí | 2026-10-06 |  |
| `move_item` | Mover ejercicio o bloque | Mueve un ejercicio o bloque a otra posición (0 = primero), opcionalmente a otro bloque. Los bloques solo van en el nivel superior. | Determinista | Borrador | `itemId`, `toPosition`, `toBlockId?` | Resumen del cambio; `RoutineChange` | Bajo | Disponible | Sí | 2026-10-06 |  |
| `update_sets` | Cambiar series | Reemplaza TODAS las series de un ejercicio (repeticiones, tiempo, carga). | Determinista | Borrador | `itemId`, `sets` | Resumen del cambio; `RoutineChange` | Bajo | Disponible | Sí | 2026-10-06 | `fixed_kg` solo si el mensaje trae pesos; `percent_rm` solo con RM registrados (hoy siempre bloqueado: no hay `context`). |
| `update_item_fields` | Cambiar campos del ejercicio | Cambia tempo, descanso, objetivo, notas o "por cada lado" (perSide) de un ejercicio. null borra el campo; omitirlo lo deja igual. | Determinista | Borrador | `itemId`, `tempo?`, `restSeconds?`, `goal?`, `notes?`, `perSide?` | Resumen del cambio; `RoutineChange` | Bajo | Disponible | Sí | 2026-10-08 |  |
| `update_block` | Cambiar bloque | Cambia rondas, nombre o descanso entre rondas de un bloque. null borra el campo; omitirlo lo deja igual. | Determinista | Borrador | `itemId`, `rounds?`, `name?`, `restBetweenRoundsSeconds?` | Resumen del cambio; `RoutineChange` | Bajo | Disponible | Sí | 2026-10-06 |  |
| `duplicate_item` | Duplicar ejercicio o bloque | Copia un ítem con ids nuevos justo debajo. | Determinista | Borrador | — | — | Bajo | Planeada | Sí | 2026-10-06 |  |
| `group_into_block` | Agrupar en bloque | Junta ejercicios sueltos en un circuito o superserie. | Determinista | Borrador | — | — | Bajo | Planeada | Sí | 2026-10-06 |  |
| `split_block` | Separar bloque | Saca los ejercicios de un bloque al nivel superior. | Determinista | Borrador | — | — | Bajo | Planeada | Sí | 2026-10-06 |  |

### Intenciones compuestas

| Id | Nombre | Descripción | Ejecución | Alcance | Entradas | Salidas | Riesgo | Estado | MCP | Revisión | Notas |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `adjust_difficulty` | Subir o bajar la dificultad | Hace la rutina (o los ítems indicados) un poco más difícil o más fácil moviendo UNA sola palanca en pasos pequeños: intensidad (RPE ±1, % RM ±5), volumen (±1 serie o ronda) o descanso (±15 s). | Determinista | Borrador | `direction` (up/down), `knob?`, `targetItemIds?` | Cambios por ítem y mensaje ("Subí la intensidad en 3 ítems.") | Bajo | Disponible | Sí | 2026-10-06 | Sin palanca explícita elige la primera con margen: intensidad, volumen, descanso. Nunca agrega, quita ni reemplaza ejercicios ni inventa pesos (`fixed_kg` no se toca). Límites: RPE 5–9 (máx. 2 ejercicios en RPE ≥ 9), % RM 40–95, series 2–6, rondas 2–8, descanso 15–600 s. |
| `adjust_rest` | Ajustar descansos | Sube o baja en 15 s los descansos existentes, o los fija en un valor exacto (p. ej. "baja el descanso del press a 90 s"), en toda la rutina o en los ítems indicados. | Determinista | Borrador | `direction?` o `seconds?`, `targetItemIds?` | Cambios por ítem y mensaje | Bajo | Disponible | Sí | 2026-10-06 | Con `seconds` fija el descanso de los ejercicios indicados (y de bloques ya con descanso entre rondas); con dirección solo mueve descansos que ya existen. Rango 15–600 s. |
| `fit_to_duration` | Ajustar a una duración | Recorta o amplía descansos y series para acercarse a N minutos. | Determinista | Borrador | — | — | Bajo | Planeada | Pendiente | 2026-10-06 | Falta un estimador de duración compartido (≈40 s por serie). |
| `scale_volume` | Escalar volumen | Multiplica series o rondas por un factor acotado. | Determinista | Borrador | — | — | Bajo | Planeada | Pendiente | 2026-10-06 | Hoy cubierto en parte por `adjust_difficulty` con palanca de volumen (±1). |
| `convert_rpe_to_percent_rm` | Convertir RPE a % RM | Cambia cargas RPE a % RM cuando hay RM registrados. | Determinista | Borrador | — | — | Bajo | Planeada | Sí | 2026-10-06 | Depende de RM por atleta ([rm-atleta.md](rm-atleta.md)). |

### Cuenta

| Id | Nombre | Descripción | Ejecución | Alcance | Entradas | Salidas | Riesgo | Estado | MCP | Revisión | Notas |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `read_athlete_progress` | Leer progreso de un atleta | Lee RM, marcas y avance de un atleta. | Determinista | Lectura | — | — | Medio | Planeada | Sí | 2026-10-06 | Depende del flag `progress`. |

Crear, duplicar, renombrar y listar rutinas o atletas ya no figuran aquí: no operan sobre el contenido de una rutina, así que son herramientas del conector MCP (`create_routine`, `duplicate_routine`, `update_routine`, `list_routines`, `list_athletes`; ver [mcp.md](mcp.md)) y no habilidades del editor.

## 3. Conector MCP

El conector MCP ([mcp.md](mcp.md)) es el único cliente del registro: `adapters/mcp.ts` (`mcpSkillTools()`) genera una herramienta por cada habilidad con MCP **Sí**, ejecutable (`isRunnable`) y de categoría edición o compuesta, y `apps/api/src/mcp/tools/skills.ts` la registra. Las de catálogo se exponen aparte: `search_exercises` en `mcp/tools/catalog.ts` y `find_alternatives` en `mcp/tools/skills.ts`.

- **Misma definición.** Nombre = id de la habilidad, misma descripción y el mismo zod: el JSON Schema publicado sale del objeto (atravesando `refine`) y la validación usa el schema completo, así `adjust_rest` sigue exigiendo dirección o segundos (`INVALID_INPUT`).
- **No anida un bucle LLM.** Para sustituir un ejercicio el cliente compone `find_alternatives` + `replace_exercise`.
- **Sobre la rutina guardada.** Cada llamada lee la rutina (`routines.get`), ejecuta la habilidad con `createRuntime` (el `SkillRuntime` de `runtime.ts`) y guarda con `routines.updateContent`. Una compuesta sin margen no escribe (`saved: false`).
- **El coach dirige.** Se admiten `percent_rm` y `fixed_kg` (`allowPercentRm` / `allowFixedKg` en `true`), `add_exercise` puede repetir un ejercicio ya presente (`allowRepeatExercises`, como `edit_routine`), y los `exerciseId` del input se precargan como conocidos (`knownExerciseIds`) tras comprobar que son visibles para el equipo.
- **Concurrencia optimista.** `expectedUpdatedAt` opcional: si no coincide con la rutina, `CONFLICT` antes de editar; sin él se usa el `updatedAt` recién leído, y `updateContent` lo comprueba otra vez con la fila bloqueada (`SELECT … FOR UPDATE`).
- **Permisos.** Autenticación por usuario (token OAuth o personal), scope `atleta:write` y las mismas reglas de rol (`assertCoach`) que la web.
- **Salidas compactas:** `{routineId, updatedAt, saved, result, message?, changes[{type, itemId, summary}]}`, nunca la rutina completa.

## 4. Registro de decisiones

| Fecha | Decisión |
|---|---|
| 2026-10-06 | Se retira `propose_new_exercise`: ninguna IA escribe en el catálogo por su cuenta. `find_alternatives` entrega candidatos por patrón/músculo/dificultad/equipo. |
| 2026-10-24 | Las habilidades con MCP "Sí" de edición y compuestas se exponen como herramientas generadas del registro (`adapters/mcp.ts`), sobre la rutina guardada y con concurrencia optimista. |
| 2026-10-24 | `create_routine`, `duplicate_routine`, `rename_routine`, `list_routines` y `list_athletes` salen del registro: son herramientas MCP. |
| 2026-10-25 | El alta de ejercicios queda solo como herramienta MCP `create_exercise` (`services/exercise-create.ts`, comparación de nombre literal, 10 por hora). |
| 2026-12-09 | Se retira el generador y el editor con IA interno (OpenAI) y los flags `ai_generator` y `ai_routine_tweaks`: el conector MCP los sustituye. Se eliminan el enrutador de intenciones, el agente, el guardián de alcance, la habilidad dirigida por LLM `replace_with_alternative` y las planeadas que requerían un LLM interno (`review_against_constraints`, `answer_question`, `apply_equipment_constraint`, `apply_limitation`, `create_variant`, `generate_routine`). Las habilidades pasan a Disponible (sin flag). |

**Preguntas abiertas**

- `fit_to_duration`: ¿dónde vive el estimador de duración (hoy ≈ 40 s por serie, en ningún módulo desde el retiro del editor web)?
- ¿`adjust_difficulty` debe diferenciar rutinas de evaluación o ejercicios de calentamiento/recuperación? Hoy los trata igual.
- ¿Dónde viven las restricciones persistentes (lesiones, equipo disponible) si se quieren? Hoy las compone el cliente MCP.
