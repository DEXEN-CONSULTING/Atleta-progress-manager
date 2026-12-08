# Editor de entrenamientos (fuerza, natación, ciclismo y carrera)

> **Fecha de revisión:** 2026-12-08 · **Estado:** implementado (opción A, entregas E1 a E5 en la rama `multideporte`); E5 (§2.0: vista previa y editor a pantalla completa con catálogo plegable) implementada y verificada visualmente en Chromium a 1440 px; falta la prueba en móvil real.
> **Maqueta interactiva:** canvas "Editor de entrenamientos — opciones" (privado del dueño), artboard *Opción A · Catálogo + línea de tiempo*. Este documento es la referencia completa: no hace falta abrir la maqueta para construirlo.
> **Complementa:** [reglas-ui.md](reglas-ui.md) (encabezado §2, hojas §3, confirmaciones §4, cambios sin guardar §5), [../multideporte/notacion.md](../multideporte/notacion.md) y [../multideporte/plan-fase-1.md](../multideporte/plan-fase-1.md) §3.2 (contenido v2).

## 1. Problema y decisión

- Hoy, en Biblioteca › Entrenamientos, un entrenamiento de natación, ciclismo o carrera abre una ficha de solo lectura (`FichaSesion`). Si no tiene pasos se ve vacío y **no se puede editar**. El único editor de pasos vive dentro de la hoja del constructor de planes (`coach/constructor/endurance-editor.tsx`) y es un formulario de campos.
- El editor de fuerza (`plantillas/[routineId]/editor/strength-editor.tsx`) es el diseño viejo con colores nuevos.
- **Decisión del dueño (2026-12-08):** un **solo editor** para las cuatro disciplinas, con la **opción A**: catálogo a la izquierda y el flujo como **línea de tiempo vertical** al centro. Escritorio primero. En natación, ciclismo y carrera hay un **perfil de intensidad editable** arriba del flujo.
- Descartadas: B (franja horizontal + editor abajo) y C (notación con fichas). Las fichas de C **no** entran en esta entrega (posible mejora después).

## 2. Dónde se usa (alcance de esta entrega)

| Contexto | Ruta / lugar | Diferencias |
|---|---|---|
| **Entrenamiento de la biblioteca** | `/teams/[teamId]/plantillas/[routineId]` (dentro del portal del coach) | Completo: título editable, tipo, IA (solo fuerza, como hoy), Asignar, menú ⋯. Reemplaza la ficha de solo lectura de resistencia y el editor de fuerza actual. |
| **Sesión asignada** | Misma ruta con `?sesion=<id>` (Calendario › Editar) | Edita solo la copia (§2.1): franja de contexto, título de solo lectura, sin tipo, sin IA, sin Asignar. "Guardar" regresa al calendario. **Se extiende a las cuatro disciplinas** (hoy solo fuerza). Mismas reglas: un solo atleta, planeada y sin empezar. |
| **Constructor de planes** | Hoja de sesión (`coach/constructor/session-sheet.tsx`, modo `edit`) | Reemplaza el formulario de `EnduranceEditor` por el flujo nuevo en **modo compacto** (§7). La hoja pasa de 480 a **640 px** (ancho de "editores complejos" en reglas-ui §3.2). |

### 2.0 Cómo se entra: vista previa y editor (revisado 2026-12-08)

**Decisión del dueño (2026-12-08):** abrir un entrenamiento **no** manda al editor. Primero se ve una **vista previa** de solo lectura con un botón **Editar**; el editor vive en su propia ruta.

| Ruta | Qué es |
|---|---|
| `/teams/[teamId]/plantillas/[routineId]` | **Vista previa** (§2.0.1), las cuatro disciplinas |
| `/teams/[teamId]/plantillas/[routineId]/editar` | **Editor** en modo plantilla (§3) |
| `/teams/[teamId]/plantillas/[routineId]/editar?sesion=<id>` | **Editor** en modo asignado (§2.1) |
| `/teams/[teamId]/plantillas/[routineId]?sesion=<id>` (ruta vieja) | Redirige (replace) a `/editar?sesion=<id>` para no romper enlaces |

