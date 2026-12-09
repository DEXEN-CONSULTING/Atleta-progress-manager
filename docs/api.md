# API Reference

El backend expone dos tipos de endpoints bajo `http://localhost:3001`:

| Prefijo | Tecnología | Uso |
|---|---|---|
| `/api/auth/*` | better-auth | Registro, login, logout, sesión y servidor de autorización OAuth del conector MCP |
| `/trpc/*` | tRPC v11 | Todos los datos de la aplicación |
| `/mcp`, `/.well-known/*` | MCP SDK (Streamable HTTP) | Conector MCP para asistentes de IA (ver [mcp.md](./mcp.md)) |

---

## Autenticación (`/api/auth/*`)

Gestionado por better-auth. El cliente web usa `better-auth/react` para llamar estos endpoints automáticamente.

| Endpoint | Método | Descripción |
|---|---|---|
| `/api/auth/sign-up/email` | POST | Registro con email y contraseña |
| `/api/auth/sign-in/email` | POST | Login |
| `/api/auth/sign-out` | POST | Logout |
| `/api/auth/get-session` | GET | Sesión activa del usuario |
| `/api/auth/oauth2/register` | POST | Registro dinámico de un cliente OAuth público (conector MCP; sin `skip_consent`) |
| `/api/auth/oauth2/authorize` | GET | Autorización OAuth 2.1 (PKCE S256 obligatorio); manda a `/login` y `/oauth/consent` del web |
| `/api/auth/oauth2/consent` | POST | Aceptar o rechazar el consentimiento (`{ accept, oauth_query }`, con sesión) |
| `/api/auth/oauth2/token` | POST | Canje de code y refresh (`application/x-www-form-urlencoded`) |
| `/api/auth/oauth2/revoke`, `/oauth2/introspect` | POST | Revocación e introspección de tokens |
| `/api/auth/oauth2/public-client`, `/oauth2/public-client-prelogin` | GET / POST | Nombre y sitio de la app para el login y el consentimiento |

Las cookies de sesión son `httpOnly` y se envían automáticamente con `credentials: "include"`.

El proxy responde 404 a `/api/auth/admin/*` y a la administración de clientes OAuth (`/oauth2/create-client`,
`/update-client`, `/delete-client`, `/get-clients`, `/client/rotate-secret`).

### Conector MCP (fuera de `/api/auth`)

