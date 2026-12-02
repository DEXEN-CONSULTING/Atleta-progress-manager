# Handoff — Multideporte, fase 1

> Para retomar este trabajo en una sesión nueva. **Última actualización:** 2026-12-02 (P1, P2 y P3a hechos).

## Dónde está todo

- **Rama:** `claude/affectionate-wright-kjej7k` (sale de `master`). Documentación y, desde 2026-12-02, el paquete P1 (modelo) implementado.
- **Documentos** (léelos en este orden):
  1. [decisiones.md](decisiones.md): 31 decisiones cerradas (D1–D31). No se vuelven a discutir salvo que el dueño lo pida.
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

## Siguiente paso

**P3b**: devolver `estimate` (y `render`) en las lecturas de rutinas y sesiones **usando `getEffectiveZones`** del atleta (y convertir `%FTP` a W, D22a); `sessions.*` devolverá `discipline`. **P3c**: `completeMySession` con RPE y comentario (migración: columna `comment` y CHECK de `rpe`). **P3d**: `insights.athleteWeek`. Después: P4 (MCP, el más importante para el cliente) → P5/P6 (app y web, con `design-preview` antes) → P7 (piloto).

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
decisiones.md están cerradas. Empieza por P3b (estimate y render en las lecturas) del plan de la fase 1 (P1, P2 y P3a ya están hechos): muéstrame un plan
corto de implementación antes de escribir código.
```
