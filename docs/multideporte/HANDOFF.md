# Handoff — Multideporte, fase 1

> Para retomar este trabajo en una sesión nueva. **Última actualización:** 2026-12-03 (P1–P4 completos; P5 hecho en código, pendiente el APK de testing; P6 parte A y B hechas).

## Dónde está todo

- **Rama:** `claude/affectionate-wright-kjej7k` (sale de `master`). Documentación y, desde 2026-12-02, el paquete P1 (modelo) implementado.
- **Documentos** (léelos en este orden):
  1. [decisiones.md](decisiones.md): 54 decisiones cerradas (D1–D54). No se vuelven a discutir salvo que el dueño lo pida.
  2. [plan-fase-1.md](plan-fase-1.md): el plan que se implementa (modelo, API, MCP, interfaz, paquetes P1–P7).
  3. [notacion.md](notacion.md): cómo se muestran las sesiones de natación, ciclismo y carrera.
  4. [aiym.md](aiym.md): análisis del sistema de referencia del cliente (contexto; ECOs, zonas, pantallas).
  5. [README.md](README.md): resumen y fases.
- **Notion:** página "App de entrenamiento" (notas y capturas de la demo; tienen datos personales y no van al repo).

## Contexto en tres líneas

Un cliente con un sistema de triatlón (AIYM) se interesó en Atleta, sobre todo en **planificar con IA vía el
conector MCP**. La fase 1 agrega sesiones de natación, ciclismo y carrera en pasos estructurados, zonas por
atleta, una vista simple en la app con "Marcar como terminado" (RPE + comentario) y herramientas MCP para que la
IA arme y ajuste mesociclos sobre los planes que ya existen. Fuerza y circuitos no cambian.

## Hecho: P1 — Modelo (2026-12-02)

- BD: enum `discipline` y columna en `routine` y `training_session` (default `strength`), migración `0008`.
  Tipos `EnduranceContent`/`EnduranceStep`/`EnduranceRepeat` en `@atleta/db/schema`. El tipo de la columna
  `content` sigue siendo v1 (ensancharlo rompía ~100 usos); se adapta en P3.
- API: `apps/api/src/services/endurance-content-schema.ts` (schema v2, `routineAnyContentSchema`,
  `assertDisciplineMatchesContent`, topes como constantes). Los consumidores v1 no se tocaron.
- Paquete `packages/endurance` (`@atleta/endurance`): `estimate` y `render` con zonas por parámetro y pruebas.
- Flag `endurance` registrado (aún no bloquea endpoints).
- Decisiones nuevas: D18–D21 en [decisiones.md](decisiones.md).

## Hecho: P2 — Zonas (2026-12-02)

- BD: tabla `athlete_zone_set` (append-only, único por equipo+atleta+disciplina+`effective_from`, CHECK sin fuerza), migración `0009` aditiva.
- API: `services/athlete-zones-schema.ts` (zod, 1..10 zonas), `services/athlete-zones.ts` (`getEffectiveZones`, `saveZoneSet`, `listZoneVersions`) y router `zones.*` (`get`, `list`, `set`, `template`), todo con el flag `endurance`.
- Paquete `@atleta/endurance`: `defaultZoneTemplate(discipline, reference, 8 | 7 | 5)` con porcentajes genéricos fijos.
- Prueba de integración `zones.itest.ts`, incluido pasar las zonas vigentes a `estimate` y `render`.
- Decisiones nuevas: D22–D26 en [decisiones.md](decisiones.md).

## Hecho: P3a — Rutinas y asignación (2026-12-02)

- `routines.*` acepta `discipline` y contenido `v1 | v2` (`routineAnyContentSchema`); `create` y `updateContent` validan que coincidan, la disciplina no cambia, `duplicate` copia disciplina y uuids nuevos (`cloneEnduranceContent`), `list` filtra por `discipline`. Todo exige el flag `endurance` para `discipline ≠ strength`.
- Salida: `toRoutineOutput` (`services/routine-output.ts`): `content` placeholder `{v:1,items:[]}` y campo `endurance` (D27). Guard `isEnduranceContent` y tipo `AnyRoutineContent` en `@atleta/db/schema`.
- Asignar: `sessions.create/createMany/createSequence` y `plans.schedule` copian `discipline` al `training_session` (bug corregido en `createAssignedSessions`) y guardan el snapshot v2; `duplicate_plan` copia la disciplina. El atleta sin flag no ve esas sesiones (D28).
- Sin romper: `share.createLink` rechaza resistencia (D30), `onboarding` solo mira fuerza, el MCP lista/lee rutinas v2 (con `discipline` e `itemCount` = pasos) y la edición fina da un error claro hasta P4.
- Prueba: `test/integration/endurance-routines.itest.ts` y `test/services/routine-output.test.ts`. Sin migración.
- Decisiones nuevas: D27–D31 en [decisiones.md](decisiones.md).