| Endpoint | Método | Descripción |
|---|---|---|
| `/mcp` | POST | Servidor MCP (Streamable HTTP stateless, respuesta JSON). `Authorization: Bearer atl_oat_…` o `atl_pat_…`. 401/403/405/413/429 en [mcp.md](./mcp.md#respuestas-http-de-mcp) |
| `/mcp` | GET, DELETE | 405 (`Allow: POST`) |
| `/.well-known/oauth-protected-resource[/mcp]` | GET | Protected Resource Metadata (RFC 9728) |
| `/.well-known/oauth-authorization-server[/api/auth]` | GET | Metadata del servidor de autorización (RFC 8414); el web la expone en `<WEB>/.well-known/oauth-authorization-server/api/auth` |

---

## Procedimientos tRPC

Todos los procedimientos requieren sesión activa salvo que se indique lo contrario.
La autorización de rol (coach/atleta) se verifica dentro de cada procedimiento. Las cuentas con acceso `pending` o `rejected` (`ADMIN_ACCESS`) reciben `FORBIDDEN` en todos.

### `admin`

Panel de administración global. Todos exigen `user.is_admin` (`adminProcedure`); es un rol distinto del de coach/atleta de un equipo. Ver [feature-flags.md](feature-flags.md) (`ADMIN_ACCESS`, `ADMIN_EMAILS`).

| Procedimiento | Tipo | Descripción |
|---|---|---|
| `admin.pendingCount` / `admin.summary` | query | Cuentas por revisar (el menú lo consulta cada 30 s) y contadores por estado y de equipos. |
| `admin.users` | query | `{status?, search?, limit?, offset?}`: cuentas con su acceso y sus filiales/roles. La búsqueda por nombre o correo es literal. |
| `admin.approveUser` | mutation | `{userId, teamId?, role?}`: aprueba (también reabre una rechazada) y, opcionalmente, la ubica en una filial en la misma transacción, respetando `maxCoaches`/`maxAthletes`. |
| `admin.rejectUser` | mutation | `{userId}`: rechaza o suspende (deja rastro, cierra sus sesiones). No a uno mismo ni a otro administrador. |
| `admin.setAdmin` | mutation | `{userId, isAdmin}`: nombra o quita administrador (no a uno mismo; la cuenta debe estar aprobada). |
| `admin.setMembership` / `admin.removeMembership` | mutation | Alta, cambio de rol o baja de una persona en una filial. |
| `admin.teams` / `admin.teamMembers` | query | Filiales con ubicación, límites y ocupación; miembros de una filial. |
| `admin.createTeam` / `admin.updateTeam` | mutation | Nombre, `city`, `address` y límites de coaches y atletas. |

### `teams`

| Procedimiento | Tipo | Descripción | Autorización |
|---|---|---|---|
| `teams.create` | mutation | Crear equipo. El creador queda como coach automáticamente. | Cualquier usuario |
| `teams.list` | query | Equipos del usuario autenticado con su rol; `team.sportMode` (`classic`\|`multisport`). | Propio usuario |
| `teams.setSportMode` | mutation | `{teamId, mode}`: modo del equipo (`classic` solo fuerza, `multisport` suma resistencia). Activar `multisport` exige la función `endurance`. Solo condiciona la UI. | Coach |
| `teams.members` | query | Miembros de un equipo. | Miembro del equipo |
| `teams.addMember` | mutation | Agregar usuario al equipo con rol. | Coach |
| `teams.removeMember` | mutation | Eliminar miembro del equipo. | Coach |

### `exercises`

| Procedimiento | Tipo | Descripción | Autorización |
|---|---|---|---|
| `exercises.list` | query | Lista completa del catálogo global ordenada por nombre. | Cualquier usuario autenticado |
| `exercises.create` | mutation | Agregar ejercicio al catálogo global. | Cualquier usuario autenticado |
| `exercises.delete` | mutation | Eliminar ejercicio del catálogo. | Cualquier usuario autenticado |

> **Pendiente**: definir si la gestión del catálogo requiere un rol de administrador global.

### `routines`

| Procedimiento | Tipo | Descripción | Autorización |
|---|---|---|---|
| `routines.create` | mutation | Crear rutina en un equipo. `kind` opcional (`warmup` \| `main` \| `recovery`; por defecto `main` en entrenamientos; las evaluaciones no tienen tipo y rechazan uno con `BAD_REQUEST`). `content` opcional (la usa el conector MCP): se validan los límites (20 elementos, 10 por circuito, 12 series) y que cada ejercicio sea visible para quien crea (`BAD_REQUEST` si no). `discipline` (`strength` por defecto, `swim`, `bike`, `run`): las de resistencia exigen el flag `endurance` (`FORBIDDEN`), `content` v2 de esa misma disciplina (`BAD_REQUEST` si no coincide, sin contenido o con `category: "evaluation"`). | Coach del equipo |
| `routines.duplicate` | mutation | Copia una rutina con ids nuevos (`name` opcional), también la `discipline` y, en resistencia, los uuids de pasos y repeticiones. | Coach del equipo |
| `routines.list` | query | Rutinas de un equipo. Filtros `category`, `kind` y `discipline`; las archivadas solo con `includeArchived: true`. Sin el flag `endurance` las de resistencia no aparecen. Cada fila trae además `lines` y `estimate` genéricos (sin zonas de atleta; `estimate.estimated` según corresponda), `null` en fuerza (D53). | Miembro del equipo |
| `routines.get` | query | Rutina con nombres e información de sus ejercicios (`exerciseNames`, `exerciseInfo`) y `archivedAt`. Todas las salidas de `routines.*` incluyen `discipline` y `endurance`: en resistencia, `content` es el placeholder `{ v: 1, items: [] }` y el contenido real va en `endurance` (`EnduranceContent`); en fuerza, `endurance: null` (D27). También `lines` (notación) y `estimate` (`EnduranceEstimate`) con rangos genéricos de zona (sin zonas de atleta), `null` en fuerza (D53). | Miembro del equipo |
| `routines.updateContent` | mutation | Guarda el contenido completo (y opcionalmente `name`); acepta v1 o v2 pero debe corresponder a la disciplina de la rutina, que no se puede cambiar (`BAD_REQUEST`). Cada ejercicio **nuevo** debe ser visible (`BAD_REQUEST`). Con `expectedUpdatedAt` (ISO) aplica concurrencia optimista: bloquea la fila (`SELECT … FOR UPDATE`) y, si su `updatedAt` ya no es ese, falla con `CONFLICT`. Sin él se comporta como siempre (la web). | Coach del equipo |
| `routines.rename` | mutation | Cambia el nombre y/o el tipo (`name?`, `kind?`, al menos uno); acepta `expectedUpdatedAt` igual que `updateContent` (que también acepta `kind`). | Coach del equipo |
| `routines.archive` | mutation | `{id, archived = true}`: archiva (sale de `list` y no se puede asignar con `sessions.create`/`createMany`) o restaura con `archived: false`. Lo ya asignado no cambia. | Coach del equipo |
| `routines.usage` | query | `{id}`: atletas con copia activa asignada desde la plantilla (`{ athletes: { athleteId, name, sessions }[], totalAthletes }`; cuenta sesiones `scheduled`/`active` no canceladas por `routine_id`). Solo lectura. | Coach del equipo |
| `routines.planUsage` | query | `{id}`: planes del equipo **no archivados** que tienen la rutina en algún hueco (`training_plan_workout.routine_id`), `{ plans: { id, name }[] }` ordenados por nombre y sin repetir (incluye mesociclos y plantillas de semana). Junto con `usage` alimenta el aviso "Asignado a N atletas y en M planes" del editor de entrenamientos. Aplicar un plan copia el contenido en ese momento, así que editar la rutina no cambia lo ya aplicado. | Coach del equipo |
| `routines.pendingAssignments` | query | `{id}`: nº de atletas con sesiones pendientes (scheduled/active) de la plantilla; la web lo usa para advertir antes de eliminar. | Coach del equipo |
| `routines.delete` | mutation | Eliminar rutina completa; cancela sus sesiones asignadas pendientes (las completadas se conservan). | Coach del equipo |
| `routines.aiAvailable` / `generateWithAI` / `tweakWithAI` | query / mutation | Generación y ajustes con IA (ver [ia-generacion-rutinas.md](ia-generacion-rutinas.md)). | Miembro / Coach del equipo |

### `sessions`

| Procedimiento | Tipo | Descripción | Autorización |
|---|---|---|---|
| `sessions.myPending` | query | Sesiones pendientes del atleta en todos sus equipos (activas y de entrenamiento programadas), sin fecha primero. La usa la app Android. Entrada opcional `{localDate?}`. Cada fila incluye `kind`, `position`, `scheduledTime` ("HH:MM"), `locked` y `lockReason`, además de `discipline` y, en resistencia, `estimate`/`lines` calculados con las zonas propias vigentes (`null` en fuerza; sin `content`, P3b). | Usuario autenticado |
| `sessions.myProgress` | query | `{sessionId}` → progreso del atleta en una sesión: `{id, status, startedAt, routineName, discipline, lines, estimate, exercises}`. En fuerza, `exercises` trae series objetivo y registradas y `lines`/`estimate` son `null`. En resistencia `exercises` es `[]` y vienen `lines` y `estimate` calculados con las zonas propias vigentes en la fecha de la sesión (`estimated: true` si faltan); nunca devuelve el contenido v2. La web decide por `discipline` si muestra la vista de solo lectura. | Atleta de la sesión |
| `sessions.myCalendar` | query | `{from, to, localDate?}` (YYYY-MM-DD, rango máx. 62 días): entrenamientos y evaluaciones del atleta en todos sus equipos, incluidos completados y saltados, ordenados por fecha, `position` y hora. Item: `{sessionId, teamId, teamName, routineName, category, kind, position, scheduledDate, scheduledTime, status (del atleta), completedAt, exerciseCount, discipline, estimate, locked, lockReason}` (`estimate`: `EnduranceEstimate` con las zonas propias vigentes en la fecha de la sesión y del equipo de la sesión, con `estimated: true` si faltan; `null` en fuerza; una sola consulta de zonas por llamada). Una sesión sin fecha ("Ahora") sale en HOY mientras esté pendiente y, ya terminada, en el día en que se creó. Tipo: `MyCalendarItem` en `apps/api/src/services/session-calendar.ts`. | Usuario autenticado |
| `sessions.skipMyStep` | mutation | `{sessionId, localDate?}`: el atleta salta un entrenamiento pendiente o abandona uno en curso (su `athlete_session` pasa a `cancelled`; las series ya registradas se conservan) para desbloquear el siguiente del día. Solo hoy o antes (`FUTURE_SESSION`); no aplica a evaluaciones. | Atleta de la sesión |
| `sessions.completeMySession` | mutation | `{sessionId, localDate?, rpe?, comment?}` (P3c, D35): el atleta cierra su sesión. `rpe` entero 1–10; `comment` con trim, máx. 500 y vacío = `null`, sin NUL ni caracteres de control salvo salto de línea y tabulador (ambos opcionales y en todas las disciplinas; fuera de rango o decimal = `BAD_REQUEST`). La llamada `{sessionId}` sigue igual. **Fuerza**: sin cambios (sin comprobar fecha ni orden; la sesión padre se cierra solo si estaba `active` y todos terminaron). **Resistencia** (flag `endurance`): se completa desde `scheduled` sin activar; rechaza con `BAD_REQUEST` una sesión cancelada por el coach o saltada, `FUTURE_SESSION` (fecha posterior a hoy del atleta, ver `activate`) y `PREVIOUS_STEP_PENDING`/`ANOTHER_ACTIVE` (orden del día; ver D31); fija `startedAt` si falta y cierra la sesión padre si estaba `scheduled` o `active` y ya nadie tiene pendiente. Si ya estaba completada: con `rpe`/`comment` los actualiza sin cambiar `completedAt` ni reabrir nada; sin ellos devuelve la fila igual (idempotente). El `rpe` no se puede borrar una vez puesto (solo cambiarlo); el `comment` se borra mandando `""`. Guardas de estado: solo se completa desde `scheduled`/`active` (si cambió entretanto, `CONFLICT`; en fuerza también rechaza una sesión saltada) y la sesión padre nunca pasa de `cancelled` a `completed`. Devuelve la `athlete_session`. | Atleta de la sesión |
| `sessions.createSequence` | mutation | `{teamId, athleteIds, dates[], steps[{routineId, kind?, scheduledTime?}]}` (ya no lo usa la web; útil por API): por cada fecha crea una sesión por paso (`position` = índice) en una transacción. Solo entrenamientos. Un solo aviso push. Futuras: `scheduled_sessions`. | Coach del equipo |
| `sessions.activate` | mutation | `{id, localDate?}`: inicia. Rechaza con `BAD_REQUEST` y `error.data.reason` = `FUTURE_SESSION` (fecha posterior a hoy del atleta), `PREVIOUS_STEP_PENDING` (hay un paso anterior del día sin completar ni saltar) o `ANOTHER_ACTIVE` (ya tiene otro entrenamiento en curso). "Hoy" = `localDate` si está a ±1 día de la fecha UTC; si no, UTC. | Atleta (entrenamiento) / coach (evaluación) |
| `sessions.list` | query | Sesiones del equipo (con `planAssignmentId` y, para el coach, los atletas asignados con `rpe`, `comment` y `completedAt`). Filtros opcionales: `category`, `athleteId` (solo sesiones donde ese atleta está asignado), `from`/`to` (fecha programada o, sin fecha, el día UTC en que se creó), `status[]`, `planAssignmentId` y `limit` (1–500; sin límite por defecto). Cada fila incluye `discipline` y, en resistencia, `estimate` y `lines` (`null` en fuerza; nunca devuelve `content`): con el filtro `athleteId`, las zonas de ese atleta; sin él, el coach usa las del único atleta asignado (con varios, sin zonas: `estimate.estimated = true`) y quien no es coach, las suyas (un atleta que pasa el `athleteId` de otro recibe `FORBIDDEN`; las zonas nunca son de un tercero). | Miembro del equipo |
| `sessions.page` | query | Igual que `sessions.list` (mismas filas y filtros, más `discipline`) pero paginada por cursor: `limit` (1–100, 50 por defecto) y `cursor` opaco → `{items, nextCursor}` (`nextCursor` `null` al final). Orden estable: fecha de la sesión asc, id asc. Índice `(team_id, scheduled_date, position)` ya existente. | Miembro del equipo |
| `sessions.dayPlan` | query | `{teamId, athleteIds[0..50], date YYYY-MM-DD}` → lista ordenada por `position` de los entrenamientos (no evaluaciones) no cancelados de ese día en el equipo que involucran a alguno de esos atletas: `[{sessionId, routineName, kind, position, athleteNames[], status: "pending" \| "active" \| "completed"}]`. `status` es el agregado de los atletas consultados (completed si alguno la terminó, active si alguno la tiene en curso). Sin fecha guardada ("Ahora"): cuenta como hoy mientras esté pendiente. `athleteIds` vacío → `[]`. El índice `insertIndex` de `create`/`createMany` es un lugar en esta lista (0 = al inicio, n = al final). Un coach sin el flag `endurance` ve el día sin las sesiones de resistencia y su `insertIndex` cuenta solo las visibles: se traduce a la posición real (n = al final del día; D34). | Coach del equipo |
| `sessions.teamRange` | query | Calendario del equipo (coach; con o sin `endurance`). `{teamId, from, to, athleteIds?, localDate?}`, rango máx. 42 días (6 semanas; `BAD_REQUEST` si no). Devuelve `{athletes: [{athleteId, name}], sessions: [{id, athleteId, date, scheduledTime, discipline, routineId, routineName, category, kind, position, status, rpe}]}`. `status` por atleta = `completed`, `skipped`, `pending` (hoy o futura) o `missed` (pendiente de un día anterior); las canceladas por el coach no salen. Sin `endurance` solo salen las de fuerza; sin `evaluation`, solo entrenamientos. Siempre dos consultas (atletas y sesiones), sin N+1. Lógica en `services/team-calendar.ts`. | Coach del equipo |
| `sessions.reschedule` | mutation | `{sessionId, date, scheduledTime?, localDate?}`: mueve la sesión a otra fecha (y hora; `scheduledTime: null` la borra, omitida la conserva). Rechaza con `BAD_REQUEST` las completadas o canceladas, las que algún atleta ya terminó y los entrenamientos en curso. Afecta a todos los atletas de la sesión; en entrenamientos queda al final de la lista del día destino. Hoy o antes la deja `active`; una fecha posterior la deja `scheduled` y exige `scheduled_sessions`. Devuelve la sesión. | Coach del equipo |
| `sessions.create` | mutation | Asigna la rutina: una sesión por atleta con su snapshot de la rutina; devuelve la primera (las demás, en `sessions.list`). | Coach del equipo |
| `sessions.createMany` | mutation | Con una rutina de resistencia, todos los atletas deben tener el flag `endurance` (`BAD_REQUEST` si no; igual en `create`, `createSequence` y `plans.schedule`, D31). (`create` y `createMany` aceptan además `kind?` (por defecto el de la rutina), `insertIndex?` (0..n, lugar en la lista de `sessions.dayPlan`), `position?` (orden absoluto avanzado, excluyente con `insertIndex`) y `scheduledTime?`. **Orden por defecto: al final del día** (position = máximo + 1 de lo que esos atletas ya tienen ese día; la primera queda en 0), ya no por tipo. Con `insertIndex` renumera de forma contigua (0..n) las sesiones del día dejando el hueco; `BAD_REQUEST` si el índice excede n o si quedaría antes de una rutina ya completada o en curso por algún atleta. Con varias fechas, `insertIndex` se evalúa en cada una. Una asignación "Ahora" (sin fecha) a un día que ya tiene rutinas, o con `insertIndex`, se fija a la fecha de hoy para que el orden se respete: las sin fecha no forman secuencia.) Igual que `create` para varias fechas a la vez (una sesión por fecha, máx. 60 fechas y 50 atletas, en una transacción). Solo las fechas futuras exigen `scheduled_sessions`. | Coach del equipo |
| `sessions.updateContent` | mutation | Edita la copia (snapshot) de una sesión asignada sin tocar la plantilla (y la plantilla nunca toca la copia). `{id, content}`: acepta v1 (fuerza) o v2 (natación, ciclismo, carrera), pero la disciplina del contenido debe ser la de la sesión (`BAD_REQUEST` si no coincide: fuerza con v2, resistencia con v1 o v2 de otra disciplina). En fuerza reemplaza `content` y reconstruye `session_exercise`/`session_set_target`; en resistencia solo escribe `content` (no hay filas de ejercicios) y la salida lleva el contenido en `endurance` (D27). Solo entrenamientos planeados (sesión abierta y el atleta aún no la inicia); `BAD_REQUEST` en evaluación, en curso, hecha o cancelada. Cada sesión es de un solo atleta (índice único `athlete_session_session_unique`). Los ejercicios nuevos de fuerza deben ser visibles para el coach. | Coach del equipo |
| `sessions.duplicate` | mutation | Copia una sesión para un atleta (`athleteId`) en otra fecha (`date`, `scheduledTime`, `localDate`) con el contenido de la sesión (con sus ediciones), no el de la plantilla. | Coach del equipo |
| `sessions.get` | query | Sesión con ejercicios (snapshot) y atletas (cada uno con `rpe`, `comment` y `completedAt`; el coach los ve de todos y el atleta solo los suyos, en los demás `null`); incluye `kind`, `position`, `scheduledTime`, `locked` y `lockReason` para quien consulta. Entrada opcional `localDate` y `athleteId` (de quién son las zonas con que se estima la resistencia: si falta, el atleta usa las suyas y el coach las del único atleta de la sesión, y con varios no hay zonas; `FORBIDDEN` si un atleta pide las de otro, `BAD_REQUEST` si ese atleta no está asignado). En resistencia, `content` es el placeholder `{ v: 1, items: [] }` y el contenido real va en `endurance`, más `estimate` (`EnduranceEstimate`) y `lines` (notación; `% FTP` también en W si las zonas de ciclismo traen `reference.ftp`); en fuerza `endurance`, `estimate` y `lines` son `null` (D27, D32–D33). Misma proyección de `content`/`endurance` en `create`, `createMany`, `createSequence`, `activate` y `cancel`. | Miembro del equipo |
| `sessions.athleteSets` | query | Todas las series de un atleta en la sesión. | Miembro del equipo |
| `sessions.recordSet` | mutation | Registrar una serie para un atleta. | Coach del equipo |
| `sessions.updateSetStatus` | mutation | Cambiar estado de una serie a `valid` o `invalid`. | Coach del equipo |
| `sessions.deleteSet` | mutation | Eliminar una serie registrada. | Coach del equipo |
| `sessions.addSessionExercise` | mutation | Agregar ejercicio extra sobre la marcha. | Coach del equipo |
| `sessions.cancelAthlete` | mutation | Cancelar la sesión para un atleta específico. | Coach del equipo |
| `sessions.complete` | mutation | Marcar sesión como completada. | Coach del equipo |
| `sessions.cancel` | mutation | Cancelar sesión completa. | Coach del equipo |

### `zones`

Zonas por atleta (D22). Todo exige el flag `endurance` (también al atleta). Detalle del formato en `docs/multideporte/plan-fase-1.md` §3.4. Lectura: el propio atleta (miembro del equipo) o un coach del equipo; escritura: solo coach. Las zonas son del equipo donde se crearon.

| Procedimiento | Tipo | Descripción | Autorización |
|---|---|---|---|
| `zones.get` | query | `{teamId, athleteId, discipline: swim\|bike\|run, date?}` → zonas vigentes en `date` (hoy UTC por defecto) `{id, discipline, zones, reference, effectiveFrom, createdAt}` o `null`. `zones` va en el formato de `@atleta/endurance` (se pasa a `estimate`/`render`). | Coach del equipo, o el propio atleta |
| `zones.list` | query | `{teamId, athleteId}` → `{current: [vigente por disciplina, hoy], history: [{id, discipline, effectiveFrom, zoneCount, reference, createdBy, createdAt}]}` (máx. 100, más reciente primero). | Coach del equipo, o el propio atleta |
| `zones.set` | mutation | `{teamId, athleteId, discipline, zones (1..10, numeradas 1..n), reference?, effectiveFrom? = hoy UTC}`. Crea una versión nueva; si ya existe la de ese `effectiveFrom`, la reemplaza (única sobrescritura). `BAD_REQUEST` por zod (huecos, min > max, topes, sin rango); `NOT_FOUND` si el atleta no es del equipo. | Coach del equipo |
| `zones.template` | query | `{discipline, reference, zoneCount: 8\|7\|5 = 8}` → zonas por defecto calculadas desde FC de umbral o máxima, FTP, ritmo de umbral o CSS. No guarda nada. `BAD_REQUEST` si faltan datos de referencia. | Cualquier usuario con el flag |

### `insights`

Métricas por atleta (D38–D42). Exige el flag `endurance`. Lectura: coach del equipo o el propio atleta (`FORBIDDEN` si un atleta pide a otro o es de otro equipo; `NOT_FOUND` si el atleta no es del equipo).

| Procedimiento | Tipo | Descripción | Autorización |
|---|---|---|---|
| `insights.athleteWeek` | query | `{teamId, athleteId, from, to}` (YYYY-MM-DD, `from ≤ to`, máx. 62 días; si no, `BAD_REQUEST`) → `AthleteWeek` (tipo en `services/athlete-week.ts`): `{from, to, today, disciplines, totals, comments, sessions}`. `disciplines` son siempre cuatro, en orden `swim`, `bike`, `run`, `strength`: `{discipline, sessions: {planned, completed, skipped, pending, overdue}, compliancePct, minutes: {planned, completed}\|null, meters: {planned, completed}\|null, byZone: [{zone, plannedMinutes, plannedMeters, completedMinutes, completedMeters}]\|null, unzoned: {...}\|null, rpe: {count, mean}, srpe: {sessions, total}, estimated}` (en fuerza `minutes`, `meters`, `byZone` y `unzoned` son `null`; `srpe.total` es `null` sin sesiones que lo aporten). `totals` es lo mismo sumado, sin `byZone` ni `unzoned`, y con `minutes` y `meters` de resistencia. `comments`: `[{date, sessionId, name, discipline, rpe, comment}]` de las completadas, por fecha. `sessions` (D57): todas las del rango, por fecha y orden del día, `[{id, date, discipline, name, status, rpe, comment, estimate: {durationSeconds, distanceMeters, estimated}\|null}]` con `status` = `completed`, `skipped` (saltada por el atleta), `pending` (hoy o futura), `missed` (pendiente de un día anterior a hoy) o `cancelled` (cancelada por el coach; se lista pero no cuenta en el agregado). Reglas: sesiones del atleta en el equipo con fecha `scheduledDate` o día UTC de `startedAt`, sin las canceladas por el coach (las saltadas por el atleta sí); `completed` = estimado de las completadas con las zonas vigentes de su fecha (`estimate`, FTP incluido); `compliancePct` = completadas / (completadas + saltadas + vencidas), pendientes de hoy o futuras fuera, `null` sin nada exigible; sRPE = RPE × minutos programados (solo resistencia); `estimated` si alguna usó ritmo por defecto. Fecha como `myCalendar`: una sesión sin fecha y pendiente cuenta en hoy (nunca vencida). Cancelaciones: las del coach sin salto previo quedan fuera; un salto, una cancelación del coach posterior al salto y `cancelAthlete` cuentan como `skipped`. Una fila del atleta ya `completed` sigue completada (con su RPE) aunque el coach cancele el padre después. Una cancelada por el coach sin `scheduledDate` se ubica en su día de creación (UTC), nunca en hoy. `byZone` suma solo trabajo y `minutes` incluye descansos, por lo que no cuadran entre sí; el redondeo (minutos a 0,1) puede dar ±0,1 entre sumas. | Coach del equipo, o el propio atleta |
| `insights.teamWeek` | query | `{teamId, from, to}` (mismo límite que `athleteWeek`) → por atleta del equipo, ordenado por nombre: `[{athleteId, name, sessionsPlanned, sessionsCompleted, compliance, rpeAvg, sRPE}]` (`compliance`, `rpeAvg` y `sRPE` son `null` sin datos). Mismas reglas que `athleteWeek` (D57), en una sola pasada sin consultas por atleta. | Solo coach del equipo |
| `plans.estimate` | query | `{planId}` o `{teamId, draft: {weeks, routines?, workouts}}` (mismos schemas que `plans.create`, con rutinas inline v2; no guarda nada) más `athleteId?` y `startDate?` (YYYY-MM-DD, por defecto hoy UTC). Flags `training_plans` y `endurance` (`FORBIDDEN` sin el segundo). Devuelve `{planId?, teamId, athleteId?, startDate, weeks[{week, from, to, sessions, disciplines[{discipline, sessions, minutes?, meters?, byZone?[{zone, minutes, meters}], unzoned?, estimated?}]}], totals, withoutRoutine, estimated}`; fuerza solo cuenta sesiones. La fecha de cada hueco sale de `startDate` (semana 1 = lunes–domingo que la contiene) y con `athleteId` se usan las zonas vigentes en esa fecha (un cambio de zonas a mitad del plan se nota); sin atleta o sin zonas, ritmos por defecto (`estimated: true`, D44). Cálculo puro en `services/plan-estimate.ts` (D49). | `planId`: miembro del equipo; `draft`: coach; `athleteId`: coach del equipo o el propio atleta |
| `plans.get` | query | `{planId}` → plan con `schedule` por semana y día. Cada workout trae además `discipline` (`strength`, `swim`, `bike`, `run`) y, en resistencia, `estimate` (`EnduranceEstimate`, rangos genéricos sin zonas de atleta); `estimate: null` en fuerza o sin rutina (D53). Con la rutina eliminada, `discipline` y `estimate` salen `null`. Sin el flag `endurance` el workout de resistencia sale oculto: `routineId`, `discipline` y `estimate` en `null` (D28). | Miembro del equipo |

### `mcp`

Conector MCP: lo usa la página "Conectar IA" (`/settings/conectar-ia`). Todo requiere el flag `mcp` y una sesión web:
la sesión sintética de un token del conector recibe `FORBIDDEN`. Ver `docs/mcp.md`.

| Procedimiento | Tipo | Descripción | Autorización |
|---|---|---|---|
| `mcp.connectionInfo` | query | `{ mcpUrl, scopes }`: URL del conector para pegar en el cliente. | Flag `mcp` |
| `mcp.listTokens` | query | Tokens personales no revocados `[{ id, name, prefix, scopes, createdAt, lastUsedAt, expiresAt }]` (incluye vencidos; nunca el token). | Propio usuario |
| `mcp.createToken` | mutation | `{ name 1..60, scopes[≥1], expiresInDays: 30\|90\|365\|null = 90 }` → `{ id, token, prefix, expiresAt }`. El token solo se devuelve aquí. `atleta:write` agrega `atleta:read`. Máx. 10 activos (`BAD_REQUEST`) y 10 por día (`TOO_MANY_REQUESTS`). | Propio usuario |
| `mcp.revokeToken` | mutation | `{ id }`: revoca un token personal (`NOT_FOUND` si no es suyo o ya estaba revocado). | Propio usuario |
| `mcp.listConnectedApps` | query | Apps OAuth con consentimiento `[{ clientId, name, uri, icon, scopes, connectedAt, updatedAt }]`. | Propio usuario |
| `mcp.revokeApp` | mutation | `{ clientId }`: borra los access y refresh tokens y el consentimiento de esa app (`NOT_FOUND` si no estaba conectada). | Propio usuario |

### `share`

Rutinas compartidas por enlace. Los procedimientos marcados como **público** no
requieren sesión — son la única superficie del API abierta a invitados.
Ver `docs/rutinas-compartidas.md`.

| Procedimiento | Tipo | Descripción | Autorización |
|---|---|---|---|
| `share.forRoutine` | query | Enlace activo de la rutina y su resumen de uso. | Coach del equipo |
| `share.createLink` | mutation | Generar el enlace (o devolver el vigente). Solo rutinas de entrenamiento de fuerza: las de resistencia dan `BAD_REQUEST` ("Compartir rutinas de resistencia por enlace aún no está disponible"). | Coach del equipo |
| `share.revokeLink` | mutation | Desactivar el enlace. | Coach del equipo |
| `share.listForTeam` | query | Enlaces activos del equipo, para mostrarlos junto a las sesiones. | Coach del equipo |
| `share.attendance` | query | Asistencia del enlace: cada entrenamiento, quién lo hizo y su avance. | Coach del equipo |
| `share.preview` | query | Rutina y quién la comparte, antes de empezar. | **Público** (código válido) |
| `share.start` | mutation | Empezar el entrenamiento; devuelve el token del invitado. | **Público** (código válido) |
| `share.workout` | query | Estado del entrenamiento del invitado. | **Público** (token) |
| `share.recordSet` | mutation | Registrar una serie; solo las que existen en el snapshot. | **Público** (token) |
| `share.complete` | mutation | Cerrar el entrenamiento y devolver el resumen. | **Público** (token) |
| `share.claim` | mutation | Convertir el entrenamiento anónimo en una sesión de la cuenta. | Usuario autenticado |

---

## Contexto tRPC

Cada request tRPC recibe el contexto:

```ts
{
  session: {
    user: { id, name, email },
    session: { ... }
  } | null
}
```

La sesión se obtiene llamando a `auth.api.getSession()` con los headers del request en cada llamada.

---

## Manejo de errores

tRPC usa los códigos estándar de `TRPCError`:

| Código | Cuándo se usa |
|---|---|
| `UNAUTHORIZED` | Sin sesión activa |
| `FORBIDDEN` | Sin el rol requerido (no es coach, no es miembro) |
| `NOT_FOUND` | Recurso no existe |
| `BAD_REQUEST` | Operación no válida (ej. registrar serie en sesión no activa) |
| `CONFLICT` | Concurrencia optimista: `routines.updateContent` / `rename` con un `expectedUpdatedAt` que ya no es el `updatedAt` de la rutina. El error lleva el `updatedAt` vigente como causa (el conector MCP lo devuelve en `details.updatedAt`); hay que volver a leer la rutina y reintentar |
| `TOO_MANY_REQUESTS` | Enlace compartido con demasiados entrenamientos en la última hora |