| Desde | Acción | Abre |
|---|---|---|
| Biblioteca › Entrenamientos | Clic en la tarjeta, la portada o el nombre (tarjeta o lista) | Vista previa |
| Biblioteca › Entrenamientos | Menú ⋯ › **Editar** | Editor directo (atajo) |
| Vista previa | Botón **Editar** (o tecla `E`) | Editor |
| Calendario del coach | Botón **Editar** del cajón / tarjeta | Editor en modo asignado |
| Calendario del coach | Enlace "Abrir rutina" del cajón | Vista previa |
| Vista de sesión (`sesiones/[id]`) | Enlace a la rutina | Vista previa |
| Constructor de planes | "Abrir en el editor completo" / "Abrir editor de fuerza" | Editor |
| Crear entrenamiento (`plantillas/nueva`) | Al crearse | Editor (se crea vacío para llenarlo) |
| Editor › ⋯ › Duplicar | Al duplicar | Editor de la copia |

- En el Calendario, **Editar** acepta las cuatro disciplinas (`canEdit`: planeada, sin empezar y con `routineId`); tooltip "Solo se editan sesiones planeadas".
- Un atleta (no coach) solo ve la vista previa, sin Editar, Asignar ni ⋯; si entra a `/editar`, se le redirige a la vista previa.

#### 2.0.1 Vista previa

Dentro del portal normal (con el riel de navegación). Columna centrada de **880 px máx.**, padding del portal.

1. **Encabezado** (`DetailHeader`, reglas-ui §2): ruta "Equipo / Biblioteca /"; título de solo lectura (sin estilo de campo); chips de disciplina y de tipo (no editables). Acciones a la derecha: primaria **Editar** (icono lápiz), secundaria **Asignar** (va a `sesiones/new?routineId=`), menú ⋯ con **Duplicar** (lleva al editor de la copia) y **Eliminar** (mismo `ConfirmDialog` y mensaje que la Biblioteca; al eliminar, regresa a la Biblioteca).
2. **Línea de uso** (la misma de §2.1 / E4, componente `UsageLine`), solo coach.
3. **Resumen**: la misma tarjeta de resumen del editor (duración estimada, ejercicios y series o distancia, barra de zonas), sin botones de IA.
4. **Contenido**, reutilizando las piezas del editor en **modo solo lectura** (prop `readOnly`), para que la vista previa y el editor se vean igual:
   - Resistencia: perfil de intensidad sin asas ni teclado (barras con tooltip, sin selección) y la línea de tiempo.
   - Fuerza: la línea de tiempo con tiempos acumulados y descansos.
   - En solo lectura las tarjetas no tienen asa de arrastre, ⋯, "+" ni puntos de inserción. Clic en una tarjeta la despliega con su detalle **de solo lectura** (series, repeticiones/tiempo, carga, descanso, notas; en resistencia: medida, zona, salida/descanso, notas); clic otra vez la cierra. Varias pueden estar abiertas.
5. **Vacío**: icono, "Este entrenamiento aún no tiene contenido." y botón primario **Agregar contenido** (abre el editor). Para atleta, solo el texto.
6. Carga: esqueletos con la forma de encabezado, resumen y 3 tarjetas. Error o no encontrado: el estado de error del portal con "Volver a la Biblioteca".

#### 2.0.2 Editor a pantalla completa con catálogo plegable (escritorio ≥ 1024 px)

**Decisión del dueño (2026-12-08):** en el editor **se quita el riel de navegación del portal**; su lugar lo ocupa el **catálogo** (ejercicios / piezas y sugeridos) como barra lateral izquierda, que se pliega y despliega con un botón.

