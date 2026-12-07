# Reglas de UI — Portal del coach

> **Fecha de revisión:** 2026-12-07 · **Estado:** propuesta para implementar
> **Alcance:** todo lo que vive bajo `.coach-ui` (web). Complementa `docs/dashboard-coach/vision.md` y `auditoria-ui.md` (decisiones V1–V61 y A1–A14 siguen vigentes).
> Los tokens existentes están en `apps/web/src/app/(app)/teams/[teamId]/coach/coach-ui.css`. Los marcados **(nuevo)** se agregan a ese archivo.

---

## 0. Tokens nuevos

```css
.coach-ui {
  /* Espaciado (los valores ya se usan sueltos; ahora tienen nombre) */
  --cu-s-1: 4px;  --cu-s-2: 8px;  --cu-s-3: 12px; --cu-s-4: 16px;
  --cu-s-5: 20px; --cu-s-6: 24px; --cu-s-8: 32px;

  /* Radios: superficie de trabajo densa (constructor, calendario, KPI) */
  --cu-r-surface: 16px;            /* (nuevo) --cu-r-card 24px queda para tarjetas de lectura */
  --cu-r-sheet-dialog: 16px;

  /* Foco */
  --cu-ring: 0 0 0 3px rgba(45, 98, 238, 0.22);
  --cu-ring-strong: 0 0 0 2px var(--cu-card), 0 0 0 4px rgba(45, 98, 238, 0.55); /* sobre fondos oscuros */

  /* Movimiento */
  --cu-ease-in: cubic-bezier(0.4, 0, 1, 1);   /* salidas */
  --cu-d-fast: 120ms;  /* hover, press, cambios de color */
  --cu-d-base: 180ms;  /* scrim, riel, menús */
  --cu-d-in: 240ms;    /* entrada de hoja */
  --cu-d-out: 200ms;   /* salida de hoja (las salidas son más rápidas) */

  /* Capas (z-index) */
  --cu-z-sticky: 10; --cu-z-popover: 20; --cu-z-bottom: 30; --cu-z-rail: 40;
  --cu-z-sheet: 60; --cu-z-dialog: 70; --cu-z-menu: 80; --cu-z-toast: 90;

  --cu-scrim: rgba(17, 17, 17, 0.34);
  --cu-warn-bg: #fff6e5; --cu-warn: #6b4a00;
}
```

Desviación explícita: el constructor y otras herramientas densas usan radio 16 px (`--cu-r-surface`) en lugar de 24 px. La tarjeta KPI ya usa 16 y la tabla 14. El radio 24 se reserva para tarjetas de lectura (Inicio, Expediente).

---

## 1. Layout y espacio

### 1.1 Riel de navegación (escritorio ≥ 1024 px)
- La barra lateral de 208 px se reemplaza por un **riel de 64 px** fijo. El contenido siempre empieza a 64 px y gana 144 px de ancho.
- **Ítems:** 44 × 44 px de área táctil, icono de 20 px centrado (x = 32 px). Separador fino (`--cu-line-hair`) entre el grupo principal y "Cuenta". Avatar al pie.
- **Activo:** fondo `--cu-tint`, icono `--cu-accent` y barra de 3 px a la izquierda (igual que hoy).
- **Expandir:** con *hover* o con `:focus-within` el riel se abre a **232 px como capa superpuesta** (`position: absolute`, `z-index: var(--cu-z-rail)`, sombra `12px 0 32px rgba(17,17,17,.12)`). **No empuja ni reacomoda el contenido.**
  - Retraso al entrar: 120 ms, para que pasar el cursor de camino no lo abra. Al salir cierra sin retraso. Ancho en `--cu-d-base` con `--cu-ease`.
  - Las etiquetas aparecen con opacidad 0 → 1 en 120 ms, 60 ms después de empezar a abrirse.
  - Con teclado: al tabular dentro del riel se abre. `Esc` lo cierra y devuelve el foco al contenido.
- No hay "fijar abierto" en esta iteración.
- Se elimina el "modo enfoque" del constructor (`.coach-ui:has(.cons-panel) .cu-side …` en `constructor.css`): el riel ya es compacto siempre.
- Móvil (< 1024 px): sin cambios (barra inferior + hoja "Más").

### 1.2 Contenido
- `cu-main`: padding `--cu-s-8` a los lados en escritorio y `--cu-s-4` en móvil.
- **Vistas de lectura** (Inicio, Expediente, Ajustes): `max-width: 1440px` centrado.
- **Herramientas** (Constructor, Calendario, Semana del equipo): ancho completo, con `max-width: 1680px` como tope.
- Separación vertical entre bloques de página: `--cu-s-4`. Padding de tarjeta de herramienta: `--cu-s-5` vertical y `--cu-s-6` horizontal.

---

## 2. Encabezado de vistas de detalle

Aplica a todo objeto que se abre desde una lista: plan (constructor), entrenamiento (editor), atleta (expediente), ejercicio.

```
Demo Club Triatlón / Planes /                                  ← ruta (13 px, --cu-ink2)
Base aeróbica 1  [Mesociclo · 4 semanas ⓘ] [● Base ▾]   ✓ Guardado  [Aplicar a atletas] [⋯]
```

