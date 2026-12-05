# Auditoría UI/UX — Portal del coach (entorno multideporte)

> **Fecha:** 2026-12-05. **Rama:** `claude/affectionate-wright-kjej7k` (la que despliega Railway → `multideporte`).
> **Cuenta usada:** `coach.resistencia@gmail.com` (equipo Demo Resistencia, 2 atletas, 3 entrenamientos).
> **Estado:** solo notas. No se ha corregido nada.

## 1. Diagnóstico general

| # | Problema | Dónde se ve | Impacto |
|---|---|---|---|
| G1 | **Dos portales conviven.** Al iniciar sesión se cae en el portal viejo (`/plantillas`, menú Dashboard · Equipo · Entrenamientos · Ejercicios · Explorar · Atletas). "Dashboard" abre el portal nuevo, que esconde el menú viejo y muestra otro (Inicio · Atletas · Zonas · Planificación · Biblioteca · Equipo · Ajustes) | Login → `/plantillas` → `/coach` | El coach no sabe en qué app está ni cómo volver |
| G2 | **Enlaces del portal nuevo regresan al viejo:** Equipo → `/equipo`, "Gestionar equipo", "Asignar sesión" → `/sesiones/new`, el texto vacío de Biblioteca manda a "Rutinas" (no existe en el menú nuevo) | Inicio, Biblioteca, Expediente | Cambia el estilo a medio flujo |
| G3 | **Entrenamientos, Ejercicios, Explorar, Asignados y el editor de rutinas no existen en el portal nuevo** | Menú nuevo | No se puede crear ni asignar un entrenamiento sin salir del portal nuevo |
| G4 | **Estética genérica:** todo es píldora (nav activa, filtros, botones, segmentados, etiquetas); misma tarjeta blanca de radio 24 para todo; Barlow en cada título; sin jerarquía de tamaños; sin iconografía propia | Todas | Se lee como plantilla de IA, sin marca |
| G5 | **Vacíos que no guían:** guiones "—" como números héroe, tarjetas que solo dicen "Sin…", ningún CTA hacia la acción que llenaría la pantalla | Inicio, Expediente, Temporada, Biblioteca | La primera visita no explica qué hacer |
| G6 | **Sin movimiento:** cambio de pantalla en seco, gráficas sin entrada, sin transición entre pestañas | Todas | Se siente lenta aunque cargue en ~1 s |
| G7 | **Un 429 (rate limit) de la API manda al login** | Recorrido rápido de 6 pantallas | Sesión perdida por navegar rápido; con datos reales empeora |
| G8 | Datos demo pobres: sin sesiones hechas, sin RPE, sin comentarios, sin mesociclos ni temporadas | Todo | No se puede evaluar el diseño lleno |

## 2. Por pantalla

### Inicio (`/coach`)
- Números héroe en "—" a tamaño héroe: el guion pesa más que cualquier dato. Vacío debería ser una guía ("Asigna la primera semana para ver el cumplimiento"), no un guion gigante.
- "Atletas con atención 2 de 2" solo porque no tienen plan: la alarma pierde valor. Distinguir *atención* (algo salió mal) de *pendiente de configurar* (sin plan, sin zonas).
- Botón "Ver" negro circular desproporcionado junto a una fila de texto pequeño; en móvil dos botones grandes por pendiente.
- Columna Carga con dos guiones apilados; columna Atención repite "▲ Atención" en cada fila.
- "Gestionar equipo" como enlace subrayado suelto al pie.
- La tabla de atletas duplica casi igual la página Atletas.

### Atletas (`/atletas`, vista vieja dentro del menú nuevo)
- Lista gris con correo y "0/0 · RPE —" alineados a la derecha sin encabezados: no se entiende qué es cada número.
- Duplica la tabla del Inicio; debería ser el directorio completo (búsqueda, filtros por disciplina/grupo, estado de invitación).

### Expediente (`/coach/atletas/[id]`)
- Título de página "Atleta" + tarjeta con el nombre: doble encabezado.
- Pestañas en píldora negra iguales a la nav y a los filtros: no se distingue navegación de filtro.
- Vacío = 5 tarjetas "Sin…" apiladas. Debería ser un solo estado con la acción: "Asignar plan / Aplicar mesociclo".
- "La voz de Atleta": usa el primer nombre, y el atleta demo se llama "Atleta …" → texto roto. Revisar el patrón.
- Navegación de semana con "‹ Anterior / Siguiente ›" en píldoras sueltas, lejos del dato.

### Zonas del equipo (`/coach/zonas`)
- Mensaje contradictorio: "no se puede saber qué zonas están viejas" y aun así todos marcados "Zonas viejas · más de 8 sem".
- Etiqueta naranja que se parte en dos líneas.
- No muestra la referencia (FTP, ritmo umbral, CSS), que era el número clave según V36.
- "48 sem" sin unidad clara (¿antigüedad?).

### Planificación / Temporada (`/coach/temporada`)
- Vacío con un solo botón "Aplicar plantilla" y ninguno para **crear** temporada o competencia.
- No hay acceso al constructor de mesociclos desde el menú; solo se llega por la Biblioteca.

