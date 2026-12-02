# Funcionalidades de Atleta

Registro de lo que tiene el producto y en qué estado está, para no perder el rastro. Cubre la web y menciona la app móvil.

> **Última revisión:** 2026-12-02.
> **Cómo mantenerlo:** cuando una función cambie de estado, muévela de sección y actualiza la fecha. Las limitadas por usuario viven en `apps/api/src/lib/features.ts` (ver [feature-flags.md](feature-flags.md)); los nombres visibles, en [terminologia-ui.md](terminologia-ui.md).

## Estados

| Estado | Significa |
|---|---|
| Disponible | Lo ven y usan todos los usuarios |
| Limitada | Oculta y bloqueada en la API para todos salvo usuarios permitidos con un flag |
| Por pulir | Está disponible pero tiene fallas o detalles pendientes conocidos |
| Planeada | Diseñada o documentada, sin implementar |

La columna **Verificación** indica de dónde viene el estado:
- **Probada**: el dueño la ha usado y confirmó que funciona.
- **Por confirmar**: el estado se infiere del código; falta que el dueño lo confirme.

## Disponibles para todos

| Función | Qué hace | Verificación |
|---|---|---|
| Registro e inicio de sesión | Correo y contraseña, y Google si está configurado. Con el bot de Telegram configurado, las cuentas nuevas quedan en revisión hasta que el administrador las aprueba con un botón, y la recuperación de contraseña le llega al administrador como enlace para reenviar (sin Telegram, se usan correos de Resend). Google entra directo, sin aprobación. En testing se omite todo con `AUTO_VERIFY_EMAIL`. Los límites de intentos por IP de producción necesitan `WEB_PROXY_SECRET` (mismo valor en web y API); sin él, los usuarios que entran por el web comparten el límite. Ver [deploy.md](deploy.md). En la app móvil también se entra con Google o con la sesión del navegador (ver la sección de la app). | Por confirmar |
| Identidad de marca (icono) | Anillo PR como icono de la app web y del APK de Android (producción y testing): favicon, icono iOS, manifest para instalar en Android y logo en login, registro, sidebar y pantallas públicas. | Por confirmar |
| Equipo por defecto | Cada usuario nuevo recibe "Mi equipo", donde es coach y tiene el auto-entrenamiento activado, que ocupa una plaza de atleta ([equipo-por-defecto.md](equipo-por-defecto.md)). | Por confirmar |
| Onboarding de usuarios nuevos | Tutorial guiado y bloqueante (spotlight con flecha): solo se puede hacer clic donde indica, hasta crear su primer entrenamiento, asignárselo, hacerlo y conocer Explorar. Se puede omitir siempre y reiniciar con el botón "?". Solo para quien recibe el equipo por defecto ([onboarding.md](onboarding.md)). | Por confirmar |
| Equipos | Crear equipos, cambiar entre ellos desde la sección Equipo, eliminar equipo. | Por confirmar |
| Miembros e invitaciones | Invitar atletas por enlace, ver miembros y roles. | Por confirmar |
| Conector MCP (Claude, ChatGPT u otro cliente MCP: consultar ejercicios y sus alternativas, crear y editar entrenamientos, asignarlos; OAuth y tokens personales desde `/settings/conectar-ia`; ver [mcp.md](mcp.md)) | Activado para todos en producción con `FEATURE_MCP_USERS=*` (2026-10-30). Probado con tests automáticos y con las herramientas reales; falta probar con Claude.ai, ChatGPT y Claude Code. Los planes multi-semana siguen limitados por `training_plans`. | Por confirmar |
| Auto-entrenamiento | El coach se asigna entrenamientos a sí mismo y los ve en "Hoy". | Por confirmar |
| Entrenamientos (builder) | Crear y editar entrenamientos con ejercicios individuales y circuitos; series por repeticiones o tiempo; carga fija, % RM o RPE; tempo, descanso, objetivo y notas; reordenar arrastrando. | Probada |
| Lista de entrenamientos: acciones por fila (menú ⋯ con Asignar, Duplicar y Eliminar; deslizar a la derecha asigna y a la izquierda elimina; eliminar pide confirmación en un diálogo modal) | Nuevo; falta probar en móvil real. |
| Por cada lado (unilaterales) | Casilla "Por cada lado" en cada ejercicio del builder: las repeticiones o el tiempo de cada serie son para cada lado (`perSide` en el contenido, sin migración). Se muestra "12 repeticiones por lado" / "30 segundos por lado" en el builder, el resumen al asignar, el ejecutor web y móvil y el registro del coach. En series por tiempo el ejecutor corre dos temporizadores: lado 1, 5 s de "Cambia de lado" y lado 2; la serie termina al acabar el lado 2. La IA (generador y editor) lo marca en unilaterales y lo conserva al editar. | Por confirmar |
| Asignar y entrenar ahora | Asignar un entrenamiento a uno o más atletas y comenzarlo en el momento. Desde 2026-11-04 "Ahora" se guarda con la fecha de hoy del coach (`localDate` en `sessions.create`/`createMany`; la web lo manda) y queda congelada en ese día: si pasa sin hacerse, el atleta debe volver a esa fecha en el calendario. Las ya creadas sin fecha siguen mostrándose en "hoy". Sin probar. | Por confirmar |
| Tipo de entrenamiento (calentamiento, principal, recuperación) | Cada entrenamiento (no evaluación) tiene un `kind` fijo, `main` por defecto; se copia a cada sesión asignada y sugiere dónde ponerlo en el día. API y conector MCP (`routines.*`, `create_routine`, `update_routine`, `list_routines`). En la web: selector de tipo al crear y en el editor (solo entrenamientos), insignia de tipo y chips de filtro (Todas, Calentamiento, Principal, Recuperación, Evaluaciones) en la biblioteca, combinables con la búsqueda (solo typecheck). Sin etiquetas libres (queda para después). Datos migrados con 0007. | Por confirmar |
| Orden de las rutinas del día | Asignar es simple: rutina, atletas y fecha (o "Ahora"), sin horas. Si los atletas ya tienen entrenamientos ese día, la web pregunta "¿En qué parte del día va…?" con la lista del día (nombre, tipo y estado) y ranuras (al inicio, después de…, al final) con una sugerencia según el tipo (calentamiento al inicio, recuperación al final, principal entre ambos); no se ofrecen ranuras antes de lo ya completado o en curso. Si no hay nada ese día, se asigna directo; las evaluaciones no preguntan. API: `sessions.dayPlan` e `insertIndex` en `create`/`createMany` y `assign_routine` (MCP); por defecto una rutina nueva va al final del día. `createSequence` y `assign_sequence` siguen en la API pero la web ya no las usa; `scheduledTime` queda solo en la API y no se muestra si es null. Probado con tests de integración (web verificada solo con typecheck). | Por confirmar |
| Reglas de inicio (no futuro, en orden, de a uno) | `sessions.activate` rechaza con `error.data.reason`: `FUTURE_SESSION`, `PREVIOUS_STEP_PENDING`, `ANOTHER_ACTIVE`; el atleta puede saltar un paso con `sessions.skipMyStep`. Las evaluaciones tampoco se inician antes de su fecha. "Hoy" = fecha local del cliente (`localDate`) si está a ±1 día de UTC. `myPending`, `myList` y `get` devuelven `locked`/`lockReason`. La app móvil ya manda `localDate` y muestra el bloqueo; la web del atleta también: no muestra "Empezar" en sesiones futuras o bloqueadas (muestra el motivo) y permite "Saltar bloque" con confirmación (web verificada solo con typecheck). | Por confirmar |
| Calendario del atleta (API) | `sessions.myCalendar`: entrenamientos y evaluaciones del atleta por rango de fechas (máx. 62 días), con completados y bloqueo. La app móvil la usa en la pestaña Workouts (vista semanal); la web aún no. | Por confirmar |
| Pestaña Asignados | Lista de lo asignado con atletas y avance completado. | Por confirmar |
| Hoy (atleta) | Lo que toca hoy, en curso, próximos y terminados; ejecutar el entrenamiento paso a paso. | Por confirmar |
| Biblioteca de ejercicios | Ejercicios con video, zonas del cuerpo, contraindicaciones y alternativas; los propios del equipo. | Por confirmar |
| Explorar | Catálogo público de ejercicios. | Por confirmar |
| Búsqueda de ejercicios | Buscador de Explorar, Mis ejercicios y el selector de ejercicios. Ignora mayúsculas, tildes, guiones y espacios (`pull-up` = `pullup`), plurales y errores de tecleo; entiende términos en español (`dominadas`, `flexiones`, `press banca`); ordena por relevancia con el nombre por encima de la descripción. Todo en el cliente, sin búsqueda semántica (descartada por ahora). Lógica en `apps/web/src/lib/exercise-search.ts`. | Por confirmar |
| Cuenta (`/settings`) | Perfil (nombre, correo verificado, miembro desde), tema (claro/oscuro/sistema), cambio de contraseña y cerrar sesión. | Por confirmar |
| Ejecución con temporizador de descanso | Descanso automático entre series, configurable. Con "Continuar automáticamente" activo (web y móvil), el descanso termina solo y, en series por tiempo, el temporizador arranca al instante al acabar el descanso (sin cuenta "prepárate") y la serie se guarda sola al terminar el tiempo, encadenando el siguiente descanso. Las series por repeticiones siguen siendo manuales. En el móvil, 5 segundos antes de cada fin de descanso o de tiempo la música del atleta baja de volumen y vuelve tras el último pitido (sin probar en dispositivo). | Por confirmar |
| Notificaciones de entrenamiento asignado (app móvil) | Aviso push al atleta cuando el entrenador le asigna o programa un entrenamiento, o le asigna un plan; al tocarlo abre la sesión. Firebase Cloud Messaging; hace falta `FIREBASE_SERVICE_ACCOUNT` en la API y `GOOGLE_SERVICES_JSON` en CI ([notificaciones.md](notificaciones.md)). Sin configurar no envía nada. | Por confirmar |