1. **Ruta (fila 1):** nombre del equipo (texto) y la **sección padre como enlace**. El último segmento de la ruta **es el botón atrás**: no hay otro botón "← Volver".
   - Navega a la lista con su estado (pestaña, filtros y búsqueda en la URL: `?tab=planes&q=…`).
   - El "atrás" del navegador hace lo mismo.
2. **Título (fila 2):** nombre del objeto, editable en línea al estilo Notion.
   - Tipografía `cu-title` (Barlow 34 px, 700). `<input>` sin borde, con ancho que se ajusta al contenido (`field-sizing: content`; si no hay soporte, `size = largo`).
   - *Hover:* fondo `rgba(17,17,17,.04)`. *Foco:* fondo `--cu-card`, borde `--cu-line` y `--cu-ring`.
   - `Enter` o *blur* guardan. `Esc` restaura el valor y quita el foco. Si queda vacío se restaura y aparece el aviso "El nombre no puede quedar vacío".
   - Al crear un objeto nuevo, el título llega con foco y el texto seleccionado.
3. **Etiquetas:** 1 a 3 chips de 26 px, junto al título, solo para atributos que cambian cómo se lee la vista (tipo, fase, "Equipo" si está publicado). Las que se pueden editar abren un menú.
4. **Lado derecho:** estado de guardado → **una sola acción primaria** → menú ⋯ (`cu-btn-secondary cu-btn-icon`). Todas las demás acciones del objeto van al ⋯, con las destructivas al final, separadas y en rojo.
5. **Prohibido en el encabezado:** párrafos de ayuda, contadores redundantes ("4 semanas · Guardando…" como texto suelto) y notas legales. Las ayudas van en ⓘ (popover) o en el diálogo donde importan.
6. **Estado de guardado** (`aria-live="polite"`): `✓ Guardado` · `◌ Guardando…` · `ⓘ No se pudo guardar [Reintentar]` (en `--cu-bad`).
7. `CoachShell` recibe `title={null}` en vistas de detalle. El eyebrow y el título los pinta el encabezado de detalle (`DetailHeader`).

**Variante B (no recomendada):** barra fija de 56 px con botón ← cuadrado a la izquierda y título de 24 px. Solo se usa si una vista de detalle es muy larga y necesita la acción primaria siempre visible.

---

## 3. Capas: hojas laterales, diálogos, menús

### 3.1 Regla general
**Toda hoja o panel lateral se superpone a la pantalla.** Nunca comparte layout: no encoge el contenido ni crea una columna. La `cons-main.has-panel` (rejilla de 400 px) queda prohibida.

### 3.2 Hoja lateral (`Sheet`)
- Se promueve `Drawer` de `coach/calendario/modal.tsx` a `components/coach-ui/sheet.tsx`, con los ajustes de abajo. `Dialog` se promueve a `components/coach-ui/dialog.tsx`.
- **Anchos:** 420 px (selectores simples), **480 px (editor de sesión)**, 640 px (editores complejos). En pantallas < 640 px ocupa toda la pantalla.
- **Estructura:** cabecera (eyebrow + título + ✕), cuerpo con scroll propio y pie fijo. En el pie, la acción destructiva va a la izquierda (`btn-danger-ghost`) y Cancelar/Cerrar + primaria a la derecha. Padding `--cu-s-5`. Líneas finas `--cu-line-hair` entre secciones.
- **Scrim:** `--cu-scrim`. Al hacer clic se cierra la hoja (con el aviso si hay cambios sin guardar).
- **Animación:** entra con `translateX(100%) → 0` en `--cu-d-in` y `--cu-ease`, y el scrim aparece con fade en `--cu-d-base`. **Sale** con `0 → translateX(100%)` en `--cu-d-out` y `--cu-ease-in`. Se desmonta al terminar la animación (estado `closing`); nunca desaparece de golpe.
- **Formas de cerrar (todas obligatorias):** ✕, `Esc`, clic en el scrim, **gesto/botón atrás del navegador**.
  - Abrir la hoja **agrega una entrada al historial** mediante un parámetro de URL (`?sesion=<workoutId>`, `?agregar=<semana>-<día>`) con `router.push(…, { scroll: false })`. Así el gesto atrás la cierra de forma natural y el enlace profundo funciona al recargar.
  - Cerrar desde la UI llama `router.back()` si la hoja se abrió en esta visita, o `router.replace` sin el parámetro si se llegó por enlace directo.
- **Foco:** al abrir va al primer campo útil (búsqueda, nombre nuevo) o al contenedor (`tabindex=-1`, `aria-labelledby`). Queda atrapado dentro. El fondo lleva `inert`. Al cerrar vuelve a quien abrió la hoja, o a su equivalente si se volvió a pintar. Se bloquea el scroll del `body`.
- **Una hoja a la vez.** Para pasar de un paso a otro (Agregar → Editar) se reemplaza el contenido dentro de la misma hoja, sin cerrar y abrir. Un diálogo sí puede abrirse encima de una hoja.

### 3.3 Diálogo (`Dialog`)
- Centrado, `min(440px, 100vw − 32px)`, radio 16, padding `--cu-s-5`. Entra con escala .97 → 1 y opacidad en 200 ms, y sale en 150 ms.
- `role="dialog"`, o `alertdialog` si es una confirmación. `Esc` y scrim equivalen a Cancelar.
- Se elimina el `useEffect` de `Esc` propio de `AplicarDialog`: debe usar `Dialog` y su pila de capas.

