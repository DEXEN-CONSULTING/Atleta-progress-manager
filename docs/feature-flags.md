# Feature flags por usuario

Permiten ocultar funciones que aún no están listas y activarlas solo para un conjunto de usuarios (p. ej. el dueño, para seguir probando). No hay migración de BD: la allowlist vive en variables de entorno de la API (en Railway, cambiarlas redespliega).

## Variables

Formato: lista separada por comas de **correos o ids de usuario** (sin distinguir mayúsculas). `*` la activa para todos.

| Variable | Clave | Qué controla |
|---|---|---|
| `FEATURE_EVALUATION_USERS` | `evaluation` | Entrenamientos, asignados e historial de categoría "evaluación" y su registro de series. Sin el flag solo existe "entrenamiento". |
| `FEATURE_PROGRESS_USERS` | `progress` | Vista Progreso (PRs/RM) y su entrada del menú. Requiere además `evaluation`. |
| `FEATURE_AI_GENERATOR_USERS` | `ai_generator` | Generador de rutinas con IA. |
| `FEATURE_AI_ROUTINE_TWEAKS_USERS` | `ai_routine_tweaks` | Ajustes con IA (AI Routine Editor) en el editor de plantillas. Requiere además el acceso a la IA de rutinas (`OPENAI_API_KEY` y `ai_generator` / `AI_ROUTINES_*`). |
| `FEATURE_TEAM_APPEARANCE_USERS` | `team_appearance` | Edición de la apariencia del equipo (logo y color). |
| `FEATURE_SHARE_LINKS_USERS` | `share_links` | Crear enlaces para compartir rutinas. |
| `FEATURE_SCHEDULED_SESSIONS_USERS` | `scheduled_sessions` | Programar un asignado para una fecha futura (opción "Programar fecha"). Sin el flag solo se asigna "Ahora". Los programados ya creados siguen visibles y funcionando. |
| `FEATURE_GROUPS_USERS` | `groups` | Grupos de atletas dentro de Equipo (crear, agregar y quitar miembros). |
| `FEATURE_MCP_USERS` | `mcp` | Conector MCP para asistentes de IA (Claude, ChatGPT…): endpoint `/mcp`, router `mcp.*` y la página "Conectar IA". Ver `mcp.md`. |
| `FEATURE_TRAINING_PLANS_USERS` | `training_plans` | Planes de entrenamiento multi-semana (router `plans.*` y sus herramientas MCP). Requiere además `scheduled_sessions`. |
| `FEATURE_ENDURANCE_USERS` | `endurance` | Multideporte: rutinas y sesiones de natación, ciclismo y carrera (contenido `v: 2`, zonas por atleta). Desde P2, todo `zones.*` exige este flag (también para que el atleta lea sus zonas); desde P3a también `routines.*` y la asignación de rutinas de resistencia (ver abajo); desde P3d también `insights.athleteWeek`; el MCP llegó en P4 (herramientas, guías `atleta://guia/resistencia` y `periodizacion-resistencia`, prompts de resistencia y un párrafo en las `instructions`) y la interfaz llega en P5–P6. Ver `multideporte/plan-fase-1.md`. |
| `FEATURE_COACH_DASHBOARD_USERS` | `coach_dashboard` | Dashboard del coach (rediseño): por ahora solo el cascarón de `/teams/[teamId]/coach` (barra lateral, barra inferior en móvil y "Inicio" vacío) y su entrada "Dashboard" en el menú del coach. Sin el flag la ruta redirige a Equipo y el menú no cambia. Independiente de los demás flags (el enlace "Atletas" del cascarón solo se activa con `endurance`). Ver `dashboard-coach/vision.md`. |
| `FEATURE_SEASONS_USERS` | `seasons` | Temporada del coach (F4): API de temporada, eventos, tests y plantillas de temporada (`seasons.*`, `events.*`, `tests.*`). Requiere además `endurance` y `training_plans`. Por ahora solo existe el esquema (migración 0013). Ver `dashboard-coach/modelo-datos.md`. |
| `FEATURE_ALL_USERS` | todas | Atajo: activa todas las claves para esos usuarios. |

Ejemplo para el dueño: `FEATURE_ALL_USERS=dueno@ejemplo.com`.

Por defecto (sin variables) **todas las claves están apagadas para todos**, incluidos los usuarios existentes.

## Cómo funciona

- Registro central: `apps/api/src/lib/features.ts` (`FEATURES`, `hasFeature`, `assertFeature`).
- `features.mine` (tRPC) devuelve las claves activas del usuario; la web las consume con `useFeature('evaluation')` / `useFeatures()` / `<FeatureGate>` (`apps/web/src/lib/features.tsx`). Mientras carga, o si falla, cuenta como NO activo.
- La API rechaza con `FORBIDDEN` aunque la UI esté oculta. Los datos existentes no se borran: solo quedan ocultos.

## Qué se oculta / bloquea sin el flag