## Limitadas (solo usuarios permitidos)

Se activan por usuario con variables de entorno en la API. El dueño las tiene todas con `FEATURE_ALL_USERS`.

| Función | Clave | Variable | Motivo |
|---|---|---|---|
| Evaluación (entrenamientos y asignados de categoría evaluación, registro de peso y repeticiones por atleta) | `evaluation` | `FEATURE_EVALUATION_USERS` | Aún sin probar |
| Progreso (RM, gráficas, reportes) | `progress` | `FEATURE_PROGRESS_USERS` | Depende de evaluación; requiere ambas |
| Generador de entrenamientos con IA | `ai_generator` | `FEATURE_AI_GENERATOR_USERS` | Experimental. Usa solo ejercicios del catálogo: la IA ya no crea ejercicios nuevos |
| Ajustes con IA en el editor de plantillas (AI Routine Editor: barra inferior; un ajuste = una tarea, sin conversación; a lo sumo una pregunta de aclaración; propuesta con diff, aceptar/rechazar, solo cambia el borrador; habilidades en [habilidades-ia-rutinas.md](habilidades-ia-rutinas.md)) | `ai_routine_tweaks` | `FEATURE_AI_ROUTINE_TWEAKS_USERS` | Experimental; requiere además el acceso a IA de rutinas. Correcciones de calidad del 2026-10-06 (candidatos deterministas por patrón/músculo, sin crear ejercicios, avisa lo que no hizo, diff y descansos corregidos) verificadas solo con pruebas; falta re-probar con el modelo real en testing |
| Apariencia del equipo (logo y color) | `team_appearance` | `FEATURE_TEAM_APPEARANCE_USERS` | Decisión de producto |
| Compartir por enlace (crear enlaces nuevos) | `share_links` | `FEATURE_SHARE_LINKS_USERS` | Decisión de producto. Los enlaces ya creados siguen funcionando. |
| Programar asignados para una fecha futura | `scheduled_sessions` | `FEATURE_SCHEDULED_SESSIONS_USERS` | Sin probar; solo se ha usado "Ahora" |
| Grupos de atletas | `groups` | `FEATURE_GROUPS_USERS` | Tiene bugs pendientes de revisar |
| Planes de entrenamiento de varias semanas (semanas → días → entrenamientos, programarlos a atletas en fechas; hoy solo desde el conector MCP) | `training_plans` | `FEATURE_TRAINING_PLANS_USERS` | Nuevo; requiere además `scheduled_sessions`. Sin interfaz web todavía |

