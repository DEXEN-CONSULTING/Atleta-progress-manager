# Handoff — Multideporte, fase 1

> Para retomar este trabajo en una sesión nueva. **Última actualización:** 2026-12-02.

## Dónde está todo

- **Rama:** `claude/affectionate-wright-kjej7k` (sale de `master`). Hasta ahora solo hay documentación; no hay código.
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

## Siguiente paso

Implementar **P1 — Modelo** (`plan-fase-1.md` §3 y §7):
1. Enum y columna `discipline` en `routine` y `training_session` (default `strength`), con migración
   (ver `docs/migraciones.md`).
2. Schema zod del contenido de resistencia (`v: 2`) en `apps/api/src/services/` y unión con el v1 actual
   (`routine-content-schema.ts`). Strength solo v1; resistencia solo v2.
3. Módulo puro compartido (en `packages/`) con `estimate(content, zones?)` y `render(content, zones?)`, más
   pruebas unitarias con los ejemplos de `notacion.md` y los de AIYM (`4 × 25 m Z4 · desc. 20 s`,
   `2 × (5 × 300 m …)`, salida `c/1:45`).
4. Todo detrás del flag nuevo `endurance` (`apps/api/src/lib/features.ts`, ver `docs/feature-flags.md`).

Después: P2 (zonas) → P3 (API de sesiones) → P4 (MCP, el más importante para el cliente) → P5/P6 (app y web, con
`design-preview` antes) → P7 (piloto).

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
decisiones.md están cerradas. Empieza por el paquete P1 (modelo) del plan de la fase 1: muéstrame un plan
corto de implementación antes de escribir código.
```
