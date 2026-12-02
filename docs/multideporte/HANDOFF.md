# Handoff — Multideporte, fase 1

> Para retomar este trabajo en una sesión nueva. **Última actualización:** 2026-12-02 (P1 hecho).

## Dónde está todo

- **Rama:** `claude/affectionate-wright-kjej7k` (sale de `master`). Documentación y, desde 2026-12-02, el paquete P1 (modelo) implementado.
- **Documentos** (léelos en este orden):
  1. [decisiones.md](decisiones.md): 17 decisiones cerradas (D1–D17). No se vuelven a discutir salvo que el dueño lo pida.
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

## Siguiente paso

**P2 — Zonas** (`plan-fase-1.md` §3.4 y §7): tabla `athlete_zone_set` con migración, router `zones.*`,
plantilla por defecto del equipo (8 zonas) y pruebas; conectar la tabla con `estimate`/`render` (que ya reciben
las zonas por parámetro). Después: P3 (API de sesiones: adaptar consumidores a `v1 | v2`, exigir el flag) →
P4 (MCP, el más importante para el cliente) → P5/P6 (app y web, con `design-preview` antes) → P7 (piloto).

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
decisiones.md están cerradas. Empieza por el paquete P2 (zonas) del plan de la fase 1 (P1 ya está hecho): muéstrame un plan
corto de implementación antes de escribir código.
```