- `evaluation`: `routines.create` (categoría evaluation), `duplicate/get/updateContent/rename/delete` de rutinas de evaluación, `sessions.create` y todas las operaciones sobre sesiones de evaluación (ver, activar, registrar/editar series, completar, cancelar) lanzan `FORBIDDEN`. `routines.list`, `sessions.list`, `sessions.myList` y `sessions.myPending` filtran la evaluación (la app móvil recibe las mismas formas de respuesta).
- `progress`: todo el router `rms.*` (`FORBIDDEN`). `sessions.athleteRms` no se bloquea: lo usa el entrenamiento con % RM.
- `ai_generator`: `routines.aiAvailable` devuelve `false` y `routines.generateWithAI` es `FORBIDDEN`. Se conservan las allowlists anteriores `AI_ROUTINES_USERS` / `AI_ROUTINES_TEAM_IDS` (ver `ia-generacion-rutinas.md`) como vía alterna.
- `ai_routine_tweaks`: `routines.tweakWithAI` es `FORBIDDEN` y la barra "¿Qué quieres cambiar de esta rutina?" no aparece en el editor. Independiente de `ai_generator`, pero la API también exige `canUseAiRoutines`.
- `team_appearance`: `teams.updateBranding` es `FORBIDDEN`. La ruta `/teams/[teamId]/apariencia` ya redirige a Equipo. El `TeamThemeApplicator` **no** se condiciona al flag: así los atletas siguen viendo el tema que un entrenador con flag ya configuró, y un equipo sin tema usa el tema por defecto.
- `scheduled_sessions`: `sessions.create` con `scheduledDate` es `FORBIDDEN`; desaparece la sección "Cuándo" en Asignar. Los programados existentes, su listado y el inicio por el atleta no cambian.
- `scheduled_sessions` también aplica a `sessions.createSequence` (y a `assign_sequence`) cuando alguna fecha es posterior a hoy. Los tipos de rutina (`kind`), el orden por día y las reglas de inicio no tienen flag: valen para todos.
- `groups`: todo el router `groups.*` es `FORBIDDEN` y la sección Grupos desaparece de Equipo. Los datos existentes no se borran.
- `mcp`: sin el flag `POST /mcp` responde 403 (error JSON-RPC `-32001`), todo `mcp.*` es `FORBIDDEN` y no aparece "Conectar IA" en Ajustes. Las herramientas MCP de las habilidades del editor **no** exigen `ai_routine_tweaks` (ese flag protege la UI y el costo del LLM interno; en MCP el modelo es el del cliente): basta `mcp`.
- `training_plans`: todo `plans.*` es `FORBIDDEN` y las herramientas MCP de planes no se registran. Depende de `scheduled_sessions` porque programar un plan crea sesiones con fecha futura.
- `endurance`: P1 agregó el modelo (columna `discipline`, schema `v: 2`, `@atleta/endurance`) y registró la clave. **P2 lo exige**: todo el router `zones.*` (`get`, `list`, `set`, `template`) es `FORBIDDEN` sin el flag, incluido el atleta que lee sus propias zonas. Los datos guardados no se borran. **P3a** lo exige también para crear, leer, duplicar, archivar y asignar rutinas con `discipline` distinta de `strength` (`routines.*`, `sessions.create/createMany/createSequence` y `plans.create/update/schedule/duplicate` con esas rutinas), y oculta las rutinas y sesiones de resistencia (`routines.list`, `sessions.myList/myPending/myCalendar/list`) a quien no lo tiene; un atleta sin el flag recibe `FORBIDDEN` al abrir una sesión de resistencia. Con fuerza y sin flag nada cambia. Las herramientas, guías y prompts MCP de resistencia (P4) también lo exigen: sin el flag no se registran, las guías no salen en `resources/list` y leerlas da `FORBIDDEN`; las `instructions` no cambian.
- `share_links`: `share.createLink` es `FORBIDDEN` y desaparece la opción "Invitado" en Nueva sesión. Los enlaces ya creados siguen funcionando: `/r/[code]`, `share.preview/start/workout/recordSet/complete/claim`, y su gestión (`share.forRoutine/listForTeam/attendance/revokeLink` y `/rutinas/enlace/[routineId]`).

## Agregar una función nueva

1. Añadir la clave a `FEATURES` en `apps/api/src/lib/features.ts` (y dependencias en `REQUIRES` si aplica).
2. Proteger los endpoints con `featureProcedure("clave")` o `assertFeature(ctx.session.user, "clave")`.
3. Ocultar la UI con `useFeature("clave")` o `<FeatureGate>`.
4. Documentar la variable `FEATURE_<CLAVE>_USERS` aquí y en `apps/api/.env.example`.

## Acceso por aprobación del administrador (`ADMIN_ACCESS`, `ADMIN_EMAILS`)

No son flags por usuario: son variables globales de la API (ver `apps/api/src/lib/admin-access.ts`).

| Variable | Qué hace |
|---|---|
| `ADMIN_ACCESS=true` | Toda cuenta nueva (correo, Google, cualquier método) nace `pending` y no entra a nada hasta que un administrador la apruebe en `/admin`. La aprobación sustituye a la verificación por correo (las cuentas nacen con el correo verificado y no se envía ningún correo ni aviso de Telegram). Solo el valor exacto `true` lo activa; sin él (app pública) todas nacen `approved`. |
| `ADMIN_EMAILS=a@x.com,b@y.com` | Correos que son administradores: nacen administrador y aprobados y, si la cuenta ya existía, se promueven al iniciar sesión. Es la forma de crear al primer administrador; después se nombran desde el panel. |

Una cuenta pendiente o rechazada tiene sesión, pero `protectedProcedure` responde `FORBIDDEN` (también por el conector MCP) y la web solo muestra la pantalla de revisión, que consulta la sesión cada 15 s. El rol de administrador (`user.is_admin`) y el estado (`user.access_status`) los fija solo el servidor: no se pueden mandar en el registro. Aprobar con el flag apagado no hace falta: nadie queda pendiente. Si se apaga el flag con cuentas pendientes, siguen bloqueadas hasta que se aprueben.