### 3.4 Menús y popovers
- Se anclan al botón, alineados a la derecha si no caben, y se voltean hacia arriba si no hay espacio abajo. Se montan en portal con `--cu-z-menu`, para que funcionen dentro de hojas.
- Teclado: ↑/↓ recorren las opciones, `Enter` activa, `Esc` cierra y devuelve el foco al botón, `Tab` cierra.
- Aparecen con `cu-rise` de 160 ms.

### 3.5 Pila
Solo la capa de arriba reacciona a `Esc` y `Tab` (la pila de `modal.tsx` se conserva). Orden de cierre con `Esc`: menú → diálogo → hoja.

---

## 4. Confirmación y acciones destructivas

### 4.1 Niveles
| Nivel | Cuándo | Patrón |
|---|---|---|
| **N0 · sin confirmar** | Cambios reversibles y no destructivos: renombrar, mover, reordenar, agregar, duplicar, publicar/despublicar | Se ejecuta. Si no es evidente, aviso breve |
| **N1 · confirmar + deshacer** | Quita contenido creado por el coach: quitar una sesión del plan, **vaciar semana**, **eliminar semana**, **eliminar mesociclo/plantilla**, eliminar entrenamiento o ejercicio | Diálogo de confirmación → se ejecuta → aviso de 6 s con **Deshacer** |
| **N2 · confirmar con consecuencias** | Afecta a otras personas o a datos ya entregados: cancelar un plan aplicado, quitar atletas, cancelar asignados | Diálogo con lista de afectados y conteo en el botón ("Cancelar 12 sesiones"). Sin deshacer si la API no lo permite: se dice en el cuerpo |

### 4.2 Anatomía del diálogo de confirmación (`ConfirmDialog`)
- **Título:** pregunta con verbo + objeto entre «»: `¿Eliminar la semana 3?`, `¿Quitar «Series 4×8 min Z4» del miércoles?`
- **Cuerpo**, máximo 2 párrafos cortos:
  1. Qué se pierde y qué pasa con lo demás ("Las semanas 4–5 pasan a ser 3–4").
  2. Qué **no** se pierde, en `--cu-ink2` ("Los entrenamientos siguen en tu biblioteca. Lo ya aplicado a atletas no cambia.").
  - Si hay atletas afectados, va un recuadro `--cu-warn-bg` con el conteo.
- **Botones** (derecha): `[Cancelar]` (secundario, **con el foco inicial**) y `[Verbo + objeto]` (`cu-btn-danger`: fondo `--cu-bad`, texto blanco). Nunca "Aceptar", "Sí" ni "OK".
- `Enter` activa el botón que tiene el foco, así que un `Enter` accidental cancela.
- Tras ejecutar: aviso abajo al centro (`--cu-z-toast`, fondo `--cu-ink`, `role="status"`) con el texto "Semana 3 eliminada" y **Deshacer**. Dura 6 s y solo hay un aviso a la vez. Deshacer revierte con una sola llamada a la API.
- Botones destructivos fuera de diálogos: `btn-danger-ghost` (texto `--cu-bad`, *hover* `--cu-bad-bg`) y siempre al final de su grupo o menú, después de un separador.

---

## 5. Cambios sin guardar