### Biblioteca (`/coach/biblioteca`)
- Abre en "Mesociclo · 0" aunque hay 3 sesiones: primera impresión vacía.
- Tres filas de filtros en píldora antes de ver un solo resultado.
- Panel derecho vacío ("Elige una plantilla…") ocupando espacio sin aportar.
- No hay botón "Crear" visible.

### Móvil (390 px)
- Barra inferior con 7 destinos y etiquetas apretadas ("Planificación", "Biblioteca"): máximo recomendado 5.
- Los tres héroes del Inicio apilados ocupan la primera pantalla completa sin dar información.

## 3. Referencias revisadas

- TrainingPeaks Coach: lista de atletas persistente al lado del calendario y dashboard de gráficas configurable ([guía](https://help.trainingpeaks.com/hc/en-us/articles/231470308-TrainingPeaks-Coach-User-Guide)).
- Tendencias 2026: 84 % de dashboards SaaS con barra lateral con etiquetas; densidad alta con divulgación progresiva ([SaaSFrame](https://www.saasframe.io/blog/the-anatomy-of-high-performance-saas-dashboard-design-2026-trends-patterns), [925 Studios](https://925studios.co/blog/saas-dashboard-design-examples-2026)).
- Linear y Attio como referencia de chrome silencioso y densidad ([AdminLTE 2026](https://adminlte.io/blog/25-best-dashboard-design-examples-for-2026-real-products-principles/)).
- Pendiente: plantilla de dashboard que propondrá el dueño.

## 4. Decisiones del dueño (2026-12-05)

| # | Decisión |
|---|---|
| A1 | Un solo portal: el diseño viejo sale en todo lo posible; las vistas viejas se **reconstruyen** con el sistema nuevo |
| A2 | Ejercicios, Explorar y Entrenamientos se funden en **Biblioteca** |
| A3 | Se mantienen las decisiones visuales V1–V61 (azul `#2D62EE`, claro, Inter + Barlow…), pero se corrige lo genérico |
| A4 | Movimiento: gráficas que se dibujan, contenido que aparece por partes, transiciones entre vistas sin "apagar y prender", skeletons; un detalle "wow" contenido. Nunca debe sentirse lento |
| A5 | Rendimiento: paginar todo (lección de AIYM, que cargaba todas las rutinas) |
| A6 | Vacíos de primera vez que expliquen a dónde ir (skeleton o plantilla de dónde irá la información) |
| A7 | Datos demo ricos (macrociclos, mesociclos, sesiones hechas, comentarios) en el entorno multideporte |
| A8 | **Dos modos de portal:** *completo* (fuerza + natación, ciclismo, carrera y combinados) y *clásico* (solo fuerza). Se activa en Ajustes, sin separar en BD. Macro y mesociclos son universales; lo exclusivo del completo es lo multideporte. Más adelante se limitará a usuarios de pago |
| A9 | Se trabaja y se hace push directo a `claude/affectionate-wright-kjej7k` |
| A10 | **Datos demo:** equipo nuevo "Demo Club Triatlón" (~15 atletas mixtos, 12 semanas de historial con sesiones hechas/saltadas, RPE, comentarios, temporada con competencia A, mesociclos y zonas) + un coach vacío para revisar la primera visita. Script en el repo, activado/desactivado por su propia variable; nunca corre en producción |
| A11 | **Modo multideporte por equipo**, disponible solo para una lista de usuarios autorizados hasta definir el pago |
| A12 | **Modo clásico** conserva Inicio, Atletas, Planificación (macro y meso), Biblioteca y Equipo; sin Zonas, tests ni disciplinas de resistencia |
| A13 | La app móvil del atleta queda fuera de este ciclo |
| A14 | Forma de trabajo: no presentar opciones; implementar una propuesta y corregir sobre ella. **No implementar hasta que el dueño lo indique** (2026-12-05) |

## 5. Referencias del dueño (2026-12-05)

Capturas enviadas por el dueño (Dribbble no se pudo abrir desde el entorno). Lo que el dueño destaca de cada una:

| Referencia | Qué tomar | Dónde aplicarlo |
|---|---|---|
| [Training Program Dashboard](https://dribbble.com/shots/27146183-Training-Program-Dashboard) | Mucho contenido agrupado de forma limpia | Inicio / Expediente |
| [Corporate LMS Employee Dashboard](https://dribbble.com/shots/25810133-Corporate-LMS-Employee-Dashboard) | Organización y agrupación de tarjetas | Sistema de rejilla general |
| [Training Finder Dashboard](https://dribbble.com/shots/14296759-Training-Finder-Dashboard) | Uso de imágenes | Más adelante: Biblioteca, sobre todo rutinas (y ejercicios) |
| [SkillBuild LMS Compliance](https://dribbble.com/shots/27772709-SkillBuild-LMS-Compliance-Training-SaaS-Product) | KPIs y gráficas | Números héroe y gráficas; anticipa **gráficas complejas con filtros** (futuro) |

### 5.1 Patrones concretos que se toman

**R1 · Training Program (matriz atletas × días)**
- Filas = atletas, columnas = L–D, con líneas finas (hairlines) en lugar de tarjetas redondeadas: denso, ordenado y nada genérico.
- Primera columna fija: nombre + **próximas competencias** con su logo → en Atleta: eventos A/B/C de la temporada.
- Cada sesión es una celda con **borde superior de color por tipo** → color de disciplina (V17). El día de descanso es celda gris vacía.
- **Fila plegable:** plegada = solo el título de la sesión; desplegada = detalle (calentamiento, series, ritmo) y "Ver 20 más".
- Cabecera: título grande, selector de semana con flechas en un solo control, acción secundaria con contorno y primaria rellena.
- **Aplicar a:** modo Semana del Inicio y calendario de equipo de Planificación (sustituye la matriz de puntos actual).

**R2 · Corporate LMS (agrupación de tarjetas)**
- Rejilla de dos columnas: contenido principal a la izquierda y una **columna "Hoy" a la derecha** con tira de semana (puntos por día con sesiones) y **agenda con riel de horas**, cada bloque con borde izquierdo de color por tipo.
- Fila de 4 KPIs pequeños con icono en círculo tintado.
- Tabla con **anillo de progreso por fila** y fecha coloreada por urgencia (vencido rojo, hoy ámbar); contadores en chip ("1 vencido", "2 completados") que funcionan como filtro.
- Una tarjeta que **rompe la rejilla** (se superpone con ilustración): ese es su detalle "wow".
- **Aplicar a:** Inicio (columna "Hoy" con las sesiones del día de todo el equipo, cumplimiento como anillo por atleta, contadores de atención como filtros) y Expediente.

**R3 · Training Finder (imágenes)**
- Tarjetas con foto de portada redondeada, título, **barra de intensidad segmentada** y metadatos (duración).
- Selector de días como control segmentado con el día elegido resaltado.
- **Aplicar a (más adelante):** Biblioteca de rutinas y ejercicios, con portada e intensidad como mini barra de zonas. Pendiente decidir de dónde salen las imágenes.

**R4 · SkillBuild (KPIs y gráficas)**
- KPI: etiqueta arriba a la izquierda, icono en cuadro claro arriba a la derecha, número grande, **"periodo anterior: 236" + chip de delta** verde o rojo.
- Chrome gris sobre gris y **un solo acento** para el CTA y el dato destacado.
- **Barras apiladas:** hecho en negro, acento encima, gris para lo pendiente → igual a programado vs hecho.
- **Medidor semicircular segmentado** (91 %) con leyenda → cumplimiento del equipo; se anima llenando segmento por segmento.
- Barra lateral agrupada por secciones con encabezado pequeño y contador (badge); búsqueda con ⌘K.
- **Aplicar a:** números héroe del Inicio y Expediente, gráfica de carga, menú lateral (secciones Equipo / Planificación / Biblioteca con contador de pendientes) y búsqueda global.

### 5.2 Cómo esto corrige lo genérico (G4)

| Hoy | Cambio |
|---|---|
| Todo es píldora | Píldora solo para chips de filtro y estado; botones rectangulares con radio de 8–10 px; navegación como lista con indicador; pestañas subrayadas |
| Misma tarjeta para todo | Tres superficies: tarjeta (KPI, gráficas), tabla con hairlines (listas y matriz) y columna lateral "Hoy" |
| Guiones gigantes | KPI con periodo anterior y delta; vacío con texto que guía y skeleton de la forma real |
| Color sin función | Color solo en datos: borde por disciplina, delta, urgencia; el acento azul solo para el CTA y el dato destacado |
| Sin "wow" | Medidor segmentado que se llena, barras que crecen escalonadas, tarjeta de foco que se superpone en el Inicio (la próxima competencia A) |

## 6. Estado (2026-12-05)

| # | Estado | Nota |
|---|---|---|
| G1 | Hecho | Portal único para coaches con `coach_dashboard` (`6e66d63`, `dd96675`); el menú se adapta al modo del equipo |
| G2 | Hecho | Equipo, Asignados y Biblioteca viven dentro del portal nuevo; las rutas viejas redirigen |
| G3 | Hecho | Biblioteca (Entrenamientos, Planes, Ejercicios; Explorar absorbido) y Asignados reconstruidos; pendiente el editor de rutinas en el diseño nuevo |
| G4 | Hecho, por revisar | Rediseño de Inicio, Atletas, Expediente, Planificación y Biblioteca (botones rectangulares, pestañas subrayadas, tablas con hairlines); falta la revisión visual del dueño |
| G5 | Parcial | Estados vacíos con guía en Inicio y Temporada; falta revisar el resto en navegador |
| G6 | Parcial | Gráficas que se dibujan y curva animada del Constructor; transiciones entre vistas pendientes |
| G7 | Hecho | Un 429 ya no cierra la sesión (`c805d4e`) y las queries reintentan con backoff |
| G8 | Hecho | Seed `SEED_DEMO_MULTISPORT` (`6a80aab`): Demo Club Triatlón y coach vacío |

