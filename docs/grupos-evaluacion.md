# Evaluación: grupos de atletas

Revisión 2026-12-07. Flag `groups` (`FEATURE_GROUPS_USERS`).

## Qué existe
- **Modelo**: `team_group` (nombre, equipo, creador) y `team_group_member` (grupo + atleta). Un atleta puede estar en varios grupos.
- **API** (`apps/api/src/routers/groups.ts`): `create`, `list`, `addMember`, `removeMember`, `delete`. Solo coach escribe; cualquier miembro lee.
- **MCP**: `list_athletes` devuelve `groups` (id, nombre, atletas) si el flag está activo. Solo lectura.
- **UI**: sección "Grupos" en Equipo/Miembros (portal del coach) y en la vista clásica de Equipo. Crear, eliminar, agregar y quitar atletas.

## Qué funciona de punta a punta
Crear grupo, agregar/quitar atletas, eliminar grupo, verlo desde MCP. Atleta en varios grupos funciona.

## Qué está a medias (lo importante)
- **Los grupos no se usan en ningún lado.** No hay filtro por grupo en Calendario, Inicio, Atletas ni Zonas. No se puede asignar una rutina, sesión o plan a un grupo (`sessions.assign*` solo recibe `athleteIds`). La propia UI promete "asignar entrenamientos a varios atletas a la vez", y eso no existe.
- Sin renombrar grupo. Sin crear grupos por MCP/IA. Sin nombre único por equipo (se pueden duplicar).
- La vista clásica elimina un grupo sin confirmación (la del portal sí confirma).
- Ningún test cubre `groups`.

## Bugs encontrados
1. (Corregido) Al sacar a un atleta del equipo seguía como miembro de los grupos (`teams.removeMember` no limpiaba). Ahora los quita en la misma transacción.
2. (Corregido) `groups.list` hacía una consulta por grupo; ahora son dos y los grupos salen ordenados por nombre.
3. (Pendiente) Confirmación faltante al eliminar en la vista clásica (`equipo/page.tsx`).
4. (Pendiente) La selección "Agregar atleta" incluye a quien es coach con `selfAthlete`, pero `addMember` exige `role = athlete` y falla con "El usuario no es atleta del equipo" (error sin manejar en UI). Revisar.

## Recomendación
**Invertir poco, ahora, solo si el valor es "asignar y filtrar por grupo".** Hoy es una lista de nombres sin efecto; no vale la pena mostrarla a más usuarios hasta que sirva para algo. Si el coach no pide trabajar por grupos (ej. 15 atletas), aparcar es válido: el costo de mantenerla es bajo.

## Siguientes pasos (si se invierte)
| Paso | Esfuerzo |
|---|---|
| Asignar a grupo: selector "Grupo" en el drawer de asignar del calendario que expande a `athleteIds` (sin cambiar el modelo) | S |
| Filtro por grupo en Atletas, Inicio y Calendario (chips) | M |
| Renombrar, nombre único, confirmación y manejo de errores en UI | S |
| Tests de router (`groups`, permisos, `removeMember`) | S |
| Herramientas MCP (crear grupo, agregar atleta, asignar a grupo) | M |
| Asignación por grupo "viva" (atletas que entren después reciben el plan) | L, decidir antes si se quiere |

## Cómo probarlo en testing
1. Activar el flag: agregar el correo del coach a `FEATURE_GROUPS_USERS` en las variables del servicio API de Railway (testing). Probablemente también `FEATURE_ENDURANCE_USERS` / `coach_dashboard` para ver el portal nuevo.
2. Sembrar: el seed solo corre al arrancar la API con `SEED_DEMO_DATA=true` y `SEED_DEMO_MULTISPORT=true` (ver `docs/deploy.md`). No hay reseed por el solo hecho de desplegar: depende de esas variables en Railway. Es idempotente; con el flag ya puesto, el siguiente deploy agrega los grupos.
3. Entrar como `coach.club@atleta.com` / `12345678` → Equipo/Miembros → "Grupos".
4. Datos sembrados en "Demo Club Triatlón": Elite triatlón (3), Iniciación (4), Grupo carrera 10K (5), Natación máster (4), Ciclismo de ruta (3), Fuerza y movilidad (3) y "Nuevos ingresos 2027" (vacío). Atletas 1, 2, 3, 10, 14 y 15 están en varios grupos.
5. Verificar con el conector MCP: `list_athletes` debe devolver `groups`.