### 5.1 Dos modelos de guardado (declarar cuál usa cada vista)
- **Autoguardado:** cada cambio se manda al instante (estructura del plan con `plans.update`). No existe el estado "sin guardar". El encabezado muestra el estado de guardado. Los campos de texto en línea guardan con `Enter`/*blur* y `Esc` revierte.
- **Guardado explícito:** borradores (editor de sesión en la hoja, editor de entrenamiento). Hay cambios sin guardar cuando el borrador ≠ lo guardado.

### 5.2 Aviso (`useUnsavedGuard(dirty, { onSave, label })`)
Se activa en cualquier salida mientras haya cambios sin guardar:
- cerrar la hoja (✕, `Esc`, scrim, "Cerrar");
- **atrás del navegador o gesto**: escuchar `popstate`, volver a meter la entrada con `history.pushState` y mostrar el diálogo;
- clic en enlaces internos (riel, ruta), capturando `a[href]` en el cascarón;
- pasar a otro elemento dentro de la misma hoja;
- cerrar la pestaña o recargar: `beforeunload` nativo, sin texto propio.

Diálogo:
- **Título:** ¿Descartar los cambios?
- **Cuerpo:** Hay cambios sin guardar en «Series 4×8 min Z4».
- **Botones:** `[Descartar]` (danger-ghost, a la izquierda) · `[Seguir editando]` (secundario, **con el foco inicial**) · `[Guardar y cerrar]` (primario; si el borrador no es válido, deshabilitado con "Corrige los errores para guardar").

### 5.3 Indicadores
- Pie de la hoja: punto ámbar + "Sin guardar", o ✓ "Guardado".
- **Guardar** solo se habilita si hay cambios y son válidos. `Ctrl/⌘+S` guarda.

---

## 6. Barra de herramientas en listas (Biblioteca y demás)

Orden fijo de arriba abajo:
1. Encabezado de página (eyebrow con el equipo + título "Biblioteca").
2. Pestañas `cu-tabs`: **Entrenamientos · Planes · Ejercicios**.
3. **Barra de herramientas: una sola fila**, controles de 36–38 px, separación `--cu-s-2`:

```
[🔍 Buscar por nombre        ] [Subvista ▭▭] [Disciplina chips] [Filtros · 2]   ⟶   [Tarjetas|Lista] [+ Nuevo …]
```

| Hueco | Entrenamientos | Planes | Ejercicios |
|---|---|---|---|
| Búsqueda (siempre primero, 280–360 px) | ✓ | ✓ | ✓ |
| Subvista (segmentado) | — | Mesociclo · Semana (con conteo) | Catálogo · Propios · Guardados |
| Chips de disciplina (solo multideporte) | ✓ | ✓ | — |
| Botón "Filtros · n" (abre el panel bajo la fila) | Ámbito, Tipo | Ámbito, Fase, Duración | Patrón, Nivel, Equipo (`FilterSelect`) |
| Vista | Tarjetas/Lista | — | — |
| **Primaria (siempre al final)** | `+ Nuevo entrenamiento` | `+ Nuevo plan ▾` (Mesociclo, Semana) | `+ Nuevo ejercicio` |

- Los huecos que no aplican se omiten, **pero el orden no cambia nunca**. La búsqueda siempre va primero y la primaria siempre al final.
- El estado de cada pestaña vive en la URL (`?tab=planes&q=…&nivel=meso`) y se conserva al volver desde el detalle.
- El panel de filtros se despliega **debajo** de la fila, sin mover la fila.
- Menos de 768 px: la búsqueda ocupa la fila 1. El resto va en la fila 2 con scroll horizontal. La primaria se vuelve botón de icono `+`.
- **Filas de lista:** el clic abre el detalle (ruta), **sin panel lateral**. Con *hover* o foco aparece un ⋯ con las mismas acciones que el menú del detalle (Aplicar a atletas, Duplicar, Publicar, Eliminar).
- El "Crear" global se reemplaza por la primaria según la pestaña. "Crear mesociclo" crea el plan y navega al constructor con el título seleccionado.
- La vista "Jerarquía" de Planes queda como opción secundaria del segmentado de subvista o se retira (por decidir con el dueño).

---

## 7. Foco

```css
.coach-ui :focus-visible { outline: 2px solid transparent; outline-offset: 2px; box-shadow: var(--cu-ring); }
.coach-ui :where(input, select, textarea):focus { border-color: var(--cu-accent); box-shadow: var(--cu-ring); outline: 2px solid transparent; }
.coach-ui [aria-selected="true"]:focus-visible,
.coach-ui .is-dark:focus-visible { box-shadow: var(--cu-ring-strong); }
```
- **Nada de cajas gruesas ni contornos de 2 px sólidos.** Se reemplaza la regla actual `outline: 2px solid var(--cu-ink)`.
- El `outline` transparente no se ve, pero hace que el modo de alto contraste de Windows dibuje el contorno.
- Solo con `:focus-visible`: un clic de ratón no muestra anillo (los campos de texto sí lo muestran al editar).
- Ítems de menú y de lista: el foco se marca con fondo `--cu-soft`, sin anillo.
- Elementos SVG (bandas de la gráfica): el foco se marca con relleno `rgba(45,98,238,.12)` y trazo `--cu-accent` de 1 px.
- Nunca se quita el foco sin dar una alternativa.

---

## 8. Movimiento

| Uso | Duración | Curva |
|---|---|---|
| Hover, press, color | `--cu-d-fast` 120 ms | `--cu-ease` |
| Scrim, menús, riel | `--cu-d-base` 180 ms (menús 160) | `--cu-ease` |
| Entrada de hoja | `--cu-d-in` 240 ms | `--cu-ease` |
| Salida de hoja / diálogo | 200 / 150 ms | `--cu-ease-in` |
| Entrada de diálogo | 200 ms | `--cu-ease` |
| Aparición de contenido (`cu-reveal`) | 280 ms, escalonado 40 ms | `--cu-ease` |
| Barras de gráfica | 320 ms, escalonado 12–40 ms, **solo la primera vez que se pintan** | `--cu-ease` |
| Aviso | 200 ms entrada / 150 ms salida | `--cu-ease` / `--cu-ease-in` |

- Todo lo que entra también sale animado. Las salidas son más cortas que las entradas.
- No se repiten animaciones de entrada al volver a pintar por un cambio de datos (por ejemplo, las barras al cambiar de semana).
- `prefers-reduced-motion`: sin desplazamientos. Solo fades de ≤ 120 ms (la regla actual se conserva).

---

## 9. Constructor de planes — especificación

Ruta: `/teams/[teamId]/coach/constructor/[planId]`. Archivos: `constructor-view.tsx`, `session-panel.tsx` (pasa a ser `session-sheet.tsx`), `constructor.css`.

### 9.1 Mesociclo y semana: qué es cada cosa (respuesta al dueño)

**En el código** existe un solo objeto: el **plan** (`training_plan`).
- Tiene `kind` (`"meso"` o `"week"`) y `weeksCount` (1–16).
- Cada semana es una fila `training_plan_week` (número, nombre, enfoque, notas).
- Cada semana tiene días 1–7 con "huecos" (`training_plan_workout`) que apuntan a un **entrenamiento** (`routine`).

- **Mesociclo** = plan con `kind: "meso"`. Es un bloque de 1 a 16 semanas (se crea con 4) con una **fase** (Transición, Base, Construcción, Específica, Competición) y un nivel. Es lo que la Temporada coloca como bloque (`blocks[].planId`). En el constructor, **el plan completo es el mesociclo**: la gráfica muestra todo el bloque.
- **Semana** tiene **dos significados** y ahí está la confusión:
  1. **Semana del mesociclo** (S1, S2…): una parte del plan. No existe fuera de él y no aparece sola en la biblioteca.
  2. **Plantilla de semana**: un plan con `kind: "week"`, guardado aparte en Biblioteca › Planes › Semana para reutilizarlo.
- **Hoy la UI no distingue nada:**
  - El constructor nunca dice "Mesociclo".
  - Una plantilla de semana se abre con el mismo layout.
  - Se le pueden agregar semanas con el "+" y queda como `kind: "week"` con varias semanas, lo cual no tiene sentido.
  - No hay forma de pasar semanas entre plantillas y mesociclos.

Jerarquía: **Temporada › Mesociclo › Semana › Día › Sesión (entrenamiento)**.

**Cómo se hace evidente en la UI:**
- Etiqueta de tipo junto al título: **"Mesociclo · 4 semanas"** o **"Plantilla de semana"**, con ⓘ. El popover del ⓘ explica los dos conceptos y muestra la jerarquía, con el nivel actual en negrita.
- Mesociclo: gráfica de todo el bloque con **pestañas "Semana 1…n" alineadas debajo de cada banda**, y una tarjeta "Semana N" debajo. Lo grande contiene lo chico: se lee de arriba abajo.
- Plantilla de semana: **sin pestañas ni "+ Semana"**. La gráfica muestra 7 días con etiquetas L–D y el título de la tarjeta es "Semana" sin número. Para agregar semanas hay que pasar por ⋯ → **Convertir en mesociclo** (con confirmación).
- Puentes explícitos entre los dos:
  - menú de la semana → **Guardar como plantilla de semana**;
  - **Insertar desde la biblioteca…** (en el menú de la semana, en "+ Semana" y en el estado vacío).
- En Biblioteca › Planes, el segmentado "Mesociclo · Semana" usa las mismas palabras.

### 9.2 Estructura de componentes
```
ConstructorView
├─ DetailHeader                 (compartido, §2)
│   ├─ Breadcrumb  "Equipo / Planes /"
│   ├─ InlineTitle (plan.name → plans.update {name})
│   ├─ KindTag (+ popover ⓘ) · PhaseTag (menú) · TeamTag (si está publicado)
│   ├─ SaveStatus · Button primary "Aplicar a atletas" · OverflowMenu
├─ LoadChartCard
│   ├─ cabecera: h2 "Carga diaria" · leyenda · [+ Semana ▾]
│   ├─ LoadCurve (SVG: bandas por semana, barras por día, media de 7 días)
│   └─ WeekTabs (role=tablist, alineadas 1:1 con las bandas)   ← reemplaza cons-strip
├─ WeekCard
│   ├─ WeekHeader: h2 "Semana N" · WeekFocus (en línea) · stats · ‹ › · WeekMenu
│   ├─ EmptyPlanBanner (solo si el plan no tiene sesiones)
│   └─ DayGrid → DayColumn ×7 → SessionCard* + AddSlotButton
├─ WeekSummary (Disciplinas · Tiempo por zona)
├─ SessionSheet (modo: edit | add | weekLibrary)   ← Sheet 480 px
├─ ConfirmDialog · UnsavedGuard · Toast
```

### 9.3 Encabezado
- Ruta: `Demo Club Triatlón / Planes /`. "Planes" → `/coach/biblioteca?tab=planes` con los filtros que había.
- Título: `InlineTitle` (§2). Al llegar desde "Nuevo plan", el título viene con el texto seleccionado.
- `KindTag`: chip de 26 px, `<b>Mesociclo</b> · 4 semanas` + ⓘ de 14 px. Al hacer clic abre el popover de §9.1 (340 px).
- `PhaseTag`: punto con el color de la fase (`--cu-phase-1…5`) + nombre, o "Sin fase". Abre un menú con las 5 fases y "Sin fase".
- `TeamTag`: solo si está publicado ("Equipo", con icono de usuarios). Si es personal no se muestra nada.
- Primaria: **Aplicar a atletas** → `AplicarDialog` (flujo actual).
- Menú ⋯ (en este orden):
  1. Renombrar (enfoca y selecciona el título)
  2. Duplicar mesociclo → `plans.duplicate`, aviso "Copia creada" con **Abrir**
  3. Publicar al equipo / Dejar de publicar (indica "Personal" o "Equipo") → `plans.publish`/`unpublish`, aviso
  4. Propiedades… → diálogo con Fase, Nivel y Descripción
  5. Aplicado a N atletas → diálogo de solo lectura con `plans.usage`. Solo aparece si N > 0
  6. Convertir en mesociclo (solo en plantillas de semana)
  7. — separador —
  8. **Eliminar mesociclo** (N1, §9.8)

### 9.4 Gráfica y pestañas de semana
- Tarjeta con `--cu-r-surface`, padding 20/24. Cabecera: `h2` (Barlow 22/600) + leyenda en 12 px ("▮ ECO por día ─ media 7 días", o "Minutos por día" sin modelo, con ⓘ "Sin modelo de ECOs: configúralo en Ajustes › Carga") + `[+ Semana ▾]` (secundario sm). El botón no aparece en plantillas de semana ni con 16 semanas.
- SVG de 150 px de alto con `preserveAspectRatio="none"`:
  - bandas por semana (con *hover* `rgba(17,17,17,.035)`; la seleccionada `rgba(45,98,238,.07)`);
  - separadores entre semanas en `--cu-line-hair`;
  - barras al 62 % del espacio del día (`--cu-phase-2`; la semana seleccionada en `--cu-accent`);
  - línea de la media de 7 días en `--cu-ink` de 2 px con `non-scaling-stroke`.
- Clic en una banda = seleccionar esa semana.
- **WeekTabs:** `grid-template-columns: repeat(n, 1fr)` en el mismo ancho que el SVG, así cada pestaña queda debajo de su banda. Cada pestaña (mínimo 64 px de alto, radio 10) muestra:
  - "Semana N" (12/700 `--cu-ink2`);
  - carga (Barlow 20/600, "412 ECO", o "—" si no hay);
  - enfoque (12 px, cortado con elipsis, o "Sin enfoque").
  - Seleccionada: fondo `--cu-ink` y texto blanco (patrón actual de `cons-weekbtn`). Con *hover*, foco o selección aparece un ⋯ de 30 px arriba a la derecha que abre el **WeekMenu**.
  - `role="tab"`, ←/→ para cambiar y `Enter`/`Espacio` para seleccionar.
- La semana seleccionada vive en la URL (`?semana=2`).
- Menú `+ Semana ▾`: **Semana vacía** · **Copia de la semana N** · **Desde la biblioteca…**

### 9.5 Tarjeta de semana
- Cabecera (gap 12):
  - `h2` "Semana N" (`tabindex=-1`, destino del foco al cerrar la hoja);
  - **WeekFocus**: input en línea sin borde, 14 px, placeholder "Añadir enfoque de la semana…". Guarda con *blur*/`Enter` (`weekMeta.focus`) y `Esc` revierte;
  - estadísticas en 13 px ("**8** sesiones · **7 h 45** · **468** ECO");
  - ‹ › (ghost sm);
  - ⋯ que abre el WeekMenu.