- En `/editar` el layout del portal (`app/(app)/coach-chrome.tsx`) no muestra el riel lateral ni la barra inferior móvil. El editor ocupa todo el ancho.
- **Barra lateral = catálogo**, pegada al borde izquierdo, a toda la altura:
  - **Abierta: 312 px** (contenido actual del catálogo, §3).
  - **Plegada: 56 px**: franja con, de arriba abajo, el botón Salir, el botón de desplegar y un botón **+** ("Agregar") que despliega el catálogo y pone el foco en la búsqueda. Clic en el fondo de la franja también la despliega.
  - Arriba de la barra (en ambos estados) va una fila de 56 px con: botón **Salir** (icono ←, `aria-label` "Salir del editor"; regresa a la vista previa, o al calendario en modo asignado; respeta `useUnsavedGuard`) y, a la derecha, el botón **plegar/desplegar** (iconos `PanelLeftClose` / `PanelLeftOpen`, 32 px, `aria-expanded`, `aria-controls` al panel, tooltip "Ocultar catálogo" / "Mostrar catálogo", atajo **Ctrl/⌘ + B**).
- **El contenido se ajusta, nunca queda debajo**: la rejilla del editor pasa de `312px 1fr` a `56px 1fr` con transición de 200 ms `var(--cu-ease)` (sin transición con `prefers-reduced-motion`). El catálogo no se superpone al flujo en ningún estado.
- **Estado persistente**: se guarda en `localStorage` (`atleta:editor-catalog` = `open` | `closed`), compartido por las cuatro disciplinas y ambos modos. Por defecto, abierto. Se lee antes del primer pintado del editor para que no parpadee.
- Con el catálogo plegado no se puede arrastrar desde él; los "+" del flujo (puntos de inserción, estado vacío) despliegan el catálogo y enfocan la búsqueda.
- El botón **Salir** lleva `data-tour="editor-exit"` (vuelve a existir para el tutorial); revisar que los pasos del tutorial del editor apunten a elementos que existen (`editor-add` en el catálogo, `exercise-picker` en la búsqueda del catálogo).
- **< 1024 px**: sin riel tampoco; el catálogo no es barra lateral sino la hoja que ya existe (§8), y Salir va al inicio del encabezado.
- El **modo compacto** de la hoja del constructor de planes (§7) no cambia.

### 2.1 Plantilla y asignado: nunca se afectan entre sí

Regla del dueño (2026-12-08), que coincide con el modelo de datos (V33: lo asignado es copia):

| Edito… | Cambia | No cambia |
|---|---|---|
| **La plantilla** (Biblioteca) | La plantilla y lo que se asigne **después** con ella, incluidos los planes que se apliquen después | Ninguna sesión ya asignada, ni las sesiones de planes ya aplicados |
| **Un asignado** (Calendario › Editar) | Solo esa sesión de ese atleta | La plantilla de la biblioteca ni otras sesiones creadas con ella |

En la API ya es así: al asignar (suelto o desde un plan) el contenido se copia a la sesión (`createAssignedSessions`), `routines.updateContent` solo escribe la rutina y `sessions.updateContent` solo escribe la copia. **No se debe agregar ninguna sincronización entre las dos.** Las pruebas de integración deben cubrir ambos sentidos (editar la plantilla → la sesión asignada conserva su contenido; editar la sesión → la plantilla conserva el suyo, también en resistencia).

Como la pantalla es la misma, **el modo debe verse claro**, para que el coach nunca dude qué está editando:

**Modo plantilla (Biblioteca)**
- Ruta: "Demo Club Triatlón / Biblioteca /". Encabezado completo (§3.1).
- Línea bajo el encabezado (13 px, `--cu-ink2`, icono ⓘ), solo si aplica. Junta las dos consultas de uso:
  "Asignado a **5 atletas** y en **2 planes**. Lo ya asignado no cambia; los cambios se usarán en lo que asignes desde ahora."
  Cada parte en negritas es enlace a un popover con nombres (atletas: `routines.usage`, que ya existe; planes: consulta nueva, §10).

