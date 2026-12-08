# AIYM (All In Your Mind) — Análisis del sistema de referencia

> **Estado:** Investigación. Base para decisiones del módulo multideporte ([README.md](README.md), [decisiones.md](decisiones.md)).
> **Última revisión:** 2026-12-07.
> **Fuentes:** demo con el cliente (24-nov-2026, filial Yucatán), notas y capturas en Notion ("App de entrenamiento")
> recorrido de solo lectura del panel web (7-dic-2026) e investigación pública (al final). Se marca **[inferencia]** lo que deducimos y no está confirmado.
>
> Las capturas no se copian al repositorio porque contienen datos personales de atletas (nombres, correos,
> teléfonos). Viven solo en Notion.

---

## 1. Resumen

AIYM no es solo un software: es una **metodología de entrenamiento de resistencia con base científica**
(cuantificación de carga ECOs, zonas por umbrales, distribución trifásica) empaquetada en un sistema que usa
una **red de grupos/franquicias** ("filiales") en México y Centroamérica. El software es la herramienta interna
de esa red, no un producto pensado para cualquier entrenador.

- **Fortaleza real:** el método (ECOs, zonas, programado vs. real por zona, plantillas de mesociclo por nivel).
  Está validado en publicaciones y se usó para preparar a un triatleta olímpico (Tokio 2020).
- **Debilidad real:** la ejecución del producto (accesos compartidos, interfaz densa de escritorio, códigos
  crípticos, multi-tenencia improvisada, errores de cálculo).

Para Atleta, la oportunidad es **ofrecer el mismo rigor metodológico con un producto moderno**, sin copiar su
modelo de franquicia.

---

## 2. Quién está detrás

| Dato | Detalle | Fuente |
|---|---|---|
| Origen | España. Marca ligada a la revista *Sport Training* (allinyourmind.es, hoy redirige a allinyourmind.run) | Simposio Sport Training 2017; sportraining.es 2012 |
| Co-fundador | Dr. Roberto Cejuela (Universidad de Alicante, entrenador de triatletas internacionales), co-autor del método ECOs | Programa del 9º Simposio (2017) |
| Personas ligadas | Jonathan Esteve-Lanao (co-autor de ECOs, periodización) y Vicent Beltrán dirigieron un campus AIYM en 2012 | sportraining.es (2012) |
| Software | Las publicaciones lo citan como "All in your mind Training system®, Mexico": el software se desarrolla u opera desde México | Frontiers in Physiology, 2022 |
| Desarrollador | El paquete Android `com.dacodes.aiymath` apunta a **DaCodes**, agencia de software de Mérida **[inferencia]** | Google Play (ID del paquete) |
| Red | Filiales presenciales en CDMX, Honduras, Veracruz, Yucatán y Cd. del Carmen; dicen haber entrenado a "más de 500 atletas" | allinyourmind.run |
| Apps | App de atleta en iOS ("All In Your Mind Athlete", id1480758385) y Android (`com.aiymapp`; `com.dacodes.aiymath` ya no existe en Play) | allinyourmind.run, Google Play |
| Panel web | `app.allinyourmind.es`, con rutas `index.php?r=controlador/accion`, típicas del framework PHP Yii **[inferencia]** | URLs de la demo |

---

## 3. Metodología (lo más valioso)

### 3.1 ECOs — Equivalente de Carga Objetiva

Unidad de carga de entrenamiento creada por Cejuela y Esteve-Lanao (2011) para comparar disciplinas distintas.

```
ECOs de una sesión = Σ por zona ( minutos en la zona × puntaje de la zona ) × factor del deporte
```

- **Puntaje por zona:** de 1 a 50 según la zona (8 zonas). La tabla exacta está en Cejuela y Esteve-Lanao
  (2011, 2020). En el panel se confirmaron las zonas 1, 2 y 3 (1, 2 y 3 puntos por minuto en bloques
  continuos de carrera y ciclismo). **De la zona 4 en adelante sigue faltando:** en zona 4 las muestras van de
  4.3 a 5 puntos y no son concluyentes.