- **WeekMenu**:
  1. Duplicar semana
  2. Insertar semana vacía después
  3. Mover a la izquierda / derecha
  4. — separador —
  5. Guardar como plantilla de semana
  6. Insertar desde la biblioteca…
  7. — separador —
  8. **Vaciar semana** (N1)
  9. **Eliminar semana** (N1; deshabilitado si es la única)
  - En plantillas de semana solo quedan: Vaciar e Insertar desde la biblioteca (si está vacía).
- **DayGrid:** una superficie con borde `--cu-line-hair` y radio 12, con 7 columnas `minmax(132px, 1fr)` separadas por líneas finas (patrón R1; se eliminan las cajas grises `cons-day`). Si no cabe, scroll horizontal.
  - **DayColumn:** padding 10/8, mínimo 220 px de alto, separación 6.
    - Cabecera: "Lun" (13/700) a la izquierda y el total del día ("1 h 45", 12 px `--cu-ink2`) a la derecha.
    - Día de descanso (sin sesiones, en un plan con contenido): "Descanso" en 12 px `#9a9a92`, centrado.
  - **SessionCard:** botón de ancho completo, fondo `--cu-card`, borde 1 px `--cu-line` y **borde superior de 3 px con el color de la disciplina**, radio 8, padding 8/28/8/10.
    - Contenido: nombre (13/600) y una línea en 12 px `--cu-ink2` con "62 min · 110 ECO" ("aprox." si es estimado; en fuerza, "Fuerza · sin carga").
    - `aria-label` = "Carrera: Series 4×8 min Z4, 62 min, 110 ECO".
    - *Hover:* borde `--cu-ink2`.
    - Clic: abre la hoja en modo editar.
    - ⋯ en la esquina (30 px, visible con *hover* o foco): Editar · Duplicar en el mismo día · Mover… · — · **Quitar del plan**.
  - **AddSlotButton:** al pie de la columna (`margin-top: auto`), 32 px, borde discontinuo `#c9c9c3`, "+ Añadir".
    - Visible con *hover*/foco de la columna, o **siempre** si la columna está vacía en un plan vacío.
    - `aria-label` "Agregar sesión el miércoles". Abre la hoja en modo agregar.
