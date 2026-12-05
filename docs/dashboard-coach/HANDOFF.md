# Traspaso — Dashboard del coach

> **Fecha:** 2026-12-03. **Rama:** `claude/affectionate-wright-kjej7k`.
> **Estado:** **F0 hecha** (T0.1–T0.4, commits `0fffc48`, `74b170d`, `f582a68`, `709b3f6`). Decisiones V1–V59 en [vision.md](vision.md). Siguiente: F1, F2 y F3 en paralelo.

## Cómo se trabaja

- **Todo el desarrollo se delega a agentes Sonnet**, uno por tarea acotada (Agent con `model: sonnet`), para
  ahorrar contexto y tokens. La sesión principal define, revisa y decide; no implementa.
- Antes de tocar una feature: revisar [../funcionalidades.md](../funcionalidades.md); al terminar, actualizarlo con la fecha.
- Otro agente trabaja **multideporte** (P5 app, P6 web). Este dashboard **absorbe P6** (semana del atleta y zonas
  en la web): coordinar antes de implementar para no duplicar pantallas. Decisiones D1–D52 en
  [../multideporte/decisiones.md](../multideporte/decisiones.md).

## Lo decidido (resumen; el detalle y el porqué están en vision.md)

| Pieza | Elección | Decisiones | Vista previa |
|---|---|---|---|
| Inicio + Expediente | Inicio de A con toggle Lista/Semana; Expediente de C (Semana · Plan · Zonas · Historial); selector de atletas de B plegado; acento azul; barra lateral con etiquetas; móvil rápido y limitado | V1–V18 | [dashboard-coach](https://claude.ai/artifact/1hBxHgx4sqLwtMW8aDxjxM) |
| Constructor de mesociclos | Layout B + curva de carga diaria de C; 3 orígenes (plantilla, cero, IA por MCP); panel lateral de sesión; carga solo informativa; copia editable por atleta | V19–V24 | [constructor](https://claude.ai/artifact/QpHW6w29u16yy43MY5mDB3) |
| Línea de temporada | Vista de equipo + atleta; atleta: B (carga protagonista) en escritorio, C (vertical) en móvil; prioridad A/B/C; test propone zonas; carga programada vs hecha; fases en grises | V25–V30 | [temporada](https://claude.ai/artifact/EzaE1r6fywq9pWQ2UyXkHZ) |
| Biblioteca de plantillas | Una biblioteca filtrada por nivel; personal + publicar al equipo; editar no cambia lo asignado; filtros disciplina/fase/duración con curva; vista B (lista + panel) con cambio a C (jerarquía) | V31–V35 | [biblioteca](https://claude.ai/artifact/7eHSSYYtBJ3Pagc72Sfujf) |
| Zonas del atleta | Tres disciplinas en una vista; referencia recalcula + ajuste manual marcado; historial como gráfica + comparar 2 versiones; vista de equipo con "zonas viejas" (>8 sem); nº de zonas por equipo; vista B (tabla) + barra a escala de C | V36–V41 | [zonas](https://claude.ai/artifact/LdNTjkDfLpYA38K41RuxxT) |

Las vistas previas son privadas. Copia del HTML de cada una en [previews/](previews/) (abre directo en el
navegador; son maquetas con datos falsos, no código de producción). En cada archivo hay varias opciones: la
elegida es la de la tabla de arriba.

Sistema visual (§4 de vision.md): lienzo `#EEEEEC`, tarjetas `#FFF`, tinta `#111`, secundario `#56564F`,
acento `#2D62EE`; disciplinas Fuerza `#7B3FC4`, Natación `#0B8EA0`, Ciclismo `#D02F6B`, Carrera `#E0601E`;
zonas Z1–Z8 `#C6DDF0 #8EBFE3 #E5D77E #F3B95F #EE8A48 #DD5F37 #BF3A2F #8A1C2B`; fases en rampa de grises;
estados por forma (lleno ✓, anillo, anillo punteado, ✕); Inter + Barlow Condensed; radio 24 px; píldoras.

## Cerrado el 2026-12-03

| Pieza | Elección | Decisiones | Documento |
|---|---|---|---|
| Historial del expediente | A (línea de semanas) con detalle de B | V42 | [previews/historial-expediente.html](previews/historial-expediente.html) |
| Ajustes del equipo | C (maestro-detalle); ECOs editables y versionadas; nº de zonas 5/7/8 con confirmación | V43–V46 | [previews/ajustes-equipo.html](previews/ajustes-equipo.html) |
| Modelo de datos | Temporada por atleta, eventos del equipo, tests, plantillas sobre lo existente | V47–V53 | [modelo-datos.md](modelo-datos.md) |
| Plan por fases | F0–F5, tareas para agentes Sonnet, coordinado con P5/P6 | V54–V55 | [plan-implementacion.md](plan-implementacion.md) |

**Siguiente paso:** el dueño autoriza empezar el código; se avisa al agente de multideporte (P6 queda absorbido) y
se lanza F0.

## Dependencias externas

- **Tabla de puntajes ECOs** del cliente (o captura por equipo, V12). Sin ella se muestra sRPE.
- **Editor manual de resistencia** (V6) reabre D17.
- Vista previa sin usar, opcional borrar: https://claude.ai/artifact/8SghGCVAgcjK77i7y2ueKP (lienzo vacío).

## Avance (2026-12-03)

- **F0 completa, pruebas verdes:** flag `coach_dashboard`, cascarón `/teams/[teamId]/coach`, componentes base y hoja interna `/coach/componentes`, `eco()` en `packages/endurance`, tabla `team_load_model` (**migración 0011**) y router `loadModel.*`.
- **Para multideporte:** se agregó la migración 0011 (la última pasa a ser 0011), el router `loadModel` y el campo `discipline` en `EnduranceEstimate` (aditivo). No cambió `insights.athleteWeek`, `zones.*` ni `plans.*`. Próximas fases tocarán: F1 `dashboard.*` e `insights.athleteHistory`; F2 solo UI de Ajustes; F3 columnas de plantillas (migración 0012).
- **Deuda menor:** `loadModel` valida con zod propio; sustituir por `validateLoadModel` de `@atleta/endurance` y reusar `pickLoadModel`.
- **No verificado:** el cascarón y la hoja de componentes no se han visto en navegador.

## Aviso a multideporte — F1/F2/F3 (2026-12-03)
Lanzadas en paralelo. Solo se AGREGAN endpoints/tablas; `insights.athleteWeek`, `zones.*`, `plans.*` mantienen contrato.
- T1.1: router nuevo `dashboard.home` (lee `athleteWeek`). T2.1: UI `/coach/ajustes` (usa `loadModel.*`). T3.1: migración **0012** (columnas `kind/visibility/level/phase/published_*` en `training_plan` y `routine`) + filtros opcionales en `plans.list`/`routines.list`.
- Migración 0012 reservada por T3.1; quien migre después usa 0013+.

## T1.1 hecha (2026-12-03)
- `dashboard.home({teamId})` (solo coach, flag `endurance`; `routers/dashboard.ts` + `services/dashboard-home.ts`): `{today, week, loadMethod, pendings[], athletes[]}`; cada atleta trae `sessions`, `compliance`, `load` (ECO con `eco()`/`pickLoadModel`, o sRPE sin modelo), `mesocycle` y `attention`. Usa `insights.athleteWeek` por atleta sin cambiar su contrato.
- Pendientes: `missed_session`, `high_rpe` (RPE ≥ 9), `new_comment` (hoy/ayer), `no_plan_next_week`, `no_zones`. Pruebas: `test/services/dashboard-home.test.ts` y `test/integration/dashboard-home.itest.ts`.

## T3.1 hecha (2026-12-03)
- Migración **0012 tomada** (`0012_closed_tomas`): `training_plan` +`kind`(meso|week), `visibility`(personal|team), `published_at/by`, `level`, `phase` (enum `season_phase_kind`, reusable en F4); `routine` +`visibility`, `published_at/by`. Defaults dejan lo existente igual; siguiente migración: 0013.
- `plans.list` y `routines.list` ganan filtros opcionales (`kind/visibility/level/phase/published`; routines solo `visibility/published`); sin filtros, igual que antes.

## Aviso a multideporte — T4.1 migración de temporada (2026-12-03)
- **La migración `0013_skinny_slipstream` está tomada** (la última pasa a ser 0013; quien mergee después regenera la suya).
- Agrega tablas `season`, `season_phase`, `team_event`, `season_event`, `athlete_test`, `season_template` y las columnas `training_plan_assignment.season_id` (FK set null) y `.phase`. Enums nuevos: `season_status`, `event_modality`, `event_priority`, `athlete_test_kind`, `athlete_test_status` (reusa `season_phase_kind`). Solo aditiva; no cambia contratos. Flag nuevo `seasons` (exige `endurance` + `training_plans`).
- En BD: una sola A por temporada (índice único parcial), CHECKs de fechas y de fuerza en tests. Sin traslape de fases queda para la API (T4.2): un EXCLUDE exige `btree_gist`.

## T4.2 hecha — API de temporada (2026-12-03)
- Flag `seasons`; coach escribe, atleta lee lo suyo. `seasons.{list,get,create,update,archive,setPhases,upsertPhase,removePhase}` (fases sin traslape y dentro de la temporada; `get` trae fases, eventos y tests), `events.{list,create,update,delete,assign,unassign}` (una sola A por temporada: `CONFLICT`).
- `tests.{list,get,schedule,update,recordResult,cancel,delete}`: fuerza prohibida; el resultado debe traer el dato del tipo (ftp, ritmo de umbral, css, FC máx.). Proponer zonas desde el test queda para T4.3.
- Reglas puras en `services/season-rules.ts`, acceso en `services/seasons.ts`; pruebas `test/services/season-rules.test.ts` y `test/integration/seasons.itest.ts`.

## Aviso a multideporte — T4.3/T4.4 (2026-12-03)
Lanzadas en paralelo. T4.3 solo AGREGA a `tests.*` (`proposeZones`, `confirmZones`) y usa `zones.set`/versiones sin cambiar `zones.*`; T4.4 es solo UI (`/coach/temporada`). Sin migración nueva (siguiente: 0014). `insights.athleteWeek`, `zones.*` y `plans.*` mantienen contrato.

## Aviso a multideporte — T4.3/T4.4 hechas; T4.5 (2026-12-03)
- T4.3: `tests.proposeZones` y `tests.confirmZones` (solo agregados; `zones.*` igual; `saveZoneSet` gana un parámetro opcional de transacción). T4.4: UI `/coach/temporada` y `/coach/temporada/atleta/[athleteId]`.
- T4.5 (en curso): router nuevo `seasonTemplates.*` y botones en la vista de temporada; sin migración (la tabla `season_template` ya está en 0013).

## T4.5 y T5.1 hechas (2026-12-03)
- T5.1: herramientas MCP `list_seasons`, `create_season`, `create_event`, `schedule_test`, `record_test_result` (flag `seasons`), guía `atleta://guia/periodizacion-temporada` y prompt `periodizar_hacia_atras_desde_a`. Solo agregan; contratos y migraciones sin cambio. `tools/list` queda a 21 caracteres del tope de 80.000 de la prueba: cualquier herramienta nueva exige recortar descripciones o subir el tope.

## Rediseño UI (2026-12-05)
- **Qué cambió:** portal único del coach (`coach_dashboard`) con Inicio, Atletas (directorio), Expediente, Biblioteca (Entrenamientos/Planes/Ejercicios; Explorar absorbido), Planificación (Temporada, Semana del equipo, Constructor), Asignados, Miembros, Zonas y Ajustes. "Modo del equipo" clásico/multideporte por equipo (migración 0014, `teams.setSportMode`; multideporte exige `endurance`). Un 429 ya no cierra la sesión; `routines.page` y `exercises.catalogPage` paginan en servidor. Seed demo `SEED_DEMO_MULTISPORT`. Estado en [funcionalidades.md](../funcionalidades.md) (por pulir) y auditoría en [auditoria-ui.md](auditoria-ui.md) sección 6.
- **Forma de trabajo:** un orquestador y agentes Sonnet; cada agente debe pasar `next build` antes de commitear y commitea con rutas explícitas (nunca `git add -A`, stash ni reset), porque varios agentes commitean a la vez.
- **Cuentas demo:** `coach.club@atleta.com` (Demo Club Triatlón) y `coach.nuevo@atleta.com` (coach vacío, primera visita); contraseña `12345678`.
- **Entorno:** en el entorno multideporte de Railway está `FEATURE_ALL_USERS="*"`.
- **Pendiente:** Asignados sin "reprogramar"; Atletas en equipos clásicos solo con nombre y búsqueda; "RPE medio" sin RPE esperado; crear mesociclo crea un plan vacío de 4 semanas.