## Hecho: P3b — Lecturas con estimate y zonas (2026-12-02)

- `@atleta/endurance`: `estimate`/`render` aceptan un tercer parámetro opcional `{ ftp }` (`RenderOptions`); `render` muestra `75 % FTP (≈ 180 W)` (D22). En `estimate` se acepta por simetría y no cambia el cálculo.
- API: `services/endurance-view.ts` (`buildEnduranceView`, pura), `services/session-endurance.ts` (`enduranceViewsFor`: una consulta de zonas por lote) y `getZonesForDates`/`getZonesForAthletes`/`pickEffectiveZoneRow` en `athlete-zones.ts` (misma regla que `getEffectiveZones`). Fecha de las zonas = `scheduledDate ?? día UTC de startedAt`; equipo = el de la sesión (D24).
- `sessions.get/list/myList/myPending` devuelven `discipline`, `estimate` y `lines` (`null` en fuerza); `myCalendar` (`MyCalendarItem`) gana `discipline` y `estimate`. `get` acepta `athleteId?`; `list` ya tenía ese filtro. Ninguna lista devuelve `content`.
- `toSessionOutput`: `sessions.get/create/createMany/createSequence/activate/cancel` devuelven `content` placeholder y el v2 en `endurance` (D27, D33).
- Hueco de P3a cerrado: el `insertIndex` de un coach sin flag cuenta solo las sesiones visibles y se traduce a la posición real (`toRealIndex`, D34).
- Pruebas: `test/integration/endurance-sessions.itest.ts` y `test/services/endurance-view.test.ts`. Sin migración.
- Decisiones nuevas: D32–D34 en [decisiones.md](decisiones.md).

## Hecho: P3c — Cierre con RPE y comentario (2026-12-02)

- BD: migración `0010` (aditiva): `athlete_session.comment text` y CHECK `athlete_session_rpe_range` (`rpe` nulo o 1–10). Nada escribía `rpe` antes, así que no hay filas que lo violen.
- API: `completeMySession({ sessionId, localDate?, rpe?, comment? })` en todas las disciplinas. Resistencia: se completa sin activar; rechaza cancelada, futura (`FUTURE_SESSION`) y orden del día (`lockForSession`); fija `startedAt` y cierra el padre `scheduled`/`active`. Fuerza igual que antes. Re-completar actualiza `rpe`/`comment` sin tocar `completedAt`.
- Lecturas: `sessions.get` y `list` (coach) devuelven `rpe`, `comment`, `completedAt` por atleta (el atleta solo ve los suyos en `get`); `myList` los trae del propio atleta. `myPending` no (solo trae pendientes) ni `myCalendar` (tipo compartido con móvil; queda para la UI).
- Prueba: `test/integration/endurance-complete.itest.ts`.
- Decisiones nuevas: D35–D37 en [decisiones.md](decisiones.md).

## Hecho: P3d — `insights.athleteWeek` (2026-12-02)

- API: `routers/insights.ts` (`insights.athleteWeek({ teamId, athleteId, from, to })`, flag `endurance`, rango ≤ 62 días) y agregación pura `services/athlete-week.ts` (`buildAthleteWeek`, tipo `AthleteWeek`). Lee las sesiones del atleta en el equipo, estima con las zonas vigentes de cada fecha en lote (`enduranceViewsFor`) y agrega por disciplina y total: conteos, cumplimiento, minutos y metros programados y completados, volumen por zona, RPE medio, sRPE y comentarios.
- Permisos: helper `assertCanReadAthlete` en `routers/teams.ts` (coach del equipo o el propio atleta), reusado por `zones`.
- Pruebas: `test/integration/insights.itest.ts` y `test/services/athlete-week.test.ts`. Sin migración.
- Decisiones nuevas: D38–D42 en [decisiones.md](decisiones.md) (cumplimiento, "completado", sRPE y fuerza, forma de salida, permisos y "hoy").
- Con esto P3 queda completo.

## Hecho: P4a — MCP, rutinas v2 (2026-12-02)

