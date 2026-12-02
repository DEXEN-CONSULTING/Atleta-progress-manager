# Handoff — Multideporte, fase 1

> Para retomar este trabajo en una sesión nueva. **Última actualización:** 2026-12-02 (P1, P2, P3, P4a, P4b y P4c hechos).

## Dónde está todo

- **Rama:** `claude/affectionate-wright-kjej7k` (sale de `master`). Documentación y, desde 2026-12-02, el paquete P1 (modelo) implementado.
- **Documentos** (léelos en este orden):
  1. [decisiones.md](decisiones.md): 49 decisiones cerradas (D1–D49). No se vuelven a discutir salvo que el dueño lo pida.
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

## Siguiente paso

**P4d** (guías `atleta://guia/resistencia` y `periodizacion-resistencia` y prompts). Después: P5/P6 (app y web, con `design-preview` antes) → P7 (piloto).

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
decisiones.md están cerradas. Empieza por P4d (guías y prompts MCP) del plan de la fase 1 (P1 a P3, P4a, P4b y P4c ya están hechos): muéstrame un plan
corto de implementación antes de escribir código.
```