- **Factor por deporte:** carrera 1.0, natación 0.75, ciclismo 0.5. Refleja el distinto daño muscular, el costo
  energético y la dificultad de mantener la técnica. Los tres factores coinciden con lo que calcula el panel.
- **Cálculo en el panel:** los ECOs programados salen solos de los bloques de la sesión (series, repeticiones,
  distancia o tiempo, zona, pausa y recuperación). Las pausas no suman ECOs. En series, las zonas 2 y 3 dan
  entre 87 % y 96 % del puntaje nominal, así que hay un factor de ajuste que no se ha deducido.
- **Referencias de escala:** un triatleta de clase mundial promedió ~1,186 ECOs por semana, con un pico de 1,757.
- **ECS (escala subjetiva de carga):** el atleta califica de 0 a 5 cómo sintió la carga; se compara con los ECOs.
  En el panel, el "Comentario atleta" de la semana es probablemente la entrada de esto **[inferencia]**.

En la vista semanal de AIYM, los ECOs aparecen por sesión, por semana y por disciplina (programado vs. real), y el
mesociclo muestra un total (p. ej. "779 ECOs" en la semana 1).

### 3.2 Zonas de entrenamiento

- **8 zonas** por deporte, definidas con datos internos (FC) y externos (ritmo, velocidad o potencia), más una
  escala de RPE 1–10 asociada. La interfaz muestra hasta 10 filas de zonas, con las 9–10 vacías.
- Las zonas salen de pruebas (de lactato o de campo). En natación se usa el ritmo por 100 m.
- La edición por atleta es por deporte y guarda zona, velocidad, FC, kcal/min y ritmo calculado, más la "FC más
  alta vista en el último año".
- En el formulario se capturan las zonas **2, 4 y 6**; para las zonas 7 a 10 se elige un criterio (tabla abajo).
- **Modelo trifásico** (Skinner y McLellan): Fase 1 < VT1, Fase 2 entre VT1 y VT2, Fase 3 > VT2. Es la tabla
  "Fase 1/2/3 — % Tiempo / % Carga" del panel. Sirve para ver si la semana fue **polarizada** o **piramidal**
  (con un índice de polarización).

#### Criterios de las zonas 7 a 10 (deducidos el 7-dic-2026)

Se obtuvieron probando con valores ficticios la consulta de cálculo del formulario. Natación usa los mismos
criterios que carrera, convertidos a ritmo.

| Criterio (carrera / ciclismo) | Base | Z7 / Z8 | Z9 / Z10 |
|---|---|---|---|
| % VAM / % PAM | Zona 6 | 107 % / 115.5 % | — |
| % de la reserva (RVA / RPA) | Zona 6 + % de (máxima − zona 6) | 30 % / 62 % | 79.5 % / 95 % |
| % marca / % potencia de 1 min | Marca o potencia | 82.5 % / 93 % | — |
| % velocidad / potencia máxima | Máxima | — | 96 % / 99 % |
| % marca / % potencia de 5 s | Marca o potencia | — | 96 % / 99 % |

**Implementado (decisión 60, 2026-12-07):** el generador `aiymZones` (`packages/endurance/src/zones-aiym.ts`) aplica estos criterios como método de zonas por equipo (`team.zone_method = aiym`), tomando cada porcentaje como límite superior de la zona **[inferencia]**; ver [decisiones.md](decisiones.md) D60. El ECS (0–5) se calcula como RPE ÷ 2 (`ecsFromRpe`).

Errores observados en AIYM (no copiarlos):

- Ciclismo, % RPA en Z7 y Z8: devuelve solo el 30 % y 62 % de la zona 6 (ignora la potencia máxima).
- Natación, % marca en Z7: con algunas marcas da unos 30 s de más.

#### Tabla de zonas que ve el coach

Por deporte muestra rangos de FC, ritmo o velocidad (natación y carrera) o potencia (ciclismo) y RPE:

- Las zonas 2, 4 y 6 son el valor capturado ±3 % aproximadamente. Las zonas 3 y 5 son el hueco entre ellas.
- En carrera y ciclismo, la zona 1 empieza cerca del 80 % del valor de la zona 2.
- RPE por zona: Z1 1–2, Z2 3–4, Z3 5–6, Z4 7, Z5 8–9, Z6 9–10; Z7 y Z8 sin dato.
- En el ciclismo de un atleta, las zonas 9 y 10 sin capturar muestran rangos invertidos ("60 a 35 W").

#### Zonas dinámicas estimadas

El tablero del atleta tiene un módulo que estima zonas a partir de mejores marcas (de 2 a 6 distancias y
tiempos), con velocidad crítica (VC), D' y R2'. El coach puede elegir criterios:

- **Umbral 1:** 84.2 % VC, 85 % Z4, 83.2 % VC o 71 % VAM.
- **Umbral 2:** 104 % VC, 107 % VC, Z4 u 81 % VAM.
- **VAM/PAM:** 116 % Z4, 117 % Z4, VAM o 120 % VC.

Junto a este módulo hay una consulta de "sostenibilidad" por deporte (4 semanas a 1 año).

### 3.3 Periodización

- **Macrociclo → Mesociclo → Microciclo (semana) → Sesión**, con competiciones y tests en la misma línea de tiempo.
- Los mesociclos son **plantillas por nivel y distancia** que se colocan en la línea de tiempo del atleta y se
  pueden combinar. También hay librerías personales de micro y mesociclos.
- La fuerza se trabaja como otra disciplina, con su propio "% carga".

---

## 4. Modelo de datos observado

```
Organización AIYM
 └─ Filial (una por estado; acceso compartido)
     ├─ Entrenador(es)  (en la práctica, un solo login por filial)
     ├─ Atleta
     │   ├─ Ficha: datos, contrato, entrevista, electrocardiograma, contacto de emergencia, informes
     │   ├─ Niveles por disciplina: N (natación), B (bici), C (carrera)  [inferencia por las etiquetas]
     │   ├─ Zonas por deporte (FC, ritmo, velocidad, RPE, kcal/min)
     │   ├─ Configuración semanal (horario por día)
     │   ├─ Línea de tiempo: macrociclo, programa (mesociclos), competiciones, tests
     │   ├─ Seguimiento (notas), objetivos con el coach (400 caracteres), mensajes
     │   └─ Actividades reales (importadas de Garmin o Strava): laps, series de tiempo
     ├─ Librería personal (micro y mesociclos)
     └─ (global) Eventos / competencias: cualquier filial los crea, todos los ven
Biblioteca global: microciclos, mesociclos, macrociclos codificados
```

### 4.1 Los códigos de plantilla [inferencia]

Ejemplos vistos: `MI1ME2C10KA1COM`, `ME1C10KB2COM`, `MA1C42KB2COM`, `ME1TSPRNB2C…`, `NA1COMBA2COMC…`.

| Fragmento | Significado probable |
|---|---|
| `MI` / `ME` / `MA` | Micro-, meso- o macrociclo |
| número | Número de ciclo (el filtro pide "Num Mesociclo") |
| `C` / `T` / (duatlón, acuatlón) | Modalidad: carrera, triatlón… |
| `10K`, `42K`, `SPR` | Distancia objetivo (10 km, maratón, sprint) |
| `A1`, `B2`, `N1` | Nivel (el filtro pide nivel por disciplina) |
| `COM` | Contenido (el filtro pide "Contenido" por disciplina) |
| `NA…`, `BA…`, `C…` | Bloques por disciplina dentro de un código multideporte |

Es decir, **el código es una clave compuesta legible solo para expertos**. En Atleta serían atributos con filtros. Implementado como atributos de plantilla (deporte, distancia, nivel por disciplina, contenido): ver decisión D59.

### 4.2 Biblioteca y editor de sesiones (7-dic-2026)

- **Volumen visible para la cuenta revisada:** 1074 sesiones, 138 mesociclos, 7 macrociclos, 597 ejercicios
  (27 carpetas) y 25 carpetas de circuitos. Sin microciclos, progresiones, drills ni librería personal.
