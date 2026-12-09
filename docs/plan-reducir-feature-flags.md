# Plan: reducir feature flags y limitar deportes por entorno

> **Estado:** decisiones tomadas (2026-12-09), nada implementado.
> Objetivo: que crear un entorno nuevo sea simple. Hoy cada función se activa con `FEATURE_<CLAVE>_USERS`; la meta es que casi no queden flags y que lo único que distinga un entorno sea `ENABLED_SPORTS`.

## Decisiones

### Deportes
- Nueva variable global `ENABLED_SPORTS` (lista separada por comas de `strength`, `swim`, `bike`, `run`). Sin valor = los cuatro.
- Es la **única fuente de verdad** de los deportes: por entorno, no por equipo ni por usuario.
- Cada deporte es independiente. Se elimina el concepto `endurance` (flag y modo del equipo).
- Mesociclos, planes, temporada, calendario, dashboard del coach y zonas son base del sistema: **no dependen** de qué deportes estén habilitados (también funcionan con solo fuerza).
- Los datos de un deporte apagado no se borran: solo quedan ocultos y bloqueados.

### Flags
| Flag | Decisión |
|---|---|
| `endurance` | Se elimina; lo reemplaza `ENABLED_SPORTS` |
| `seasons`, `coach_dashboard`, `training_plans`, `scheduled_sessions`, `mcp` | Siempre activos (sin flag) |
| `evaluation`, `progress` | Siempre activos |
| `share_links` | Siempre activo |
| `ai_generator`, `ai_routine_tweaks` | Se elimina la función por completo (la sustituye el MCP), incluidas `AI_ROUTINES_TEAM_IDS` y `AI_ROUTINES_USERS` |
| `team_appearance` | Se elimina la función |
| `groups` | Se elimina (sin interfaz desde 2026-12-07) |
| `FEATURE_ALL_USERS` y todas las `FEATURE_*_USERS` | Desaparecen, junto con `lib/features.ts`, `features.mine` y `FeatureGate` |
| Diseño viejo del coach y modo clásico (`team.sport_mode`) | Se borra: el portal nuevo es el único |

## Estado (2026-12-09): ejecutado
Las cinco fases están hechas. Las columnas/tablas de BD (`sport_mode`, branding, `team_group`) se dejaron sin uso (sin migración destructiva). Ver [feature-flags.md](feature-flags.md).

## Fases propuestas
1. **`ENABLED_SPORTS`**: módulo compartido, aplicado en API, MCP, web y móvil; reemplaza `endurance`.
2. **Flags a siempre activos**: quitar `assertFeature`/`useFeature` de `training_plans`, `scheduled_sessions`, `seasons`, `coach_dashboard`, `mcp`, `evaluation`, `progress`, `share_links`.
3. **Eliminar funciones**: IA de rutinas (generador y ajustes), apariencia del equipo, grupos.
4. **Diseño viejo y modo clásico**: borrar páginas clásicas y `sport_mode` (migración).
5. **Limpieza final**: quitar `features.ts`, `FEATURE_*` de Railway, `.env.example`, docs (`feature-flags.md`, `deploy.md`, `funcionalidades.md`).

## Por revisar antes de ejecutar
- Variable huérfana `MOBILE_APP_ORIGINS` en testing (no aparece en el código).
- Migraciones: quitar columnas o tablas (`team_group`, `sport_mode`, branding) o dejarlas sin uso.
- Los datos de rutinas de evaluación y sesiones de deportes apagados siguen en la BD.
