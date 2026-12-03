# Plan de implementación — Dashboard del coach

> **Estado:** plan cerrado, **no iniciado** (ver reglas de coordinación abajo). **Fecha:** 2026-12-03.
> Visión: [vision.md](vision.md) · Datos: [modelo-datos.md](modelo-datos.md) · Multideporte: [../multideporte/plan-fase-1.md](../multideporte/plan-fase-1.md).

## 1. Cómo se ejecuta

- **Una tarea = un agente Sonnet** (`Agent` con `model: sonnet`), con su propio prompt acotado. La sesión principal
  define, revisa el diff y decide; no implementa.
- Cada tarea termina con: pruebas verdes (`pnpm` del paquete tocado), `docs/funcionalidades.md` actualizado si cambió
  el estado de una feature, y commit en su rama. Sin hacer merge a `testing`/`master` por su cuenta.
- **Pantallas nuevas:** la vista previa ya está elegida (HTML en [previews/](previews/)); el agente la usa como
  especificación visual y **no** vuelve a ofrecer `design-preview` salvo que la tarea cree una pantalla no cubierta.
- Todo detrás del flag `coach_dashboard` (UI) o `seasons`/`endurance` (API). Sin flag, la app queda idéntica.
- **No se toca código de la app hasta que el dueño lo indique** (instrucción vigente 2026-12-03).

## 2. Coordinación con multideporte (V54)

| Tema | Regla |
|---|---|
| **P6 (web)** | **Absorbido** por F1. Multideporte no implementa semana del atleta, zonas ni ficha de solo lectura en la web; las entrega F1 (T1.3, T1.5, T1.6) |
| **P5 (app atleta)** | Sigue en su carril sin cambios; este plan no lo toca. La app leerá temporada/eventos después (no hay pantalla de atleta, V5) |
| **API de P3 y MCP de P4** | Contrato congelado: este plan **solo agrega** endpoints. Cualquier cambio a `insights.athleteWeek`, `zones.*` o `plans.*` se negocia primero |
| **Editor manual de resistencia (1b / D17)** | Lo construye **F3 (T3.3)** como panel lateral del constructor (V6, V20). Multideporte no lo hace aparte |
| **MCP** | Las herramientas de temporada las agrega F5 siguiendo D45 (schemas compactos) y el patrón de flags de D51/D52 |
| **Migraciones** | Serializadas por orden de merge; quien mergee segundo regenera su número (hoy la última es `0010`) |
| **Comunicación** | Antes de empezar cada fase se avisa al agente de multideporte con la lista de endpoints y tablas que tocará |

## 3. Fases y tareas

Dependencias: `F0 → F1`, `F0 → F2`, `F0 → F3`, `F3a → F4`, `F4 → F5`. **F1, F2 y F3 pueden ir en paralelo.**

### F0 · Cimientos (sin pantallas de datos)

| Tarea | Entregable | Hecho cuando |
|---|---|---|
| T0.1 Tokens y cascarón | Variables CSS del sistema visual (§4 de vision.md), fuentes, barra lateral con etiquetas (V18), ruta `/coach` detrás de `coach_dashboard` | Se ve el cascarón vacío con el flag; sin flag nada cambia |
| T0.2 Componentes base | Píldora, tarjeta, número héroe con delta, estados por forma, barra de zonas, gráficas SVG (barras programado/hecho, línea, lollipops), todos con prueba visual | Hoja de componentes en una ruta interna |
| T0.3 `eco()` | Función pura en `packages/endurance` + pruebas (versión por fecha, zona fuera de tabla = `estimated`, fuerza sin factor) | Pruebas verdes |
| T0.4 `team_load_model` | Migración + `loadModel.get/set/previewZoneChange/remap` + pruebas de CHECKs y versión vigente | API probada |

### F1 · Inicio y Expediente (absorbe P6)

