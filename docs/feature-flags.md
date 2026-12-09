# Deportes habilitados por entorno (`ENABLED_SPORTS`)

Antes había un flag por función (`FEATURE_<CLAVE>_USERS`). Se eliminaron todos: las funciones probadas quedaron **siempre activas** y lo único que cambia entre entornos es **qué deportes maneja la app**. Un entorno nuevo solo necesita una variable.

## Variable

| Variable | Valores | Efecto |
|---|---|---|
| `ENABLED_SPORTS` | lista separada por comas de `strength`, `swim`, `bike`, `run` | Deportes que el entorno acepta. Vacía o sin definir = los cuatro. |

Ejemplos: `strength` (solo fuerza), `strength,run` (fuerza y carrera), `swim,bike,run` (solo resistencia).

- Un nombre desconocido **impide arrancar la API** (error claro en el log), para no dejar un entorno a medio configurar.
- Es global del entorno: no hay configuración por equipo ni por usuario.
- Se lee en cada llamada (`apps/api/src/lib/sports.ts`), así que en pruebas se puede cambiar `process.env.ENABLED_SPORTS` sin reiniciar.
- Cambiarla en Railway redespliega la API.

## Qué cambia con un deporte deshabilitado

- Los datos **nunca se borran**: rutinas, sesiones, zonas y planes de un deporte deshabilitado se ocultan y se bloquean; al volver a habilitarlo reaparecen.
- La API rechaza con `FORBIDDEN` crear, leer, duplicar, asignar o completar rutinas y sesiones de un deporte deshabilitado, y las oculta de `routines.list`, `sessions.list/myList/myPending/myCalendar`, `plans.get`, etc.
- Las sesiones de un deporte deshabilitado siguen ocupando su lugar en el orden del día (`sessions.dayPlan`), para que los índices de inserción sean coherentes.
- `enduranceProcedure` (tRPC) exige que haya **al menos un deporte de resistencia** habilitado (`swim`, `bike` o `run`): zonas, modelo de carga, atributos de plantilla, métricas de resistencia y panel de atletas. Con solo `strength`, esas rutas responden `FORBIDDEN` y la web oculta los selectores y vistas de resistencia.
- MCP: las herramientas, guías y prompts de resistencia solo se registran con algún deporte de resistencia; `whoami` publica `sports`.
- Web: `trpc.config.get` devuelve `{ sports }` y el hook `useSports()` (`apps/web/src/lib/sports.tsx`) decide qué mostrar.

## Qué es siempre activo (antes con flag)

Evaluaciones, progreso (RM/PR), enlaces para compartir, planes de entrenamiento, sesiones programadas, temporadas, eventos, dashboard del coach y conector MCP/“Conectar IA”. Los mesociclos, el calendario y el dashboard **no dependen** de los deportes habilitados.

## Funciones eliminadas

- Generador de rutinas con IA y ajustes con IA (los sustituye el conector MCP); variables `AI_ROUTINES_*`.
- Apariencia del equipo (logo y color) y grupos de atletas.
- Diseño viejo del coach y modo clásico/multideporte por equipo.

Las columnas y tablas de BD asociadas (`sport_mode`, `branding`, `team_group`…) se dejan sin uso: no hay migración destructiva.

## Variables de Railway que quedan obsoletas

`FEATURE_ALL_USERS`, `FEATURE_EVALUATION_USERS`, `FEATURE_PROGRESS_USERS`, `FEATURE_AI_GENERATOR_USERS`, `FEATURE_AI_ROUTINE_TWEAKS_USERS`, `FEATURE_TEAM_APPEARANCE_USERS`, `FEATURE_SHARE_LINKS_USERS`, `FEATURE_SCHEDULED_SESSIONS_USERS`, `FEATURE_GROUPS_USERS`, `FEATURE_MCP_USERS`, `FEATURE_TRAINING_PLANS_USERS`, `FEATURE_ENDURANCE_USERS`, `FEATURE_COACH_DASHBOARD_USERS`, `FEATURE_SEASONS_USERS`, `FEATURE_EVENTS_USERS`, `AI_ROUTINES_TEAM_IDS` y `AI_ROUTINES_USERS`. Se pueden borrar; la API las ignora.

## Agregar un deporte nuevo

1. Añadirlo al enum de disciplina en `packages/db` y a `SPORTS` / `ENDURANCE_SPORTS` / `SPORT_LABELS` en `apps/api/src/lib/sports.ts`.
2. Protegerlo con `assertSportEnabled(discipline)` donde se cree, lea o asigne contenido de ese deporte.
3. Documentarlo aquí y en `apps/api/.env.example`.
