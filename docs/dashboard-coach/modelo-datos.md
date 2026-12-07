# Modelo de datos — macrociclo, competencias, tests, carga y plantillas

> **Estado:** diseño cerrado (V42–V55 en [vision.md](vision.md) §11–§13), sin implementar. **Fecha:** 2026-12-03.
> Parte de lo que ya existe (`training_plan*`, `athlete_zone_set`, `routine`, `training_session`) y **solo agrega**:
> ninguna tabla existente cambia de significado y todas las columnas nuevas tienen valor por defecto.

## 1. Mapa de la jerarquía (V7) sobre lo que hay

| Nivel | Hoy | Con este diseño |
|---|---|---|
| Temporada (macro) | no existe | **`season`** (por atleta) con fases y eventos |
| Mesociclo | `training_plan` (1–16 sem.) aplicado = `training_plan_assignment` | igual; la asignación gana `season_id` y `phase` |
| Semana | `training_plan_week` | igual; una plantilla de semana es un plan con `kind = 'week'` |
| Día / hueco | `training_plan_workout` | igual |
| Sesión | `routine` → `training_session` (copia) | igual; la rutina gana `visibility` |

No hay tabla de "mesociclo": **un mesociclo de un atleta es su `training_plan_assignment`** (ya es una copia con
fecha de inicio, V22). La temporada solo lo etiqueta.

## 2. Tablas nuevas

### 2.1 `team_load_model` — carga del equipo (V45–V47)

Una fila por versión (solo agregar, igual que las zonas, D25). La vigente en una fecha es la de `effective_from`
más reciente que no la supera. Sin filas, el equipo ve **sRPE** (V12).

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `team_id` | FK team, cascade | |
| `method` | enum `eco` \| `srpe` | `srpe` = explícitamente sin tabla |
| `zone_count` | smallint, 5 \| 7 \| 8 \| 10 | Nº de zonas del equipo (V40). Coincide con `ZONE_COUNTS` de `packages/endurance` (la plantilla de zonas genera 5, 7, 8 o 10); el modelo de zonas por atleta sigue admitiendo 1–10 a mano |
| `zone_scores` | jsonb `number[]` | Puntaje por zona, longitud = `zone_count`, 0 < p ≤ 50, no decreciente |
| `discipline_factors` | jsonb `{swim,bike,run: number}` | 0 < f ≤ 2. Fuerza no lleva factor (D40: no hay minutos estimados) |
| `effective_from` | date | |
| `created_by`, `created_at` | | Auditoría |

Unique `(team_id, effective_from)`; guardar el mismo día reemplaza esa versión (misma regla que zonas).
**Por qué versionada:** cambiar un puntaje no debe reescribir el Historial ni la temporada ya vistos.

**Cálculo (función pura nueva en `packages/endurance`):** `eco(estimate, model)` =
`Σ minutos_en_zona × zone_scores[zona-1] × discipline_factors[disciplina]`. Si la zona de un paso supera
`zone_count` se usa el último puntaje y el resultado se marca `estimated`. La zona de un atleta con otro nº de
zonas que el equipo **no se borra**: queda "por actualizar" (se deriva comparando `zones.length` con `zone_count`,
no se guarda).

**Cambio de `zone_count` (V46):** la API calcula primero el impacto (`loadModel.previewZoneChange` → atletas con
zonas distintas, versiones afectadas); al confirmar crea una versión nueva con los puntajes **reinterpolados** sobre
la misma curva (posición relativa), y no toca `athlete_zone_set`.

### 2.2 `season` — temporada del atleta (V48)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `team_id`, `athlete_id` | FK | Una temporada es de **un** atleta: se periodiza por atleta (V25) |
| `name` | text | "Temporada 2027" |
| `start_date`, `end_date` | date | CHECK `end ≥ start` y ≤ 380 días |
| `status` | enum `draft` \| `active` \| `archived` | |
| `template_id` | FK `season_template`, set null | De dónde nació (informativo; es copia, V22) |
| `created_by`, `created_at`, `updated_at` | | |

La **vista de equipo** (un carril por atleta) es la unión de las temporadas activas del equipo: no hay "temporada
de equipo".

### 2.3 `season_phase` — fases (V29)

`season_id` FK cascade, `kind` enum `transition | base | build | specific | competition` (rampa de grises
de claro a oscuro), `start_date`, `end_date`. Sin traslapes dentro de la temporada (validado en el servicio). Se
guardan como rangos de fechas, no por semana, porque el coach las arrastra en la línea de tiempo.

### 2.4 `team_event` y `season_event` — competencias (V48)

El evento es **del equipo** (varios atletas van a la misma carrera); la **prioridad es del atleta** (la A de uno
puede ser C de otro).

`team_event`: `id`, `team_id`, `name`, `event_date`, `modality` enum
`triathlon | duathlon | aquathlon | swim | bike | run | other`, `distance_label` text ("Sprint", "70.3"),
`location` text null, `notes` text null, `created_by`.

`season_event`: `season_id` FK cascade, `event_id` FK cascade, `priority` enum `A | B | C`; PK `(season_id, event_id)`.
Regla: a lo más **una A por temporada** que ancla la periodización hacia atrás (V26); se valida en el servicio.
Evento sin atletas asignados se permite (borrador del coach).