**Modo asignado (`?sesion=<id>`)**
- Ruta: "Demo Club Triatlón / Calendario /" (el último segmento regresa al calendario).
- Arriba del título, una **franja de contexto** a todo el ancho del contenido: fondo `--cu-warn-bg` (#fff6e5), texto `--cu-warn` (#6b4a00), radio 12, padding 10 × 14, icono de persona:
  "**Asignado a Ana López · jueves 12 de diciembre.** Estás editando solo esta sesión; el entrenamiento de la biblioteca no cambia."
  A la derecha, enlace "Ver original" (abre la plantilla en la biblioteca, si sigue existiendo).
- Título de solo lectura (sin estilo de campo), con un chip "Copia" de 26 px junto al de disciplina. Sin chip de tipo editable, sin IA, sin Asignar.
- Primaria: **"Guardar cambios de la sesión"**; al guardar, aviso "Sesión de Ana actualizada" y regreso al calendario.
- Si la sesión ya empezó o se completó, el editor abre en solo lectura con la razón en la franja (las mismas reglas que hoy aplica `sessions.updateContent`).

**Desde el constructor de planes** se edita la plantilla que usa el plan (modo plantilla, compacto). Los planes no guardan copia: aplicar un plan copia el contenido en ese momento. La hoja muestra la misma línea: "Lo ya aplicado a atletas no cambia."

## 3. Estructura de la pantalla (escritorio ≥ 1024 px)

```
┌─ Catálogo 312 (plegable a 56) ─┬──────────── Contenido (flex) ─────────────────────────┐
│       │ Ejercicios     │ Demo Club Triatlón / Biblioteca /                     │
│       │ [🔍 Buscar   ] │ Fuerza tren inferior A  [● Fuerza] [Principal ▾]      │
│       │ [Todos][Pierna]│                  ✓ Guardado  [Guardar] [Asignar] [⋯]  │
│       │ ─ Sugeridos ── │ ┌ Resumen ───────────────────────────────────────────┐│
│       │ ⠿ ▣ Sentadilla │ │ ≈ 38 min · 6 ejercicios · 17 series · zonas · IA   ││
│       │ ⠿ ▣ Hip thrust │ └────────────────────────────────────────────────────┘│
│       │ …          [+] │ 0:00 ●─ [▶ Movilidad de cadera 90/90  2 × 45 s ▾]     │
│       │                │      │   ◷ Descanso 30 s                              │
│       │                │ 4:00 ●─ [▶ Sentadilla búlgara 4 × 8 por lado ▴]       │
│       │ Arrastra al    │      │   (tarjeta desplegada: editor de series)       │
│       │ flujo o pulsa +│17:00 ●─ ┆ Circuito  [− 3 vueltas +]  2 min entre… ┆    │
└───────┴────────────────┴───────────────────────────────────────────────────────┘
```

- **Sin riel del portal**: en su lugar está el catálogo como barra lateral plegable (§2.0.2).
- **Catálogo** (312 px, fondo `--cu-card`, borde derecho `--cu-line`), columna fija con scroll propio:
  - Título ("Ejercicios" en fuerza, "Piezas" en resistencia) y a la derecha un conteo en `cu-eyebrow`/12 px ("214 en el catálogo").
  - Búsqueda (36 px, icono a la izquierda) y chips de filtro de 30 px (fuerza: Todos, Pierna, Empuje, Tirón, Core, Bloques; resistencia: Todas, Calentamiento, Principal, Técnica).
  - Lista: fila de 56 px con asa ⠿ (arrastrar), miniatura de 40 × 40 px (radio 10), nombre (14 px, 500) y meta (12 px, `--cu-ink2`), y botón **+** de 32 px a la derecha (agrega al final y abre el elemento nuevo). Grupos con encabezado: "Sugeridos para …" (según lo que ya hay en el flujo) y "Todo el catálogo".
  - Pie fijo: "Arrastra al flujo o pulsa + para agregar al final."
- **Contenido**: padding 32 px a los lados; el encabezado queda fijo y el flujo tiene scroll propio.

### 3.1 Encabezado (reglas-ui §2, `DetailHeader`)

Ruta (el último segmento es "atrás", al estado guardado de la Biblioteca con `libraryUrl`), título editable en línea (Barlow 34/700), chip de disciplina con punto de color (`--cu-strength/swim/bike/run`) y chip de tipo editable ("Principal ▾": Calentamiento, Principal, Recuperación). A la derecha: estado de guardado (`✓ Guardado` en `--cu-good`, `● Sin guardar` en `--cu-warn`) → **Guardar** (secundario, habilitado solo con cambios válidos; `Ctrl/⌘+S`) → **Asignar** (primaria) → ⋯ (Duplicar, Archivar al final en rojo).

**Aviso de uso:** ver §2.1 (línea "Asignado a 5 atletas y en 2 planes…"). No aparece en modo asignado.

### 3.2 Resumen

Tarjeta de 16 px de radio, padding 14 × 20, una fila:
- **Fuerza:** Duración (≈ min), Ejercicios, Series (números en Barlow 26/700 con etiqueta de 12 px arriba), barra de **zonas del cuerpo** (segmentos en tonos del morado de fuerza, con leyenda "Pierna 55 % · Core 25 % · Cadera 20 %"; reutiliza `zoneProfileFromContent`) y el botón **Ajustar con IA** a la derecha (abre la barra inferior existente de `AiRoutineEditor`).
- **Resistencia:** el resumen está dentro de la tarjeta del perfil (§5).

## 4. El flujo (línea de tiempo)

Lista ordenada (`<ol>`), cada fila es una rejilla `56px 20px 1fr`:
1. **Hora de inicio** estimada (12 px, 600, `--cu-ink2`, alineada a la derecha): "0:00", "4:00", "17:00". Se calcula acumulando la duración estimada (`estimateMinutes` en fuerza, `contentTotals` en resistencia).
2. **Riel**: línea vertical de 2 px `--cu-line` con un punto de 12 px (borde 2 px del color de la disciplina, o de la zona en resistencia). El punto del elemento abierto se rellena de `--cu-accent`.
3. **Tarjeta** (fondo blanco, radio 16, borde `--cu-line`; abierta: borde 1.5 px `--cu-accent` y sombra `0 6px 20px rgba(17,17,17,.06)`).

**Descanso entre elementos:** no es una tarjeta, es una línea bajo la tarjeta con icono de reloj y texto de 13 px ("Descanso 90 s", "Descanso 2 min antes del circuito"). Al hacer clic se edita en línea (campo de tiempo).

**Arrastrar y soltar:** se reordena arrastrando la tarjeta y se agrega desde el catálogo. Mientras se arrastra aparece una línea de inserción de 2 px `--cu-accent` entre filas. También subir/bajar con teclado (como hoy, `@dnd-kit` + botones accesibles).

### 4.1 Fuerza

- **Tarjeta cerrada** (botón de toda la fila): miniatura de video 44 × 44 (radio 10, fondo `#efe7f9`, ▶ morado), nombre (15/600), resumen en una línea con la notación del producto ("4 × 8 por lado · RPE 8 · desc. 90 s"), chip del grupo muscular a la derecha y ▾.
- **Tarjeta abierta** (despliegue en su lugar; solo una abierta a la vez):
  - "Cada serie por" segmentado: Repeticiones · Tiempo · Distancia. A la derecha, casilla **Por cada lado**.
  - Tabla de series: Serie | Repeticiones (o Tiempo/Distancia) | Carga | Descanso | ×. Campos de 34 px. Carga acepta peso corporal, RPE, % RM o kg (selector como el actual).
  - Botones "+ Serie" y "Repetir la última".
  - Tempo (160 px, "3-1-1-0") e Indicaciones (resto del ancho).
  - Acciones de la tarjeta en ⋯ (Cambiar ejercicio, Ver video, Duplicar, Quitar en rojo). Quitar → confirmación N1 con Deshacer (reglas-ui §4).
- **Circuito / bloque:** contenedor con borde 1.5 px **discontinuo** `#b08ae0` y fondo `#faf7fe`, radio 16, padding 12.
  - Cabecera: icono de repetir, nombre ("Circuito", editable), **contador de vueltas** `[− 3 vueltas +]` en una pastilla, descanso entre vueltas ("2 min entre vueltas", editable) y puntos (uno por vuelta) a la derecha.
  - Ejercicios dentro como filas compactas blancas (radio 12) con clave A1, A2, A3…, nombre, resumen y lo que sigue ("sin descanso", "fin de vuelta"). Al seleccionar una fila se despliega el mismo editor de series debajo de ella.
  - Botón discontinuo "+ Ejercicio en el circuito". Se puede arrastrar un ejercicio adentro o afuera del bloque.

### 4.2 Natación, ciclismo y carrera

Mismo riel y tarjetas, con estas diferencias:
- **Tarjeta cerrada:** a la izquierda un cuadro de zona de 44 × 44 (radio 10) relleno con el color de la zona y "Z4" en Barlow 16/700 (texto blanco de Z6 en adelante). Fase en 12 px arriba del texto principal, que usa la notación de [notacion.md](../multideporte/notacion.md): "400 m", "4 × 50 m técnica · aletas", "2 × (4 × 100 m · c/1:45)". Meta a la derecha ("desc. 15 s", "2 min entre series").
- **Bloque de repeticiones:** la tarjeta lleva un contorno interior discontinuo; al abrirlo aparece arriba una franja gris (`--cu-soft`) con "Repetir el bloque [2 veces]" y "Descanso entre series [2 min]". Máximo 2 niveles de anidación (como el esquema).
- **Tarjeta abierta (editor del paso)**, en dos columnas:
  - Fase (chips: Calentamiento, Principal, Técnica, Enfriamiento, Recuperación) | **Se mide por** (Distancia · Tiempo · Sin medida) + valor.
  - **Intensidad**, a todo el ancho: un botón por zona, coloreado con su color (40 × 32, radio 8; la actual con borde 2 px `--cu-ink`). El número de zonas sigue al equipo (5, 7, 8 o 10; `ZONE_COUNTS` en `packages/endurance`). Después, separador y alternativas: Progresivo (rango Z3–Z4), RPE y la métrica de la disciplina (natación: Ritmo /100 m; carrera: Ritmo min/km; ciclismo: % FTP y Cadencia rpm). **Al cambiar la zona, la barra del perfil cambia al instante.**
  - **Descanso**: Fijo · Salida c/ (la salida solo en natación) + valor | **Estilo y material** (solo natación: estilo, variante —completo, patada, pull, técnica— y material).
  - Indicaciones (texto) y etiqueta opcional del paso.
- Abajo del flujo: botones "+ Paso" y "+ Bloque de repeticiones" alineados con las tarjetas.
- Ambiente (Alberca 25 m, Rodillo, Pista…) va en la tarjeta del perfil, no en el flujo. Usar los nombres de [terminologia-ui.md](../terminologia-ui.md).

## 5. Perfil de intensidad (solo resistencia)

Tarjeta arriba del flujo (radio 16, padding 16 × 20):
- Fila de resumen: **Duración** (≈ min), **Distancia** (m o km) y **Ambiente** (pastilla con menú). A la derecha, ayuda de 12 px: "Toca una barra para editar el paso. Arrastra su borde superior para cambiar la zona."
- **Gráfica** de 150 px de alto con eje de zonas a la izquierda (Z2, Z4, Z6…) y eje de tiempo abajo (0, 10, 20, 30 min). Líneas guía muy tenues `--cu-soft`.
  - Cada **repetición** es una barra: ancho proporcional a su duración estimada, alto proporcional a la zona (`14 % + z × 13 %` en la maqueta con 8 zonas; ajustar a la escala del equipo), color de la zona, esquinas superiores de 4 px. Un bloque `2 × (4 × 100 m)` dibuja 8 barras.
  - Los **descansos** son barras grises muy bajas (6 % de alto, `--cu-line`) del ancho de su duración.
  - Pasos "sin medida" usan una duración estimada y la barra lleva rayado diagonal para indicar que es aproximada.
- **Selección:** tocar una barra abre (en el flujo) la tarjeta de su paso y hace scroll hasta ella. Las barras del paso abierto quedan al 100 % con una línea superior de 3 px `--cu-ink`; las demás bajan a 40 % de opacidad. Y al revés: abrir una tarjeta resalta sus barras.
- **Edición directa:** en las barras del paso abierto aparece un asa en el borde superior (arrastrar arriba o abajo cambia la zona, con salto por zona y una etiqueta flotante "Z5") y otra en el borde derecho (cambia la duración o la distancia en pasos de 5 s o 25 m; en natación, múltiplos del largo de la alberca). Con teclado: ↑/↓ cambian la zona y ←/→ la duración de la barra enfocada.
- **Distribución por zona:** debajo de la gráfica, una barra de 8 px apilada con el % de tiempo por zona y su leyenda ("Z1 · 37 % · Z2 · 15 % · Z4 · 48 %").
- Se dibuja con HTML (flex con % de ancho), no con canvas, para que cada barra sea un `<button>` accesible (`aria-label="Paso 3 · 100 m · Z4"`).

## 6. Estado vacío

Cuando un entrenamiento de resistencia no tiene pasos (el caso que hoy deja al coach sin opciones):
- La tarjeta del perfil muestra tres barras con contorno discontinuo y "El perfil se dibuja a medida que agregas pasos."
- Debajo, una tarjeta centrada: título "Este entrenamiento aún no tiene pasos" (Barlow 28/700), el texto "Empieza con una estructura base y ajústala, o arrastra piezas desde la izquierda." y tres opciones en tarjetas:
  1. **Estructura base** (destacada en `--cu-accent`): crea Calentamiento 10 min Z1, una serie principal y Enfriamiento 5 min Z1, y abre la serie principal.
  2. **Escribir en notación**: *fuera de esta entrega* (necesita intérprete de texto). Se muestra deshabilitada con "Próximamente" o se oculta; decidir al construir.
  3. **Generar con IA**: solo si el flag de IA está activo para resistencia; si no, se oculta.
- Fuerza vacía: misma tarjeta con "Este entrenamiento aún no tiene ejercicios" y las opciones "Agregar del catálogo" (pone el foco en la búsqueda) y "Generar con IA" (el generador actual).

## 7. Modo compacto (hoja del constructor de planes)

En la hoja de 640 px no cabe el catálogo lateral:
- Sin columna de catálogo. Los botones "+ Paso", "+ Bloque" y "+ Ejercicio" abren un **menú/popover** con la misma lista y búsqueda del catálogo (reglas-ui §3.4, montado en portal para que funcione dentro de la hoja).
- Perfil de 110 px de alto. Flujo sin la columna de hora (la hora se muestra en la meta de la tarjeta).
- Guardado explícito como hoy (`routines.updateContent` con `expectedUpdatedAt`), con `useUnsavedGuard`.
- Enlace en el pie de la hoja: "Abrir en el editor completo" → ruta de la biblioteca.

## 8. Móvil (< 768 px)

- El catálogo sale a una hoja inferior que se abre con un botón flotante "+ Agregar". Se agrega tocando (no arrastrando).
- El flujo ocupa todo el ancho; la columna de hora se vuelve texto pequeño dentro de la tarjeta.
- El perfil conserva la selección por toque; las asas de arrastre se ocultan (la zona y la duración se cambian en la tarjeta).
- El encabezado sigue reglas-ui (Asignar como botón; el resto en ⋯).

## 9. Comportamiento común

- **Borrador en memoria** y guardado explícito (reglas-ui §5): `Guardar` solo con cambios válidos, `Ctrl/⌘+S`, aviso al salir (atrás del navegador, enlaces, cerrar pestaña). Ya existe en el editor de fuerza; se reutiliza `useUnsavedGuard`.
- **Validación** con el esquema compartido (`validateContent` de `endurance-logic.ts` y el de fuerza). Los errores se marcan en la tarjeta (borde `--cu-bad`) y en el pie un resumen "2 pasos sin medida".
- **Concurrencia:** `expectedUpdatedAt`; si hay conflicto, aviso con "Volver a cargar".
- **Animación:** despliegue de tarjeta con alto + opacidad en 180 ms (`--cu-ease`); cambio de altura de barra en 180 ms. Solo `transform`/`opacity` donde se pueda; respetar `prefers-reduced-motion`.
- **Accesibilidad:** cada tarjeta cerrada es un `<button aria-expanded>`; las barras son `<button>`; los chips de zona tienen `aria-label="Zona 4"`; foco visible `--cu-ring`.

## 10. Qué se reutiliza y qué falta en la API

Reutilizar:
- Lógica de fuerza: `plantillas/[routineId]/editor/logic.ts` (agregar, mover, bloques, `estimateMinutes`) y piezas de `parts.tsx` (series, carga).
- Lógica de resistencia: `coach/constructor/endurance-logic.ts` (`addNode`, `moveNode`, `duplicateNode`, `removeNode`, `contentTotals`, `validateContent`, `zoneOptions`, `environmentOptions`, `stepSummary`).
- Componentes del portal: `DetailHeader`, `Sheet`, `ConfirmDialog`, `Toast`, `useUnsavedGuard`, `Menu`.
- Texto en notación: `lib/endurance-format.ts`.

Falta en la API:
1. **Uso en planes** de una rutina: consulta nueva (p. ej. `routines.planUsage({ id })` → `{ plans: { id, name }[] }`) que cuente los planes no archivados con `training_plan_workout.routine_id = id`. Solo coach.
2. **Editar la copia de una sesión de resistencia:** `sessions.updateContent` hoy rechaza todo lo que no sea fuerza (`apps/api/src/routers/sessions.ts`, "Por ahora solo se pueden editar entrenamientos de fuerza"). Hay que aceptar contenido v2 cuando la sesión es de resistencia, con las mismas reglas (un atleta, planeada, sin empezar) y validando que la disciplina del contenido coincida con la de la sesión.
3. La ruta `plantillas/[routineId]/page.tsx` deja de separar fuerza/resistencia: ambas van al editor nuevo.

## 11. Entregas sugeridas

1. **E1 · Editor en la biblioteca:** esqueleto común (catálogo + encabezado + flujo), fuerza y resistencia con perfil editable y estado vacío. Reemplaza `StrengthEditor` y la ficha de solo lectura.
2. **E2 · Sesión asignada:** modo `?sesion=` para las cuatro disciplinas (incluye el cambio de API 2).
3. **E3 · Constructor de planes:** modo compacto en la hoja de 640 px; retira `endurance-editor.tsx`.
4. **E4 · Aviso de uso:** consulta de API 1 y la línea bajo el encabezado (atletas y planes).
5. **E5 · Vista previa y editor a pantalla completa** (§2.0, §2.0.1, §2.0.2): ruta `/editar`, vista previa de solo lectura con Editar, sin riel del portal en el editor y catálogo como barra lateral plegable y persistente.

Fuera de alcance: fichas editables en filas cerradas (opción C), escribir en notación, IA para resistencia (salvo que ya exista el flag), ciclismo/carrera con métricas de reloj (`.FIT`).