| Tarea | Entregable |
|---|---|
| T1.1 `dashboard.home` | Pendientes del día (V14) y lista de atletas con cumplimiento, carga hecha/programada y semana del meso, reutilizando `athleteWeek` |
| T1.2 Inicio | Números héroe, "¿Quién te necesita hoy?", tabla con alternador Lista/Semana |
| T1.3 Expediente · Semana | Cabecera, tres números héroe, semana L–D, zonas, totales y voz del atleta (V15); selector de atletas plegado (V16) |
| T1.4 Expediente · Plan | Plan activo del atleta y semanas del mesociclo |
| T1.5 Expediente · Zonas + vista de equipo | Tabla unificada con barra a escala (V36–V41) sobre `zones.*`; "zonas viejas" |
| T1.6 Ficha de sesión (solo lectura) | En Asignados y detalle de plan/rutina |
| T1.7 `insights.athleteHistory` + Historial | Endpoint + pestaña, opción **A con detalle de B** (V42) |
| T1.8 Móvil | Consulta y acciones rápidas (V9) |

### F2 · Ajustes del equipo (carga y zonas)

| Tarea | Entregable |
|---|---|
| T2.1 Ajustes · shell | Maestro-detalle con tarjetas de estado (V43), enlace a Miembros (V44) |
| T2.2 Carga ECOs | Tabla de puntajes y factores, estado vacío (sRPE), vista previa en vivo (V45) |
| T2.3 Nº de zonas | Diálogo de confirmación con impacto y remapeo (V46); marca "por actualizar" |
| *(T2.4 Plantillas publicadas va en F3)* | |

### F3 · Plantillas y constructor

| Tarea | Entregable |
|---|---|
| **T3.1 (F3a)** Migración | Columnas de §3 de modelo-datos (`kind`, `visibility`, `level`, `phase`, `published_*`); filtros en `plans.list`/`routines.list` |
| T3.2 Biblioteca | Lista + panel, cambio a jerarquía, filtros disciplina/fase/duración con curva (V31–V35), publicar/despublicar |
| T3.3 Constructor | Semana con zoom + curva diaria, panel lateral, **editor manual de resistencia** (V6, V19–V24), carga informativa |
| T3.4 Aplicar a atletas | Copia editable por atleta sobre `plans.schedule` (V22) |
| T2.4 Plantillas publicadas (Ajustes) | Lista con despublicar y "quién la usa" |

### F4 · Temporada (macro, competencias, tests)

| Tarea | Entregable |
|---|---|
| T4.1 Migración | `season`, `season_phase`, `team_event`, `season_event`, `athlete_test`, `season_template` + columnas de asignación |
| T4.2 API | `seasons.*`, `events.*`, `tests.*` con permisos, una sola A, sin traslape de fases |
| T4.3 Test → zonas | Proponer, confirmar y versionar zonas desde el test (V27) |
| T4.4 Línea de tiempo | Equipo y atleta (B escritorio, C móvil), carga programada vs hecha (V25–V30) |
| T4.5 Plantilla de temporada | Crear desde una temporada y aplicar a atletas |

### F5 · MCP y piloto

| Tarea | Entregable |
|---|---|
| T5.1 MCP | `list_seasons`, `create_season`, `create_event`, `schedule_test`, guías y prompt de periodización hacia atrás desde la A |
| T5.2 Piloto (P7) | Un coach y 3–5 atletas con un mesociclo y una temporada reales; ajustar con lo aprendido |

## 4. Criterios de terminado del rediseño

1. El coach abre **Inicio**, ve quién lo necesita, entra al Expediente de un atleta y revisa Semana, Plan, Zonas e
   Historial sin salir de la web.
2. El equipo captura su tabla de ECOs (o ve sRPE) y cambia el nº de zonas con aviso de impacto.
3. El coach arma un mesociclo desde plantilla, lo edita (incluida resistencia) y lo asigna: cada atleta recibe copia.
4. El coach arma una temporada con competencias A/B/C y tests, y un test confirmado deja zonas nuevas versionadas.
5. Todo con el flag apagado deja la app sin cambios.

## 5. Riesgos

| Riesgo | Mitigación |
|---|---|
| Colisión con multideporte en archivos y migraciones | Reglas de §2; avisar antes de cada fase; contrato de API congelado |
| Tabla de ECOs del cliente no llega | La carga se muestra como sRPE (V12); el modelo no depende de la tabla |
| F3 es la fase más grande (editor de resistencia) | Partir T3.3 en panel de sesión y edición de pasos si el agente se queda sin contexto |
| Temporadas por atleta se vuelven pesadas con 40 atletas | Vista de equipo solo lee fases, eventos y carga semanal agregada; índices por `(team_id, status)` |