- **EmptyPlanBanner** (plan sin sesiones), dentro de la tarjeta, arriba de la rejilla: fondo `--cu-soft`, radio 12, padding 12/14.
  - Texto: "**Este mesociclo aún no tiene sesiones.** Agrega la primera con *Añadir* en cualquier día, o trae una semana ya armada."
  - Botón: `[Insertar semana desde la biblioteca]`.

### 9.6 Resumen de semana
Tarjeta de 2 columnas (1 columna si < 800 px):
- **Disciplinas:** filas con punto, nombre, barra proporcional de 6 px con el color de la disciplina y minutos.
- **Tiempo por zona:** barra de zonas de 26 px con `--cu-z*`, debajo el texto "Z1 1 h 10 · Z2 4 h 05…" y la nota "Rangos genéricos, sin zonas de un atleta."

Se ocultan las notas largas actuales del resumen ("Sin modelo de ECOs…", "n sesiones no suman carga"). Pasan al ⓘ de la leyenda de la gráfica.

### 9.7 Hoja de sesión (480 px, §3.2)
**Modo editar** (`?sesion=<workoutId>`):
- Cabecera:
  - eyebrow con punto de disciplina + "Carrera · Semana 2 · Miércoles";
  - **nombre editable** (Barlow 24/700, input en línea);
  - ✕.
