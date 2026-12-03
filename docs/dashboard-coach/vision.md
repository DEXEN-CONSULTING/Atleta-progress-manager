# Visión — Dashboard del coach

> **Estado:** visión acordada, sin implementar. **Fecha:** 2026-12-03.
> **Siguiente paso:** ver [HANDOFF.md](HANDOFF.md).

## 1. Por qué

Atleta pasa de "crear y asignar entrenamientos" a **planificar mesociclos y monitorear atletas** (fuerza y
resistencia). Hoy el coach no tiene inicio: `/dashboard` redirige a la lista de Entrenamientos, y los datos de
monitoreo que ya calcula la API (`insights.athleteWeek`, `zones.*`, `plans.estimate`) solo los usa la IA por el
conector MCP. El dashboard es la pantalla que convierte esos datos en decisiones del coach.

**Principio rector:** cada número responde a una decisión del coach. Si un dato no cambia lo que el coach va a
hacer, no aparece.

## 2. Decisiones cerradas

| # | Tema | Decisión | Por qué |
|---|---|---|---|
| V1 | Escala | Diseñar para 10–40 atletas por coach | Rango real esperado; obliga a listas densas y escaneables en vez de tarjetas grandes por atleta |
| V2 | Disciplinas | Fuerza (universal: gimnasio, calistenia…) + natación, ciclismo, carrera y sus combinaciones (triatlón, duatlón) | La fuerza sirve a todos los deportes; la resistencia es lo que pide el cliente piloto |
| V3 | Carga | **ECOs** como métrica principal; **sRPE** (RPE × duración) como dato secundario | Es el método del cliente (AIYM). Mientras no exista la tabla de puntajes por zona (D8), se muestra sRPE en el lugar de ECOs, sin inventar números |
| V4 | Datos | Solo datos de entrenamiento que existen. Sin sueño, FC en reposo, bienestar ni tarjetas sin datos | Precisión falsa = desconfianza |
| V5 | Identidad | El coach estrena identidad visual; debe sentirse la misma marca (se conserva el logo del anillo PR). El atleta se decide después | La vista del coach es la que más cambia y la de menor riesgo para probar |
| V6 | Planificación | Constructor completo de mesociclos en la web, con plantillas y todo editable, incluida la **edición manual de sesiones de resistencia** (antes aplazada a fase 1b por D17) | El coach debe poder ajustar sin depender de la IA |
| V7 | Jerarquía | Macrociclo → mesociclo → semana → día → sesión, con línea de tiempo de temporada (competencias y tests), como AIYM | Hoy el nivel más alto es el plan de 1–16 semanas; se agrega el macro |
| V8 | Plantillas | De macro, meso y semana; filtrables por modalidad, distancia y nivel | Así trabaja el cliente ("triatlón sprint, nivel B") |
| V9 | Dispositivos | Escritorio: todo. Móvil: consulta y acciones rápidas (pendientes y comentarios, semana de un atleta, mover o cancelar una sesión de hoy). El constructor no va en móvil | Planificar es trabajo de escritorio; revisar es de bolsillo |
| V10 | Tema | Claro primero; el oscuro se deriva después | La referencia y el uso prolongado con datos densos |
| V11 | Tipografía | Inter (números tabulares) para UI y datos; Barlow Condensed solo para números héroe y títulos | Inter ya está y es casi la grotesca de la referencia; Barlow conserva el aire de "marcador" de la marca |
| V12 | ECOs sin tabla | Cada equipo podrá capturar su tabla de puntajes por zona; sin tabla se muestra sRPE | No bloquea el diseño ni impone un método |
| V13 | Mapa del cuerpo | Opcional: grupos musculares cargados en fuerza (los ejercicios ya tienen zonas del cuerpo). Se valida en la vista previa | Es la figura de la referencia, pero con datos reales |

## 3. Arquitectura de información (coach)