- **Vista previa de mesociclo:** semana × día con ECOs semanales; cada sesión muestra ECOs, ECSs, km y minutos.
- **Atributos de una sesión:** número, ECSs, perfil de referencia (p. ej. "Triatleta hombre A2"), deporte,
  distancia, disciplina, nivel y contenido.
- **Deportes:** ciclismo, natación, carrera, triatlón, duatlón, acuatlón, Hyrox y otro.
- **Distancias de triatlón:** SSP, SPR, OLI, MIM, IMN, MPT, BSSP, BSPR, BOLI, BMIM, BIMN.
- **Niveles:** EI, EN, N2, N1, A2, A1, B2, B1, IN, SE.
- **Contenido:** Z1–Z10, T1, T2, CA, DT.
- **Bloques:** calentamiento, drills de técnica, continuo, pausa entre fases, circuito, progresivo, intervalos,
  intermitente, repeticiones, secuencias, fartlek, sprints repetidos, vuelta a la calma, comentario y transición.

---

## 5. Inventario de pantallas y funciones

Vistas en el panel el 7-dic-2026, además de las de la tabla:

- **Forma / Fatiga / Recuperación:** gráfica de programado, realizado y proyectado, con proyección a una fecha, y
  otra de ECOs contra ECSs semanales por fase.
- **Informes:** de lactato y ergoespirométrico por atleta, y carga de datos `.csv` (reposo, constante y
  progresivo).
- **Totales semanales:** además de ECOs, calorías por disciplina.
- **Ficha del atleta:** datos de contacto, empresa, deporte, tipo de contrato, valores iniciales de forma, fatiga
  y recuperación, control de zonas por deporte, datos de emergencia y médicos, y afiliación a la federación.
- **Otros en el tablero:** logros, mensaje de inicio para la app (felicitación, aviso de cuenta o patrocinador),
  actividades de Strava y patrocinadores. Hay indicios de un filtro de Garmin que no se vio en pantalla.

| Pantalla | Qué muestra / permite | Notas |
|---|---|---|
| Lista de atletas | Foto, nombre, nacimiento, correo, teléfono, disciplina, activo; acciones editar, borrar, plan, revisar plan, Strava | Filtros por columna |
| Dashboard del atleta | Niveles N/B/C, configuración semanal, accesos (contrato, entrevista, electro, emergencia, informes, zonas, forma de recuperación) | Mucha información en una sola pantalla |
| Línea de tiempo | Semanas (fechas y número de semana), filas Macrociclo, Programa, Competiciones y Tests; eventos con cuántos atletas van (10k, 21k, HYX, MIM…) | Barras de mesociclos con editar, mover y duplicar |
| Buscar o asignar plantillas | Buscar micro, meso o macrociclos por código, librería personal y "Combinar mesociclo" | Modal largo |
| Filtrar mesociclo | Modalidad (triatlón, duatlón, acuatlón), número, distancia, nivel y contenido por disciplina | Campos obligatorios |
| Vista de mesociclo | Semana × día; tarjetas por sesión con hora, disciplina, prescripción en texto e indicadores (ECOs, zona, km, min) | Colores por disciplina |
| Esquema semanal | Horarios por día con barras de estado (hecho o pendiente) | — |
| Programado vs. realizado | Barras por disciplina (incluida fuerza) más "comentario atleta" | — |
| Distribución de intensidad | Tiempo (min) y distancia (km) por zona 1–10 × disciplina, programado y real, y % de cumplimiento | Navegación por semana |
| Totales semanales | Sesiones, horas, ECOs y calorías por disciplina, con % de cumplimiento | — |
| Fases | % tiempo y % carga en Fase 1/2/3 (resistencia y fuerza aparte) | Modelo trifásico |
| Zonas (vista) | Tabla por deporte: zona, FC, ritmo, velocidad, RPE | — |
| Zonas (edición) | Por deporte: zona, velocidad, FC, kcal/min y ritmo calculado | Interfaz poco clara |
| Detalle de actividad | Laps (tiempo, distancia, ritmo, FC, % pendiente, ritmo equivalente, cadencia, amplitud de paso) | Viene de Garmin o Strava |
| Gráfica de actividad | Dos variables a elegir en el eje vertical (ritmo, FC…) contra el tiempo; exportar a Excel | — |
| Seguimiento | Notas, objetivos con el coach y mensajes por temas | — |
| App del atleta | Ver entrenamiento, zonas y métricas | No la vimos en la demo |