### 2.5 `athlete_test` — tests (V27, V51)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `team_id`, `athlete_id` | FK | |
| `season_id` | FK null, set null | Opcional: aparece en la línea de tiempo |
| `discipline` | enum swim/bike/run | CHECK `<> 'strength'` (como `athlete_zone_set`) |
| `kind` | enum `ftp \| threshold_pace \| css \| hr_max \| other` | |
| `test_date` | date | |
| `status` | enum `planned \| done \| cancelled` | |
| `result` | jsonb null | Mismo molde que `AthleteZoneReference` (FTP, ritmo de umbral, CSS, FC) |
| `zone_set_id` | FK `athlete_zone_set` null, set null | Versión de zonas que se confirmó a partir del test |
| `notes`, `created_by`, `created_at` | | |

**Flujo (V27):** test `planned` → se registra `done` con `result` → la API **propone** zonas (función pura
`defaultZoneTemplate(discipline, reference, zoneCount)` que ya existe en `packages/endurance`) → el coach confirma → `athlete_zone_set` nuevo con
`effective_from = test_date` y se enlaza en `zone_set_id`. Rechazar la propuesta deja el test hecho sin zonas.

### 2.6 `season_template` — plantilla de temporada (V50)

`id`, `team_id`, `created_by`, `name`, `description`, `weeks_count` (1–54), `visibility`
(`personal | team`, V32), `level` text null, `published_at` null y
`structure` jsonb: `{ phases: [{kind, startWeek, weeks}], blocks: [{planId, startWeek, phase}], events: [{label, weekOffset, priority}] }`.
jsonb porque **nunca se consulta por dentro**: solo se lee completa al aplicarla. Aplicarla (a uno o varios
atletas, con una fecha de inicio o la fecha de la competencia A) crea un `season` por atleta, sus fases y, para cada
bloque, un `training_plan_assignment` normal (misma ruta que `plans.schedule`); el atleta recibe copia (V22, V33).

## 3. Columnas nuevas en tablas existentes

| Tabla | Columna | Detalle |
|---|---|---|
| `training_plan` | `kind` enum `meso \| week` (default `meso`) | Plantilla de semana = plan de 1 semana con `kind = week` |
| `training_plan` | `visibility` enum `personal \| team` (default `personal`), `published_at`, `published_by` | V32 |
| `training_plan` | `level` text null, `phase` enum de fase null | Filtros V8/V34 ("sprint, nivel B", fase) |
| `routine` | `visibility`, `published_at`, `published_by` | Plantilla de sesión (V31); las rutinas existentes quedan `personal` |
| `training_plan_assignment` | `season_id` FK null (set null), `phase` enum null | Etiqueta del mesociclo en la temporada |

Los filtros de **disciplina y duración** (V34) se derivan: disciplinas = `discipline` de las rutinas del plan,
duración = `weeks_count`. La curva de carga de la vista previa se calcula con `plans.estimate` (ya existe). Editar
una plantilla **no toca lo asignado** (V33): ya es así, porque asignar copia.

## 4. Lo que no necesita tablas

- **Historial del expediente (V52):** se deriva de las sesiones. Endpoint nuevo `insights.athleteHistory`
  (`athleteId`, hasta 26 semanas) que reutiliza el núcleo de `insights.athleteWeek` y devuelve por semana:
  cumplimiento, carga (ECOs con la versión de `team_load_model` de esa fecha, o sRPE), RPE medio, volumen por
  disciplina, comentarios y el mesociclo/fase de la semana.
- **Carga programada de la temporada:** suma semanal de `plans.estimate`/sesiones, no se guarda.
- **"Zonas viejas" (V39):** `max(effective_from)` por atleta y disciplina contra hoy (> 8 semanas).
- **Plantillas publicadas (Ajustes):** `visibility = 'team'` sobre `routine`, `training_plan` y `season_template`.

## 5. Permisos y flags (V53)

- Coach del equipo: lectura y escritura. Atleta: lectura de **su** temporada, eventos y tests (la app los usará
  después; no hay pantalla de atleta en este plan, V5).
- Flag **`coach_dashboard`** (UI nueva, por usuario) y **`seasons`** (API de temporada, eventos, tests y plantillas de
  temporada). `seasons` exige `endurance` + `training_plans`. `team_load_model` y `athleteHistory` van con
  `endurance`. Mismo patrón que los flags actuales: la API rechaza con `FORBIDDEN` aunque la UI esté oculta.

## 6. Integridad y migraciones

- Todas las FK a `team` con `ON DELETE CASCADE`; `athlete_id` con cascade; enlaces entre tablas con `SET NULL`
  (borrar una plantilla o un test no borra lo asignado).
- Una migración por fase (ver [plan-implementacion.md](plan-implementacion.md)), **numerada en orden de merge**: la
  última es `0010`; quien mergee segundo regenera la suya.
- Pruebas obligatorias por tabla: CHECKs (rangos, prioridad A/B/C, una sola A), traslape de fases, versión vigente
  por fecha, y que sin flag no se vea ni se escriba nada.