1. **Inicio — "¿quién me necesita hoy?"**: pendientes del día (sesión no hecha, RPE muy por encima de lo
   planeado, comentario nuevo, atleta sin plan la próxima semana, atleta sin zonas) y lista de atletas con
   cumplimiento de la semana, carga hecha contra programada, semana del mesociclo y marcador de atención.
2. **Atletas → Expediente del atleta**: pestañas Semana · Plan · Zonas · Historial.
3. **Planificación**: línea de tiempo de temporada, constructor de mesociclos (semana × día, arrastrar
   sesiones, carga por semana en vivo) y plantillas.
4. **Biblioteca**: entrenamientos y ejercicios (Explorar puede integrarse aquí).
5. **Equipo**: miembros, invitaciones, ajustes.

## 4. Lenguaje visual

Referencia: "Health Records Dashboard" de Orbix Studio (Muzli). Lo que funciona y adoptamos:

- **Números héroe** grandes con etiqueta pequeña, siempre con **delta** contra la semana anterior.
- **Foco y contexto:** casi todo en gris; el color señala lo importante (la semana actual, el dato fuera de lo esperado).
- Tarjetas blancas sobre fondo gris claro, separadas por **tono, no por sombras**, radio grande (~24 px).
- Mosaico de tamaños distintos: el tamaño comunica jerarquía.
- Todo lo interactivo es **píldora**; el CTA principal es negro con flecha.

Lo que corregimos o descartamos: textos gris pálido sin contraste (todo pasa WCAG AA), barra lateral de solo
iconos con siglas (icono + etiqueta en escritorio, barra inferior en móvil), figuras decorativas, decimales
falsos y tarjetas sin datos.

### Regla de color

Conviven tres sistemas y no se mezclan:

| Sistema | Tipo | Dónde aparece |
|---|---|---|
| Disciplina (fuerza, natación, ciclismo, carrera) | Categórico | Chips, puntos y series de gráficas |
| Zona (Z1–Z8) | Rampa secuencial frío → caliente | Solo dentro de gráficas de intensidad |
| Estado (hecho, pendiente, saltado, no hecho) | Forma + icono, además del color | Calendario, listas, lollipops |

El chrome de la interfaz es monocromo; el color vive en los datos. El acento de marca se reserva para acciones y
atención y no coincide con ninguna disciplina. El acento se elige entre las tres direcciones de la vista previa.

### Traducción de la referencia al Expediente

| Referencia | Atleta |
|---|---|
| Analytics (barras + pestañas) | Carga por semana del mesociclo: programado en gris, hecho encima, semana actual resaltada. Pestañas Carga · Volumen · Intensidad · Cumplimiento |
| Oxygen 97.5 % | Cumplimiento de la semana con delta |
| 89 bpm | RPE medio contra lo esperado |
| Wellness | Totales de la semana: horas, km y sesiones por disciplina |
| Tarjeta con el cuerpo | Distribución por zona, programado contra hecho (o mapa muscular, V13) |
| Lollipops L–D | Carga diaria: relleno = hecho, hueco = pendiente, color = disciplina |
| Take a breath | La voz del atleta: último comentario con RPE y fecha |

## 5. Dirección elegida (2026-12-02)

Vista previa: https://claude.ai/artifact/1hBxHgx4sqLwtMW8aDxjxM (opción D).

Se mostraron tres direcciones: **A — Bento fiel** (mosaico cercano a la referencia), **B — Centro de mando**
(lista + panel, master-detail) y **C — Semana primero** (matriz atletas × días, expediente alrededor del
calendario). Se eligió una combinación, **D**:

| # | Decisión | Por qué |
|---|---|---|
| V14 | **Inicio de A**: números héroe del equipo, "¿Quién te necesita hoy?", cumplimiento por atleta y tabla de atletas con alternador **Lista / Semana** (la matriz atletas × días de C) | El bento da el estado del equipo de un vistazo; la matriz conserva la lectura por semana sin otra pantalla |
| V15 | **Expediente de C**: mesociclo arriba, tres números héroe (cumplimiento, RPE, carga), la semana L–D como eje y abajo zonas, totales y la voz del atleta | El coach piensa en semanas de plan; los números quedan arriba para no perder la lectura rápida |
| V16 | **Selector de atletas de B** en el expediente, ordenado por atención y con cumplimiento, **plegado por defecto** | Permite pasar de un atleta a otro sin volver al Inicio, sin quitarle espacio a la semana |
| V17 | **Acento azul** (`#2D62EE`, texto blanco, 5.1:1) | Continuidad de marca, contraste AA y no compite con Carrera (naranja) ni con las zonas cálidas, como el dorado |
| V18 | Navegación lateral con icono y etiqueta (Inicio · Atletas · Planificación · Biblioteca · Equipo); en móvil, barra inferior | Las etiquetas evitan el defecto críptico de la referencia y de AIYM |

Paleta de datos propuesta en la vista previa: Fuerza `#7B3FC4`, Natación `#0B8EA0`, Ciclismo `#D02F6B`,
Carrera `#E0601E`; zonas Z1–Z8 de `#C6DDF0` a `#8A1C2B`; chrome `#EEEEEC` / `#FFFFFF` / `#111111` / `#56564F`.
Estados por forma: relleno con ✓ hecho, anillo pendiente, anillo punteado saltado, ✕ no hecho.

**Siguiente:** diseñar el constructor de mesociclos (Planificación).

## 6. Dependencias y pendientes

> **Forma de trabajo:** todo el desarrollo se delega a agentes Sonnet, uno por tarea acotada, para ahorrar contexto y tokens. Esta conversación define la visión y revisa lo entregado.

- **Tabla de puntajes ECOs** del cliente (o captura por equipo, V12). Fórmula en [../multideporte/aiym.md](../multideporte/aiym.md) §3.1.
- **Macrociclo y competencias/tests** no existen en el modelo (V7): requiere diseño de datos.
- **Editor manual de resistencia** (V6) reabre D17.
- Este dashboard absorbe el P6 de [../multideporte/plan-fase-1.md](../multideporte/plan-fase-1.md) (semana del atleta y zonas en la web).
- Coordinar con el trabajo en curso de multideporte (P5/P6) para no duplicar pantallas.

## 7. Constructor de mesociclos (decisiones 2026-12-02)