---

## 6. Limitaciones observadas

1. **Seguridad e identidad:** un acceso compartido por filial. No hay auditoría, no se sabe quién cambió qué ni se
   puede revocar a una persona.
2. **Multi-tenencia improvisada:** "una filial por estado" es una regla de negocio metida en el modelo. Entre
   filiales se comparten datos sin permisos finos.
3. **Prescripción estructurada, pero poco legible:** el editor arma la sesión por bloques (sección 4.2) y calcula
   los ECOs; la vista semanal la muestra como texto abreviado ("4 x 25 Mts Zona 4 r'=20 Seg"). No se vio que se
   pueda mandar al reloj.
4. **Interfaz:** códigos crípticos, pantallas muy densas, solo escritorio, mezcla de idiomas y textos con
   mayúsculas rotas (p. ej. "JOSé … LEóN").
5. **Experiencia del atleta:** casi no la conocemos. La app existe, pero el cliente no la mostró.
6. **Dependencia de integraciones:** "lo real" depende de Strava y Garmin, ambas hoy con riesgos (sección 7).
7. **Tecnología antigua:** PHP con el framework Yii, sin API pública visible ni MCP/IA.
8. **Errores y seguridad:** fallos en el cálculo de zonas (sección 3.2) y mensajes de error del servidor que
   exponen detalles internos. Conviene avisar al cliente.

---

## 7. Contexto de mercado e integraciones

| Tema | Situación (dic-2026) | Impacto |
|---|---|---|
| **Strava API** | Desde nov-2024, una app solo puede mostrar los datos de un usuario a ese mismo usuario, y está prohibido usarlos en modelos de IA. Strava dice que las plataformas de coaching siguen permitidas, pero varios análisis (DC Rainmaker; Intervals.icu dejó de mostrar a coaches los datos de Strava) concluyen que **el coach humano no debería ver datos que vengan de Strava** | No construir "lo real" sobre Strava. Si se usa, que sea solo para el atleta |
| **Garmin Connect Developer Program** | Gratis para empresas aprobadas (Activity, Training, Health…). Según the5krunner (sep-2026), **Garmin pausó la aprobación de nuevas solicitudes** desde la primavera de 2026 por un rediseño; la página oficial aún muestra "Request now". Sin confirmación oficial de la pausa | Riesgo de no conseguir acceso a tiempo. Hace falta un plan B |
| **Garmin compró TrainingPeaks y TrainHeroic** | Anunciado el 22-jul-2026. TrainingPeaks es el referente de coaching de resistencia (planes, TSS, PMC) y TrainHeroic el de fuerza | Garmin integra competidores directos; puede cerrar más su ecosistema |
| **Archivos `.FIT` / `.GPX` / `.TCX`** | Formatos abiertos que exportan todos los relojes | Plan B sin depender de nadie: el atleta sube o reenvía el archivo |

Otros competidores para comparar después: TrainingPeaks, Intervals.icu, Final Surge, Nolio, TriDot.

---

## 8. Áreas de oportunidad para Atleta