- `services/endurance-content-input.ts` (puro): entrada "amigable" con `id` opcional (`enduranceContentInputSchema`), `normalizeEnduranceContent(input, discipline)` y la inversa `toEnduranceInput`.
- `create_routine` (`discipline` + `endurance`, excluyente con `content`), `update_routine` (`endurance`, usa `routines.updateContent`, D29), `get_routine` (outline v2 → `lines` + `estimate`, con `athleteId` usa las zonas vigentes de hoy vía `zones.get`; detail v2 → `endurance` con ids) y `list_routines` (`discipline`). `discipline`, `endurance` y `athleteId` solo se publican con el flag `endurance` (mismo patrón que `category`). `fetch` de una rutina v2 usa `lines`; el error de la edición fina apunta a `update_routine`.
- Peso de `tools/list` (todos los flags): 60.713 antes; 77.586 con el schema completo de `endurance`; **64.346** con el schema compacto que se publica (validación completa en `run()`, D45). Sin flag: 60.713 (igual que antes de P4a).
- Pruebas: `test/services/endurance-content-input.test.ts`, `test/mcp/format.test.ts`, `test/mcp/server.test.ts` y `test/integration/tools-endurance.itest.ts`. Sin migración.
- Decisiones nuevas: D43–D45 en [decisiones.md](decisiones.md).

## Hecho: P4b — MCP, edición fina y planes con resistencia (2026-12-02)

- `services/endurance-edits.ts` (puro): `applyEnduranceEdits(content, ops)` → `{content, changes}` con las operaciones `add_step`, `add_repeat`, `update_step`, `update_repeat`, `remove_node`, `move_node` y `set_meta` (D46). Valida tras cada operación con `enduranceContentSchema`; `EnduranceEditError` lleva el índice.
- Tool `edit_endurance_routine({routineId, expectedUpdatedAt?, ops[1..25]})` (flag `endurance`, scope write): atómica, `CONFLICT` con `expectedUpdatedAt`, devuelve `{updatedAt, changes, lines}`. `loadRoutineForEdit` y `saveRoutineContent` (`tools/skills.ts`) aceptan ahora v2; las herramientas finas de fuerza rechazan v2 apuntando a `edit_endurance_routine`, y esta rechaza fuerza apuntando a `edit_routine`.
- Planes: `planInlineRoutineInputSchema` = `{key, name, discipline?, content?, endurance?}` con XOR (D47); `prepareInlineRoutines`/`insertInlineRoutines` con ramas v1/v2 y `assertFeature(actor, "endurance")`; el router `plans.create/update` usa el mismo schema. En MCP `discipline` y `endurance` solo se publican con el flag (`inlineRoutineInput`, `planCreateShapeWith`/`planUpdateShapeWith`).
- `duplicate_routine` v2: ya funcionaba, queda con prueba (D48).
- Peso de `tools/list` (todos los flags): 64.346 antes; **68.231** ahora. Sin el flag `endurance`: sin cambio (60.687 en la medición con el usuario de la prueba).
- Pruebas: `test/services/endurance-edits.test.ts`, `test/mcp/server.test.ts` y `test/integration/tools-endurance.itest.ts` (ciclo completo, atomicidad, CONFLICT, planes inline con `schedule_plan` en `dryRun`, sin flag, `plans.create` FORBIDDEN). Sin migración.
- `estimate_plan` (carga de un plan con zonas de un atleta) pasó a P4c.

## Hecho: P4c — MCP, zonas, historial y estimación (2026-12-02)

- `tools/zones.ts`: `get_athlete_zones` (vigentes por disciplina o fecha + historial), `set_athlete_zones` (coach; `zones` o `fromTemplate`; append-only, mismo día reemplaza, D25) y `get_athlete_history` (`weeks` 1..8, lunes–domingo vía `insights.athleteWeek` por semana, `Promise.all`). Flag `endurance`.
- `services/plan-estimate.ts` (puro, `estimatePlanLoad`) y `estimatePlan` en `training-plans.ts`; router `plans.estimate` (flags `training_plans` + `endurance`; `planId` para miembros, `draft` para coach; `athleteId` coach o el propio atleta). Tool `estimate_plan` (D49).
- `list_assignments`/`toAssignmentView`: en resistencia añade `discipline`, `estimate` resumido, `lines` y rpe/comment/completedAt por atleta (`mine` para el atleta, vía `sessions.myList`); fuerza sin cambios. `whoami.limits.endurance` con los topes de D19 (solo con flag).
- Peso de `tools/list` (todos los flags): 68.231 antes; **75.379** ahora (tras la revisión de P4c) (schemas compactos, D45). Sin el flag `endurance`: 60.713, sin cambio.
- Pruebas: `test/services/plan-estimate.test.ts`, `test/mcp/server.test.ts`, `test/integration/tools-endurance-insights.itest.ts` (y listas de herramientas en `e2e-agent` y `plans.itest`). Sin migración.
- Decisión nueva: D49 en [decisiones.md](decisiones.md).