| # | Decisión | Por qué |
|---|---|---|
| V19 | Un mesociclo nace de tres formas con el mismo peso: **desde plantilla** (filtrada por modalidad, distancia y nivel), **desde cero** o **con IA desde el conector MCP** (lo que crea la IA aparece en la web como cualquier otro) | La IA vive en el cliente MCP del coach; la web no duplica un chat |
| V20 | El editor de cada sesión se abre en un **panel lateral** sin salir del calendario | El coach no pierde el contexto de la semana al editar |
| V21 | La carga semanal en vivo **solo informa** (ECOs, volumen y zonas por semana); sin objetivos ni alertas por ahora | Menos configuración; los avisos se pueden sumar después |
| V22 | Al aplicar un mesociclo a atletas, **cada atleta recibe su copia editable** | Encaja con el modelo actual: lo asignado es una copia y editarlo no toca la plantilla ni a otros atletas |
| V23 | Layout elegido: **semana con zoom** (opción B de https://claude.ai/artifact/QpHW6w29u16yy43MY5mDB3) más la **curva de carga diaria** de la opción C arriba: barras de ECOs por día, línea de media de 7 días, la semana elegida resaltada y clic para ir a ella. Debajo, la tira de semanas (ECOs, horas, sesiones), la semana L–D en grande y el resumen de carga, disciplinas y zonas | Mismo lenguaje que el Expediente; la curva conserva la visión de la periodización completa sin la rejilla apretada |
| V24 | Mientras el panel de edición está abierto, la barra lateral se encoge a iconos (modo enfoque) | Sin eso la semana no cabe junto al editor en 1200 px |

## 8. Línea de temporada (decisiones 2026-12-02)

Vista previa: https://claude.ai/artifact/EzaE1r6fywq9pWQ2UyXkHZ (vista del atleta elegida: B en escritorio, C en móvil).

| # | Decisión | Por qué |
|---|---|---|
| V25 | Dos vistas: **equipo** (un carril por atleta, fila de competencias con cuántos atletas van) y **atleta** (fases, mesociclos, competencias, tests y carga) | El coach planifica eventos para el grupo y periodiza a cada uno |
| V26 | Competencias con prioridad **A/B/C**; la A ancla la periodización hacia atrás y es el único evento con el acento | Estándar en triatlón; el acento marca lo más importante de la temporada |
| V27 | Registrar un **test propone zonas nuevas** (rangos actuales contra nuevos); el coach confirma y se guarda una versión nueva desde la fecha del test (append-only, D25) | Cierra el ciclo test → zonas sin edición manual |
| V28 | Carga por semana **programada y hecha** (ECOs), igual que en el Expediente | Muestra si la temporada va según lo planeado |
| V29 | Las fases van en una **rampa de grises** (Transición clara → Competición negra) | Más oscuro = más cerca de competir; el color queda para disciplinas, zonas y la competencia A |
| V30 | Temporada del atleta: **B · carga protagonista** en escritorio (carga semanal al centro, fases como bandas, competencias como banderas) y **C · vertical** en móvil | B cuenta la periodización como una forma y repite la curva del constructor; C es la que mejor cabe en una pantalla angosta sin inventar otra vista |

## 9. Biblioteca de plantillas (decisiones 2026-12-02)

| # | Decisión | Por qué |
|---|---|---|
| V31 | Una sola **biblioteca** con filtro por nivel: sesión, semana, mesociclo y temporada | Un lugar para todo; el nivel es un filtro, no una pantalla distinta |
| V32 | Cada plantilla es **personal** del coach y puede **publicarse al equipo** | Cada quien trabaja sus borradores; lo probado se comparte |
| V33 | Editar una plantilla **no cambia lo ya asignado** (lo asignado es copia) | Mismo modelo que las rutinas hoy; nadie ve su plan cambiar sin aviso |
| V34 | Se busca por **disciplina, fase y duración**, con vista previa de la **curva de carga** | Se elige por la forma del trabajo, no solo por el nombre |
| V35 | Vista principal **B · lista + panel**, con un botón para cambiar a **C · jerarquía** | La lista escala con 50+ plantillas; la jerarquía explica cómo se arma una plantilla cuando hace falta |

Vista previa: https://claude.ai/artifact/7eHSSYYtBJ3Pagc72Sfujf

## 10. Zonas del atleta (decisiones 2026-12-02)

| # | Decisión | Por qué |
|---|---|---|
| V36 | Las tres disciplinas en **una sola vista**: barra Z1–Z8 por disciplina con su referencia grande (FTP, ritmo umbral, CSS) | El coach de triatlón compara de un vistazo; menos clics que pestañas |
| V37 | Editar la **referencia recalcula** las zonas; cada límite se puede **ajustar a mano** y queda marcado | Rápido por defecto, control total cuando hace falta, y se ve qué no viene de la fórmula |
| V38 | **Historial** como mini gráfica de la referencia en la temporada (un punto por versión); dos versiones se comparan lado a lado | El progreso del atleta se ve como una línea; respeta el solo-agregar (D25) |
| V39 | **Vista de equipo**: tabla de referencias con aviso de **zonas viejas** (más de 8 semanas sin test) | Dice a quién testear antes de que la carga estimada pierda sentido |
| V40 | El **número de zonas se fija por equipo** (no por atleta) | La tabla de ECOs es por zona; mezclar 5 y 8 rompe la comparación de carga |
| V41 | Vista elegida: **B · tabla unificada**, con la **barra a escala de C** de solo lectura sobre cada disciplina | El coach edita números y la tabla es lo más rápido; la barra a escala da la proporción de las zonas sin costo de edición |

Vista previa: https://claude.ai/artifact/LdNTjkDfLpYA38K41RuxxT

## 11. Historial y Ajustes del equipo (decisiones 2026-12-03)

El usuario delegó la elección de opciones ("decide tú si puedes defenderlo"); cada decisión lleva su razón.
Vistas previas: Historial https://claude.ai/artifact/MSESQppUMt5W7aMjMeSn3j · Ajustes https://claude.ai/artifact/Ef49DkbdN9XvcPU9NSNDoJ
(copias en [previews/](previews/)).

| # | Decisión | Por qué |
|---|---|---|
| V42 | **Historial: A · línea de semanas, con el detalle de B al abrir una semana** (tabla de cifras y sesiones por día) | Repite el patrón de carga programada vs hecha del Expediente y la temporada (V15, V28, V30): la forma se lee de un vistazo y el número exacto está a un clic. C (diario) deja la voz del atleta en primer plano, pero esa voz ya vive en el Expediente (V15) y cuesta comparar semanas |
| V43 | **Ajustes del equipo: C · maestro-detalle con tarjetas de estado** | Dice qué está configurado ("ECOs: sin tabla, se muestra sRPE", "Zonas: 8", "Plantillas publicadas: 6") sin abrir nada, y guarda por sección sin el riesgo de la página larga (A) ni ocultar el estado de las demás secciones (B). Coincide con la lista + panel de la biblioteca (V35) |
| V44 | Alcance de Ajustes: **solo lo nuevo** (Carga, Zonas, Plantillas publicadas, Datos del equipo) y un enlace a Miembros | Respuesta del usuario. Miembros e invitaciones ya existen y se usan a diario; no se rediseñan en este ciclo |
| V45 | Carga ECOs: **puntaje por zona (1–50) y factor por disciplina, ambos editables**, precargados con ejemplo marcado "reemplazar con la tabla de tu equipo"; sin tabla → sRPE | Respuesta del usuario; es V12 aplicada. Cada equipo trae su método. Los valores de la maqueta son inventados |
| V46 | Cambiar el nº de zonas **pide confirmación con el impacto** (atletas afectados), reinterpola los puntajes y **no borra** zonas de atletas: quedan como versión histórica y "por actualizar" | Respuesta del usuario; respeta el solo-agregar (D25). El estado se **deriva** (nº de zonas del atleta ≠ del equipo), no se guarda. El nº de zonas ofrecido es **5, 7 u 8**: es lo que genera la plantilla de `packages/endurance` (`ZONE_COUNTS`); la maqueta mostraba también 10 y se corrige al implementar |

## 12. Modelo de datos (decisiones 2026-12-03)

Detalle completo en [modelo-datos.md](modelo-datos.md).

| # | Decisión | Por qué |
|---|---|---|
| V47 | **`team_load_model` versionada** (`effective_from`, método ECO o sRPE, nº de zonas, puntajes, factores por disciplina). Fuerza sin factor | Cambiar un puntaje no debe reescribir el Historial ni la temporada; mismo patrón append-only de las zonas. Fuerza no tiene minutos estimados (D40) |
| V48 | **La temporada (`season`) es de un atleta**; la vista de equipo es la unión de las activas. El **evento es del equipo** (`team_event`) y la **prioridad A/B/C es del atleta** (`season_event`); una sola A por temporada | Se periodiza por atleta (V25) pero la carrera es compartida; la A de uno puede ser C de otro |
| V49 | **No hay tabla de mesociclo**: es el `training_plan_assignment` existente, con `season_id` y `phase` nuevos | Ya es una copia con fecha de inicio (V22); evita un modelo paralelo y reusa `plans.schedule`, MCP y calendario |
| V50 | **Plantillas sin tablas paralelas**: sesión = `routine`, semana = `training_plan` con `kind = week`, meso = `training_plan`, más `visibility`, `level`, `phase`, `published_*`; la **temporada** es `season_template` con `structure` jsonb | Un lugar para todo (V31) con lo que ya existe. jsonb en temporada porque nunca se consulta por dentro. Disciplina y duración se derivan de las rutinas y `weeks_count` |
| V51 | **Tests** (`athlete_test`) planeados o hechos; confirmar uno **propone zonas** con `defaultZoneTemplate` y crea una versión de zonas con `effective_from` = fecha del test, enlazada | Cierra el ciclo V27 sin edición manual y con trazabilidad |
| V52 | **Historial sin tablas nuevas**: endpoint `insights.athleteHistory` (hasta 26 semanas) que reutiliza `athleteWeek` y calcula ECOs con la versión de `team_load_model` de cada fecha | Todo se deriva de sesiones; guardar agregados crearía datos que se desactualizan |
| V53 | Flags **`coach_dashboard`** (UI) y **`seasons`** (API de temporada; exige `endurance` + `training_plans`) | Permite lanzar por partes y apagar sin tocar la app; mismo patrón de flags por usuario |

## 13. Plan de implementación (decisiones 2026-12-03)

Detalle por tarea en [plan-implementacion.md](plan-implementacion.md).

| # | Decisión | Por qué |
|---|---|---|
| V54 | **Coordinación con multideporte:** F1 **absorbe P6** (semana, zonas y ficha en la web); P5 sigue aparte; el **editor manual de resistencia** (D17/1b) lo hace este plan en F3 como panel del constructor; contrato de API de P3/P4 congelado (solo se agregan endpoints); migraciones serializadas por orden de merge | Evita pantallas duplicadas y dos editores; P3/P4 ya están probados |
| V55 | Orden **F0 cimientos → F1 Inicio/Expediente ∥ F2 Ajustes de carga ∥ F3 plantillas y constructor → F4 temporada → F5 MCP y piloto** | Lo que el coach usa a diario (Inicio, Expediente) llega primero; la temporada depende de las columnas de plantillas (T3.1); el MCP se agrega al final sobre API estable. **Sin tocar código de la app hasta que el dueño lo indique** |

## 14. Decisiones de implementación (2026-12-03, F0)

| # | Decisión | Por qué |
|---|---|---|
| V56 | `EnduranceEstimate` gana el campo aditivo `discipline` y `eco()` devuelve `null` sin tabla o con método `srpe` (el llamador cae a sRPE) | `eco` necesita la disciplina para elegir el factor; `null` hace explícito el caso V12 sin números inventados |
| V57 | Los fallos de `sessions` en las itests (`activate: ANOTHER_ACTIVE`, `skipMyStep…`) ya existían antes de F0 | Comprobado sobre la base sin T0.4; no se mezclan con este plan |
| V58 | `loadModel.get` lo lee cualquier miembro (también el atleta); `set`, `previewZoneChange` y `remap` solo coach; todo exige el flag `endurance` | Mismo patrón que `zones.*` |
| V59 | El cascarón usa Inter y Barlow ya cargadas en `app/layout.tsx` y tokens `--cu-*` bajo `.coach-ui` | Sin fuentes nuevas; sin flag la app no cambia |
| V60 | Umbrales de pendientes del día en `dashboard.home`: RPE ≥ 9 = alto; comentario nuevo = de hoy o ayer | V14 no los fijaba; ajustables tras el piloto |
| V61 | **Test → zonas (T4.3):** `tests.proposeZones` devuelve rangos actuales contra nuevos (`defaultZoneTemplate` con el dato del test, solo lectura); `tests.confirmZones` crea la versión de zonas con `effective_from` = fecha del test y la enlaza al test; el coach puede ajustar antes de confirmar | Cierra V27/V51 sin tocar el contrato de `zones.*` |