| # | Oportunidad | Por qué gana frente a AIYM |
|---|---|---|
| 1 | **Cuentas y roles por persona** dentro de una organización (federación, red o club) con equipos (sedes) | Seguridad, auditoría y escalar a más entrenadores |
| 2 | **Sesiones de resistencia estructuradas** (calentamiento, repeticiones × distancia o tiempo @ zona, descanso) | Calcula sola volumen, zonas y carga; se puede exportar al reloj; la IA la puede generar |
| 3 | **Carga configurable**: ECOs como método por defecto (con su tabla), y TSS/TRIMP opcionales | El cliente conserva su método; otros entrenadores usan el suyo |
| 4 | **Zonas por atleta con historial**, recalculadas desde tests (umbral, lactato, campo) | Las zonas cambian con el tiempo y hoy se editan a mano |
| 5 | **Temporada visual**: línea de tiempo con macro, meso, competencias A/B/C y tests, arrastrando plantillas | Lo mismo que AIYM, sin códigos |
| 6 | **Plantillas con atributos** (modalidad, distancia, nivel por disciplina, contenido) y filtros | Reemplaza los códigos crípticos |
| 7 | **Programado vs. real** por zona y por fase (trifásico, índice de polarización) más ECS del atleta | Es lo que el coach más usa; hacerlo claro y en el celular |
| 8 | **Fuerza integrada** con el builder que ya existe (Atleta ya es fuerte aquí) | AIYM trata la fuerza como algo secundario |
| 9 | **App del atleta** que ya tenemos: ver la sesión de resistencia, registrar sensaciones (ECS) y subir `.FIT` | Experiencia móvil real |
| 10 | **IA y MCP**: generar mesociclos, ajustar la carga y explicar la semana | AIYM no tiene nada de esto |
| 11 | **Ficha clínica opcional** (contrato, entrevista, electro, emergencia) | AIYM ya la pide; es útil para clubes |

---

## 9. Preguntas abiertas (para el cliente)

1. ¿Tienen la tabla de puntajes ECOs por zona (de la 4 en adelante)? ¿Qué factor ajustan en las series?
2. ¿Qué significan exactamente los códigos y los niveles (A1, B2, N1…)? ¿Cuántas plantillas existen?
3. ¿Cómo llegan hoy los datos reales (Strava, Garmin, carga manual)? ¿Qué porcentaje de atletas usa Garmin?
4. ¿Qué hace la app del atleta y qué tanto se usa?
5. ¿Las filiales son negocios independientes (franquicias)? ¿Quién paga el software?
6. ¿Qué datos habría que migrar (atletas, plantillas, historial)?
7. ¿La metodología (ECOs, plantillas) es propiedad intelectual que no quieren compartir con otros usuarios de Atleta?

---

## 10. Fuentes

- Notion: página "App de entrenamiento" (notas y capturas de la demo, 24-nov-2026).
- Panel web de AIYM, recorrido de solo lectura (7-dic-2026).
- Cejuela R., Sellés-Pérez S. (2022). *Road to Tokyo 2020 Olympic Games: Training Characteristics of a World Class
  Male Triathlete.* Frontiers in Physiology. doi:10.3389/fphys.2022.835705 — fórmula de ECOs, factores por deporte,
  8 zonas, modelo trifásico, ECS 0–5, y el software "All in your mind Training system®, Mexico".
- Cejuela R., Esteve-Lanao J. (2011). *Training load quantification in triathlon.* Journal of Human Sport and
  Exercise (fuente original de ECOs; sin leer).
- Mompó Beneyto O. (2018-19). TFM, Universidad de León: validación de ECOs (sin acceso).
- Programa del 9º Simposio Nacional sobre Entrenamiento para Deportes de Resistencia (Sport Training, 2017) —
  co-fundador de AIYM.
- [sportraining.es — Campus AIYM 2012](https://www.sportraining.es/2012/08/28/campus-de-entrenamiento-en-triatlon-all-in-your-mind/)
- [allinyourmind.run](https://www.allinyourmind.run/) — filiales, app, más de 500 atletas.
- [Tri Tour — All In Your Mind en Mérida](https://www.tritour.org/equipos/all-in-your-mind-mexico)
- [Strava Community Hub — API agreement update](https://communityhub.strava.com/developers-api-7/api-agreement-update-how-data-appears-on-3rd-party-apps-7636)
- [DC Rainmaker — Strava's changes to kill off apps](https://dcrainmaker.com/2024/11/stravas-changes-to-kill-off-apps.html)
- [Garmin Connect Developer Program — overview](https://developer.garmin.com/gc-developer-program/overview)
- [the5krunner — Garmin developer API access paused](https://the5krunner.com/2026/09/14/garmin-developer-api-access-paused/)
- [Bicycle Retailer — Garmin acquires TrainingPeaks and TrainHeroic](https://bicycleretailer.com/industry-news/2026/07/22/garmin-acquires-trainingpeaks-trainheroic-platforms)