## Por pulir

Nada marcado todavía. Aquí van las funciones disponibles que tengan fallas conocidas.

Pendientes ya detectados en el producto:
- Decidir qué hacer con un invitado que abre un enlace de invitación y no se une: hoy recibe "Mi equipo" al entrar al dashboard.
- Decidir si eliminar el único equipo debe volver a crear "Mi equipo" (hoy sí).
- Las etiquetas "Evaluación" en ejercicios (`suitableFor`) siguen visibles aunque la función esté limitada.
- Las rutas antiguas `/sessions/*` conservan textos y estructura anteriores al rediseño.
- La página de Equipo no muestra el número de miembros por equipo en las tarjetas.

## App móvil (Android)

Fuera del alcance de esta lista web; el detalle está en [mobile.md](mobile.md). Login con correo, con Google o con la sesión que ya tiene el navegador: ambos pasan por la web (`/app-login`) y devuelven a la app un código de un solo uso con PKCE; estado: disponible, por confirmar (nuevo 2026-11-30, probado con tests de integración de la API; sin probar en dispositivo). Solo para el atleta: pestaña Workouts "Mis rutinas" con calendario de la semana (sin scroll lateral; arrastrar hacia abajo despliega el mes completo, deslizar a los lados cambia de mes y se puede ver cualquier fecha pasada o futura) y detalle del día: bloques encadenados (calentamiento, principal, recuperación) con el activo resaltado, bloqueados con motivo (sacuden y avisan al tocarlos), "Saltar bloque" / "Abandonar" con confirmación, evaluaciones aparte, vista previa siempre disponible al tocar cualquier bloque (futuro, bloqueado o hecho; el botón de empezar solo aparece si el servidor lo permite) y descanso; el inicio respeta las reglas del servidor. Estado: disponible, por confirmar (nuevo, sin probar en dispositivo; revisión 2026-11-04). Además ejecutarlos. No usa las funciones limitadas. La app de testing (`Atleta Test`, `com.atleta.app.testing`) se instala junto a la de producción y su icono lleva una franja ámbar «TESTING» sobre el mismo logo.