- Cuerpo (secciones separadas por 20 px, títulos de sección 12/700 en mayúsculas `--cu-ink2`):
  1. Si el entrenamiento aparece más de una vez en el plan, nota en `--cu-soft`: "Este entrenamiento aparece **N veces** en el plan: el cambio aplica a todas. Lo ya aplicado a atletas no cambia."
  2. **Pasos** (resistencia):
     - Cada paso: nombre editable · minutos · zona Z1–Z5 · ✕, con fondo `--cu-soft` y **borde izquierdo de 3 px con el color de la zona**.
     - Repetición: contenedor con borde discontinuo, "4 × repetir", pasos de Trabajo y Recuperación.
     - Botones `+ Paso` y `+ Repetición`.
     - En fuerza: nota "Las sesiones de fuerza se editan en su editor completo" + botón `Abrir editor de fuerza ↗`.
  3. **Carga estimada:** "62 min · **110 ECO** (aprox.)" + barra de zonas pequeña. Se actualiza mientras se edita (`aria-live`).
  4. **Ubicación:** Semana (solo en mesociclos) · Día + `[Mover aquí]`. Mover se guarda al instante, la hoja sigue abierta y aparece un aviso con Deshacer.
- Pie:
  - izquierda: `[🗑 Quitar del plan]` (danger-ghost, N1);
  - derecha: indicador de guardado · `[Cerrar]` · `[Guardar]` (primario, solo con cambios válidos).
  - Guardar usa `routines.updateContent` con `expectedUpdatedAt`, como hoy.

**Modo agregar** (`?agregar=2-3`):
- Eyebrow "Semana 2 · Miércoles", título "Agregar sesión".
- **Desde cero:** 4 botones (Natación, Ciclismo, Carrera, Fuerza) con punto de color.
- **Desde tus entrenamientos:** búsqueda (con foco al abrir) y lista con punto, nombre y "Carrera · 1 h 05". El "+" aparece con *hover*.
- Al elegir, **la misma hoja pasa a modo editar** con la sesión nueva, sin cerrar ni abrir. "Desde cero" deja el nombre seleccionado.

**Modo biblioteca de semanas:** lista de plantillas de semana con nombre, "7 sesiones · 8 h 10 · 520 ECO" y una mini gráfica de 7 barras. El eyebrow dice dónde caerá la semana: "Se usará en la semana 1 (está vacía)" o "Se insertará como semana 3".

### 9.8 Acciones destructivas del constructor (textos exactos)
| Acción | Título | Cuerpo | Botón | Después |
|---|---|---|---|---|
| Quitar sesión | ¿Quitar «{nombre}» del {día}? | Se quita solo de la semana {N}. El entrenamiento sigue en tu biblioteca y lo ya aplicado a atletas no cambia. | Quitar sesión | Aviso "«{nombre}» quitada del {día}" + Deshacer |
| Vaciar semana | ¿Vaciar la semana {N}? | Se quitarán sus {k} sesiones. La semana se conserva con su enfoque. | Vaciar semana | Aviso + Deshacer |
| Eliminar semana | ¿Eliminar la semana {N}? | Se quitarán sus {k} sesiones del plan. Las semanas {N+1}–{W} pasan a ser {N}–{W−1}. / Los entrenamientos siguen en tu biblioteca. Lo ya aplicado a atletas no cambia. | Eliminar semana | Aviso + Deshacer |
| Eliminar mesociclo | ¿Eliminar «{nombre}»? | Se quitará de la biblioteca con sus {W} semanas y {k} sesiones. [recuadro de aviso: **{n} atletas** lo tienen aplicado. Sus sesiones programadas **no** cambian ni se borran.] Los entrenamientos que usa siguen en tu biblioteca. | Eliminar mesociclo | Navega a Planes + aviso "Eliminado: «{nombre}»" + Deshacer |
| Convertir en mesociclo (no destructivo, botón primario) | ¿Convertir en mesociclo? | Las plantillas de semana tienen una sola semana. Para agregar más, este plan pasa a ser un mesociclo. Si quieres conservar la plantilla, duplícala antes. | Convertir y agregar semana | Aviso |