## Hecho: P4d — MCP, guías, prompts e instrucciones (2026-12-02)

- `mcp/endurance-guides.ts`: resources `atleta://guia/resistencia` (≈ 14,8 mil caracteres: formato v2, un ejemplo válido por disciplina con su `lines`/`estimate` reales, `repeat`, ambientes y material, intensidad sin inventar ritmos, topes de D19 importados de las constantes, lectura de `lines`/`estimate`, edición con `edit_endurance_routine`) y `atleta://guia/periodizacion-resistencia` (≈ 4 mil, orientativa). Solo con el flag `endurance`: no salen en `resources/list` y leerlas sin él da `FORBIDDEN` (se intercepta en `server.ts`). Sin JSON Schema completo en la guía (D51).
- Prompts (`prompts.ts`, `registerEndurancePrompts`): `planificar_mesociclo_resistencia`, `ajustar_siguiente_bloque` (exigen `endurance` + `training_plans` + lectura y escritura) y `revisar_semana` (`endurance` + lectura). `planificar_mesociclo` queda igual.
- `server.ts`: `mcpInstructions(features)`; sin `endurance` el texto es byte-idéntico (prueba con sha256); con él se añade un párrafo breve.
- `ENDURANCE_ENVIRONMENTS` (antes privada) se exporta desde `endurance-content-schema.ts` para la guía.
- Peso de `tools/list` sin cambio: **75.379** con todos los flags y **60.713** sin `endurance` (límite 80.000). Las guías y prompts no entran en `tools/list`.
- Pruebas: `test/mcp/endurance-guides.test.ts` (ejemplos con `normalizeEnduranceContent`, ops con `applyEnduranceEdits`, texto de las guías), `test/mcp/server.test.ts` (resources y prompts con y sin flag, instrucciones, nombres de herramientas mencionados) y `e2e-agent.itest.ts`.
- Decisiones nuevas: D50–D52 en [decisiones.md](decisiones.md). Sin migración.
- Con esto **P4 queda completo** en código. **Pendiente: la prueba real con Claude** (criterio de terminado de P4 en plan §7), ver abajo.

## Hecho: P6b — Web del coach, Expediente (2026-12-03)

- Menú "Atletas" (coach + flag `endurance`) → `/teams/[teamId]/atletas` (lista) → `/atletas/[athleteId]` con pestañas **Semana** y **Zonas** (D56; Plan e Historial en 1b). Código en `apps/web/src/app/(app)/teams/[teamId]/atletas/`.
- Semana: números héroe (cumplimiento, RPE medio, sRPE con deltas contra la semana previa), fila L–D con estado por forma, tabla programado/terminado por disciplina, barras por zona y comentarios. Lógica pura en `lib/athlete-week-view.ts`.
- Zonas: tres disciplinas, referencia grande, barra a escala, tabla editable con recálculo (`zones.template`) y celdas manuales marcadas, guardado con vigencia y confirmación, historial en solo lectura. Lógica pura en `lib/zones-table.ts`.
- Ficha de resistencia mejorada (`components/endurance-readonly.tsx`): color de disciplina, ambiente, barra de intensidad y pasos.
- Pruebas: `test/athlete-week-view.test.ts`, `test/zones-table.test.ts`, `test/endurance-format.test.ts`. Huecos de API (no tocados): ver el reporte de P6b (`athleteWeek` sin sesiones por día; historial de zonas sin referencia; sin cumplimiento por lote para la lista).

### Prueba real con Claude contra el entorno multideporte (pendiente)