## Planeadas

| Función | Detalle |
|---|---|
| Monetización por equipo | Plan gratuito con 1 atleta y plan de pago ilimitado; ver [monetizacion.md](monetizacion.md). Sin implementar. |
| RM por atleta | Cálculo y almacenamiento del RM para cargas en % RM; ver [rm-atleta.md](rm-atleta.md). Depende de evaluación. |
| Planes de entrenamiento en la web | Ver, crear y programar planes desde la interfaz web (hoy solo por el conector MCP); ver [rutinas-normales.md](rutinas-normales.md). |
| Más habilidades del editor de IA | Ajustar a una duración, duplicar/agrupar/separar bloques, restricciones de equipo o lesión, convertir RPE a % RM, crear variantes, ; las de cuenta/atletas ya existen como herramientas del conector MCP ([mcp.md](mcp.md)); ver [habilidades-ia-rutinas.md](habilidades-ia-rutinas.md). Sin implementar. |
| Multideporte y periodización | Fase 1 planeada: sesiones de natación, ciclismo y carrera en pasos estructurados con vista simple y "Marcar como terminado" (RPE + comentario), zonas por atleta y planificación de mesociclos con IA vía MCP (flag `endurance`). Después: macrociclo, ECOs, `.FIT`/Garmin y organización. Ver [multideporte/plan-fase-1.md](multideporte/plan-fase-1.md). **Avance 2026-12-02: P1 (modelo), P2 (zonas), P3a (rutinas y asignación), P3b (lecturas con estimate), P3c (cierre con RPE y comentario), P3d (semana del atleta) P4a (MCP: rutinas v2), P4b (MCP: edición fina y planes), P4c (MCP: zonas, historial y estimación) y P4d (MCP: guías y prompts) hechos; P4 completo**: columna `discipline` en rutinas y sesiones, schema `v: 2`, paquete `@atleta/endurance` (`estimate`, `render`, plantilla de zonas por defecto), flag `endurance`, tabla `athlete_zone_set` y router `zones.*` (el coach guarda y lee las zonas de sus atletas, con historial; el atleta lee las suyas). P3a: `routines.*` crea, lista, duplica y asigna rutinas de natación, ciclismo y carrera (flag `endurance`), las sesiones heredan la disciplina y el atleta sin flag no las ve. P3b: las lecturas de sesiones (`sessions.get/list/myList/myPending/myCalendar`) devuelven `discipline` y, en resistencia, `estimate` y `lines` con las zonas vigentes del atleta en la fecha de la sesión (`% FTP` también en W); el contenido v2 va en el campo `endurance`. P3c: `sessions.completeMySession` acepta `rpe` (1–10) y `comment` (≤ 500) opcionales en todas las disciplinas; una sesión de resistencia se completa sin activar (no futura, no cancelada, respetando el orden del día) y el coach ve `rpe`, `comment` y `completedAt` por atleta. P3d: `insights.athleteWeek` devuelve, por atleta y rango (hasta 62 días), programado contra completado por disciplina (sesiones, cumplimiento, minutos y metros, volumen por zona), RPE medio, carga percibida (sRPE) y comentarios. **P4a (MCP, rutinas v2) hecho**: `create_routine` y `update_routine` aceptan `discipline` y `endurance` (JSON con ids opcionales), `get_routine` devuelve `lines` y `estimate` (con `athleteId`, con las zonas vigentes del atleta) o `endurance` con ids, y `list_routines` filtra por `discipline`. **P4b (MCP, edición fina y planes) hecho**: `edit_endurance_routine` edita una rutina de resistencia por operaciones sobre pasos y bloques (agregar, actualizar, mover, quitar, notas y ambiente), y `create_plan`/`update_plan` aceptan rutinas nuevas de natación, ciclismo y carrera dentro del plan. **P4c (MCP, zonas e historial) hecho**: `get_athlete_zones`/`set_athlete_zones` (zonas por disciplina con historial, plantilla por defecto), `get_athlete_history` (semanas lunes–domingo: cumplimiento, minutos, zonas, RPE y comentarios), `estimate_plan` (carga de un plan o borrador por semana y disciplina, con las zonas del atleta vigentes en cada fecha) y `list_assignments` con estimate, RPE y comentarios. **P4d (MCP, guías y prompts) hecho**: resources `atleta://guia/resistencia` (formato v2 con un ejemplo válido por disciplina) y `atleta://guia/periodizacion-resistencia` (reglas orientativas), prompts `planificar_mesociclo_resistencia`, `revisar_semana` y `ajustar_siguiente_bloque`, y un párrafo de resistencia en las instrucciones del servidor (todo solo con el flag `endurance`); pendiente la prueba real con Claude. Aún sin interfaz (siguiente: P5, app). Estado: planeada, en construcción. |
| Experiencia inmersiva (móvil) | Guía por voz con audífonos y avance automático, sin tocar el teléfono; se habilita sola en entrenamientos que se pueden cronometrar. Será limitada con flag. Ver [experiencia-inmersiva.md](experiencia-inmersiva.md). Sin implementar. |