### 9.9 Estados
- **Cargando:** esqueleto con la forma real: ruta 180×14, título 280×36, chips, gráfica de 150 px, n pestañas de 64 px y 7 columnas de 220 px.
- **Vacío:** el título viene seleccionado. La gráfica muestra la línea base y, centrado, "La curva aparece cuando agregas sesiones de resistencia con duración." Las pestañas muestran "—" y "Sin enfoque". Se ve el EmptyPlanBanner y "+ Añadir" en todas las columnas.
- **Error al cargar:** estado de página completa con "No se pudo cargar el plan." `[Reintentar]` `[Volver a Planes]`. Con NOT_FOUND/FORBIDDEN, el mensaje de `describeError` y solo "Volver a Planes".
- **Error al guardar / CONFLICT:** el estado de guardado pasa a rojo con "No se pudo guardar [Reintentar]". Con CONFLICT, además, una barra bajo el encabezado (`--cu-bad-bg`, radio 10): "El plan cambió desde que lo abriste (otra pestaña o el conector). [Recargar plan]".
- **Móvil (< 1024 px):** solo consulta.
  - Banda pequeña "Edita desde escritorio".
  - Encabezado sin ⋯ destructivo.
  - Gráfica y pestañas con scroll horizontal.
  - Rejilla L–D convertida en lista por día.
  - Sin "+ Añadir" ni ⋯ de sesión. Tocar una sesión abre la hoja en solo lectura (pantalla completa).

### 9.10 Notas de implementación (API)
- Eliminar la semana N: **una sola** llamada a `plans.update`, con `replaceWorkouts` (las semanas > N bajan una posición), `weekMeta` también desplazado y `weeks: W−1`. Hay que verificar que `replaceWorkouts` conserve `notes`.
- Vaciar semana: `removeWorkoutIds` con los huecos de esa semana.
- Duplicar o insertar una semana en medio: `replaceWorkouts` desplazado + `weeks: W+1`. Al final: `addWorkouts` + `weeks`.
- Eliminar el plan: `plans.update { status: "archived" }`. La biblioteca ya excluye archivados (`includeArchived: false`). Deshacer = volver al estado anterior.
- Duplicar: `plans.duplicate`. Publicar: `plans.publish` / `plans.unpublish`. Aplicado a N: `plans.usage`.
- **Por verificar o agregar:**
  - que `planUpdateInputSchema` acepte `phase`, `level`, `kind` (para la etiqueta de fase, Propiedades y Convertir en mesociclo);
  - que `plans.create` acepte `kind: "week"` (para Guardar como plantilla de semana);
  - que el servicio impida `weeks > 1` cuando `kind = "week"`.
- Deshacer: guardar el `schedule` previo y reaplicarlo con `replaceWorkouts` + `weeks` + `weekMeta` (y `expectedUpdatedAt` actual).
- Se eliminan: `cons-main.has-panel`, el "modo enfoque" de la barra lateral, `cons-strip` (reemplazada por WeekTabs) y `cons-desktop-note` como tarjeta (queda como banda pequeña solo en móvil).

### 9.11 Dónde quedan las acciones del panel de Biblioteca › Planes (se elimina)
| Panel anterior (`planes-tab.tsx › Detail`) | Ahora |
|---|---|
| Nombre (solo lectura) | Título editable en el encabezado |
| Eyebrow de nivel (Mesociclo/Semana) | `KindTag` + ⓘ |
| Insignia Personal / Publicada al equipo | ⋯ › Publicar al equipo + `TeamTag` si está publicada |
| Insignia de fase / nivel | `PhaseTag` · ⋯ › Propiedades… |
| Disciplinas y semanas | Etiqueta "4 semanas", colores de la rejilla y resumen |
| Curva semanal | Gráfica de carga diaria |
| Publicar / Despublicar | ⋯ |
| Editar | Desaparece (abrir ya es editar) |
| Aplicar a atletas | Botón primario del encabezado (y ⋯ en la fila de la lista) |
| Cerrar | Ruta "Planes" / atrás del navegador |
| Nota "Editar no cambia lo ya asignado" | Solo en `AplicarDialog` y en la nota de la hoja de sesión |
| **Nuevo:** Duplicar, Eliminar, Aplicado a N, Convertir en mesociclo, Guardar/Insertar semana | ⋯ del encabezado y WeekMenu |

### 9.12 Teclado
- `Esc` cierra la capa de arriba. En título y enfoque revierte el texto.
- `Enter` guarda un campo en línea.
- ←/→ cambian de semana en las pestañas.
- `Ctrl/⌘+S` guarda en la hoja.
- `Tab` queda atrapado dentro de hojas y diálogos.

---

## 10. Lista de revisión para cualquier pantalla nueva
- [ ] Ningún panel comparte layout: toda hoja es una capa que se superpone, sale animada y se cierra con ✕/Esc/scrim/atrás.
- [ ] Un solo botón primario por vista. Las destructivas van al final del ⋯, en rojo, con confirmación N1/N2.
- [ ] Encabezado de detalle: ruta + título en línea + ≤ 3 chips; sin párrafos.
- [ ] Listas: búsqueda primero, primaria al final, el mismo orden en todas las pestañas.
- [ ] Foco con `--cu-ring`, nunca un contorno grueso.
- [ ] Toda salida con cambios sin guardar pasa por `useUnsavedGuard`.
- [ ] Movimiento con los tokens de §8 y `prefers-reduced-motion` respetado.
- [ ] Estados de carga, vacío y error diseñados, no solo el estado lleno.