1. Conector: `https://api-multideporte.up.railway.app/mcp` (host del entorno **multideporte**, confirmado por el agente de Railway; es el entorno de **prueba**: producción usa otro host, no lo uses para esto) (`${API_PUBLIC_URL}/mcp`, ver [../mcp.md](../mcp.md) §Conexión). En Claude Code: `claude mcp add --transport http atleta https://api-multideporte.up.railway.app/mcp` y luego `/mcp` → atleta para iniciar sesión en el navegador; en Claude.ai/Desktop, "Añadir conector" con esa URL. Sin navegador: un token personal (`atl_pat_…`, Cuenta → Conectar IA) con `--header "Authorization: Bearer …"`.
2. Cuenta coach: `coach.resistencia@gmail.com` / `12345678` (equipo "Demo Resistencia", con rutinas y atletas sembrados; atletas `atleta.natacion@gmail.com` y `atleta.triatlon@gmail.com`). El entorno debe tener `FEATURE_ENDURANCE_USERS`, `FEATURE_MCP_USERS`, `FEATURE_SCHEDULED_SESSIONS_USERS` y `FEATURE_TRAINING_PLANS_USERS` para esas cuentas; compruébalo con `whoami` (`features` y `limits.endurance`).
3. Guion: `resources/list` trae las dos guías; correr el prompt `planificar_mesociclo_resistencia` (4 semanas, natación + carrera, atleta con zonas) y verificar que lee las guías, pide zonas, valida con `estimate_plan`, confirma antes de `create_plan` y programa con `dryRun`; luego `revisar_semana` y `ajustar_siguiente_bloque`. Anotar errores de formato de la IA y ajustar las guías (que son texto, sin migraciones).

## Cómo probar multideporte (cuentas demo)

Con `SEED_DEMO_DATA=true` la API siembra (idempotente) el equipo **Demo Resistencia** (`packages/db/sql/03_accounts.sql`, generado por `build-sql.ts`). Contraseña de las tres cuentas: `12345678` (pública en el repo).

| Correo | Rol | Datos sembrados |
|---|---|---|
| `coach.resistencia@gmail.com` | Coach | Rutinas "Natación: técnica y series de 200" (swim, repeticiones y descansos) y "Carrera: 4 × 5 min en umbral" (run, por zonas) |
| `atleta.natacion@gmail.com` | Atleta | Zonas de natación (5 zonas, CSS 1:40/100 m) vigentes desde 2026-01-01 |
| `atleta.triatlon@gmail.com` | Atleta | Zonas de carrera (5 zonas, umbral 4:30/km, FC máx. 190) vigentes desde 2026-01-01 |

Para verlo en un entorno (testing/multideporte) hay que activar el flag `endurance` para esas cuentas, por ejemplo
`FEATURE_ENDURANCE_USERS=coach.resistencia@gmail.com,atleta.natacion@gmail.com,atleta.triatlon@gmail.com`
(lista separada por comas, sin espacios necesarios; admite correos, ids de usuario o `*`; ver [feature-flags.md](../feature-flags.md)).
Para programar sesiones con fecha futura hace falta además `FEATURE_SCHEDULED_SESSIONS_USERS`, y para el MCP `FEATURE_MCP_USERS` (y `FEATURE_TRAINING_PLANS_USERS` para planes, que exige `scheduled_sessions`).

## Notas para la sesión de diseño de P5/P6 (2026-12-02)

Aún no hay vista previa de diseño hecha: se empezó y se detuvo para que otra sesión la lleve. Lo útil para diseñar:

- **Requisitos de UI:** plan §6.1 (app del atleta) y §6.2 (web del coach). Notación de pasos en [notacion.md](notacion.md); terminología en [../terminologia-ui.md](../terminologia-ui.md).
- **Qué devuelve la API (no inventar campos):** las lecturas del atleta (`sessions.myList`, `myPending`, `myCalendar`, `get`, `dayPlan`) traen `discipline` (`strength|swim|bike|run`), `endurance` (contenido v2 o `null`) y la vista `{ lines: string[], estimate }` de `buildEnduranceView` (`apps/api/src/services/endurance-view.ts`). `lines` ya viene renderizado en la notación, con el rango personal de zona cuando el atleta tiene zonas (sin zonas sale solo "Z3"). `estimate` (`packages/endurance/src/estimate.ts`): `durationSeconds`, `distanceMeters`, `estimated` (true → mostrar "≈"), `byZone` (segundos y metros por zona, para la barra de intensidad), `unzoned`, `restSeconds`, `openSteps`.
- **En las de resistencia, `content` es un placeholder** `{v:1, items:[]}` (D27/D33): la UI debe ramificar por `discipline`/`endurance`, nunca por `content.items` vacío.
- **Cierre:** `sessions.completeMySession` con `{ rpe?: 1..10, comment?: string ≤ 500 }`, ambos opcionales. Para resistencia es el único cierre (no hay series). Responde `CONFLICT` si la sesión ya está terminada o saltada; no se puede terminar una sesión futura (mostrar el botón deshabilitado con motivo). Las listas devuelven `rpe`, `comment`, `completedAt` para pintar el estado "terminada".
- **Mis zonas (atleta):** `zones.list({ teamId, athleteId })` → `current` (vigentes por disciplina) e `history`. Formato de rangos: FC en lpm, potencia en W, ritmo en s/km (carrera) o s/100 m (natación); en ritmo `paceMin` es el **más rápido**. Formatear a mm:ss. Ciclismo puede traer `ftp`.
- **Web del coach (P6):** `insights.athleteWeek` (programado contra terminado por zona y disciplina, RPE, sRPE, comentarios) y `zones.set`/`zones.template` para la tabla editable con historial (append-only, D25).
- **Visibilidad:** todo exige el flag `endurance`; sin él, las sesiones de resistencia no aparecen (D27/D31). Probar con las cuentas demo de abajo en el entorno multideporte.
- **Estilo existente a respetar (app):** `apps/mobile/src/app/(app)/(tabs)/index.tsx` (calendario y día), `profile.tsx`, `session/[id].tsx`, `components/workout/cards.tsx`, `collapsible-calendar.tsx`, `confirm-sheet.tsx`. Las sesiones de fuerza siguen con el ejecutor actual (`train/[id].tsx`); resistencia es **solo lectura**, sin temporizadores.
- **Pantallas de P5:** tarjeta en el día (icono de disciplina, nombre, duración y distancia, zona principal; estados pendiente/terminada/saltada), vista detallada (encabezado con ambiente, barra por zona, Calentamiento/Principal/Vuelta a la calma, notas del coach, botón fijo "Marcar como terminado"), hoja de RPE (escala con descripciones cortas) + comentario, y "Mis zonas" en el perfil.
- **Pendientes abiertos con el usuario:** confirmar si se queda el `CONFLICT` al completar una sesión de **fuerza** ya saltada (cambio de P3c; antes pasaba a completada); porcentajes de zonas propios de AIYM (hoy se usa la plantilla genérica de `packages/endurance/src/zones.ts`).

## Siguiente paso

**Estado (2026-12-03):** P5 (app móvil) hecho en código con el diseño "lista compacta" (D55): tarjeta en el día, vista de resistencia de solo lectura, hoja de RPE y comentario, y "Mis zonas" en el Perfil; verificado con typecheck y bundle de Android, **pendiente el APK de testing** (push a `testing` con el flag `endurance`) y la prueba en un teléfono. P6 parte A hecha (P6a, P6c, P6d, P6e y arreglos de la revisión); P6 parte B espera diseño. D54: del rediseño del dashboard del coach, la fase 1 solo incluye el Expediente (Semana y Zonas); el resto pasa a la fase 1b.

**P6** (web) queda por hacer; P5 ya está. P6 crea vistas, componentes y flujos nuevos, así que según las skills del repo (`.claude/skills/design-preview`) hay que ofrecer un **design-preview** (mínimo tres opciones) y que el usuario elija antes de escribir código de UI. Antes o en paralelo: la prueba real de P4 con Claude (sección anterior). Después: P7 (piloto).

## Reglas del proyecto que aplican

- `CLAUDE.md`: al terminar un cambio, reportar que está hecho sin explicarlo y ofrecer una explicación en 3–4
  líneas; todo commit en `testing` se sube y se despliega con el skill `deploy-testing`; revisar y actualizar
  `docs/funcionalidades.md` (y su fecha) cuando cambie el estado de una función.
- Registrar cualquier decisión nueva en `decisiones.md` con fecha.
- Las preguntas al cliente (`aiym.md` §9) siguen pendientes; no bloquean la fase 1.

## Prompt para la sesión nueva

```
Continúa el trabajo de multideporte de Atleta. Usa la rama claude/affectionate-wright-kjej7k y lee primero
docs/multideporte/HANDOFF.md y los documentos que enlaza, en el orden indicado. Las decisiones de
decisiones.md están cerradas. Empieza por P5 (app móvil) o P6 (web) del plan de la fase 1 (P1 a P4 ya están hechos; falta la prueba real del MCP con
Claude): como son interfaces nuevas, usa primero la skill design-preview y muéstrame un plan corto antes de escribir código.
```
