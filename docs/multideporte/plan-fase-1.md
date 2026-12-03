# Plan — Fase 1: sesiones de resistencia + zonas + planificación con IA

> **Estado:** Plan aprobado para diseño detallado. Nada implementado. **Última revisión:** 2026-12-02.
> Decisiones en las que se apoya: [decisiones.md](decisiones.md) (D3–D16). Notación: [notacion.md](notacion.md).
> Contexto del sistema de referencia: [aiym.md](aiym.md).

---

## 1. Objetivo

Que un coach de triatlón, duatlón, acuatlón, natación, ciclismo o carrera **planifique un mesociclo completo
conversando con su IA** (Claude, ChatGPT u otro cliente MCP) y que el atleta **vea cada sesión en la app de forma
limpia y la marque como terminada** con su sensación. El coach y la IA ven después qué se hizo y cómo se sintió,
para ajustar el siguiente bloque.

**Qué no cambia:** los entrenamientos de fuerza, resistencia muscular y circuitos se crean, se ven y se ejecutan
igual que hoy.

### Lo que existe hoy y aprovechamos

| Pieza | Estado | Se reusa para |
|---|---|---|
| Conector MCP con OAuth, tokens, rutinas, asignados y planes (`create_plan`, `schedule_plan` con `dryRun`) | Disponible; planes con flag `training_plans` | La IA ya puede crear planes de varias semanas. Solo falta que entienda las sesiones de resistencia |
| Plan → semanas → huecos → rutina; programar crea asignados con fecha | API y MCP | Mesociclo de resistencia sin modelo nuevo |
| Asignados con fecha, orden del día, reglas de inicio y calendario del atleta | Disponible | Sesiones de natación, bici y carrera en el día, junto a las de fuerza |
| `athlete_session.rpe` y `sessions.completeMySession` | Existen | "Marcar como terminado" con su RPE |
| App móvil del atleta (calendario semanal, detalle del día) | Disponible | Nueva vista de solo lectura para resistencia |

**Hoy no es todo "plantillas a mano":** el conector MCP ya permite que una IA cree rutinas y planes de varias
semanas de fuerza. Lo que falta es que entienda **natación, ciclismo y carrera**, las **zonas del atleta** y
**qué pasó en las semanas anteriores** para ajustar la carga.

---

## 2. Experiencia objetivo

### Coach (con su IA)
1. "Arma un mesociclo de 4 semanas para Ana, triatlón sprint en marzo, 6 días por semana, nivel intermedio,
   nada los lunes y miércoles a las 6:00."
2. La IA consulta a Ana (zonas, últimas semanas, RPE, comentarios), propone el plan en texto **con el volumen
   por semana y por zona** y pide confirmación.
3. Se crea el plan (rutinas de resistencia y de fuerza) y se revisa el calendario con `dryRun`.
4. El coach confirma y se programa.
5. Una semana después: "¿Cómo le fue a Ana esta semana?" La IA resume cumplimiento, volumen hecho contra
   programado, RPE y comentarios, y propone ajustes que el coach confirma.

### Atleta (app)
- En el día ve sus sesiones mezcladas (bici, fuerza) con un icono por disciplina.
- Al abrir una sesión de resistencia ve una **ficha limpia**: disciplina, duración y distancia estimadas, zonas
  objetivo y los pasos en notación clara (calentamiento, parte principal, vuelta a la calma), con su rango
  personal (lpm, min/km, % FTP).
- Botón **"Marcar como terminado"** → hoja con **RPE 1–10** (opcional, con descripciones cortas) y
  **comentario** (opcional) → listo.

### Coach (web)
- Ve las mismas fichas (solo lectura) en Asignados y en el detalle del plan.
- Edita las zonas de cada atleta por disciplina.
- Ve, por atleta y semana, el **volumen programado por zona y disciplina**, lo terminado y el RPE.

---

## 3. Modelo de datos

### 3.1 Disciplina de la rutina

Columna nueva `routine.discipline` (enum) con valores `strength` (default, todo lo existente), `swim`, `bike` y
`run`. Se copia a `training_session.discipline` al asignar, igual que `kind`.

- **Brick (bici → carrera):** en la fase 1 son **dos sesiones seguidas el mismo día** (`position` consecutiva) y
  una nota. No hace falta un tipo nuevo (D13).
- `kind` (calentamiento, principal, recuperación) se mantiene igual.

### 3.2 Contenido de resistencia (`content.v = 2`)

`routine.content` es JSON; se agrega una variante, sin tabla nueva:

```ts
type EnduranceContent = {
  v: 2
  format: "endurance"
  discipline: "swim" | "bike" | "run"
  environment?: "pool_25" | "pool_50" | "open_water" | "indoor" | "outdoor" | "track" | "trail"
  notes?: string                    // indicaciones generales del coach
  steps: EnduranceNode[]            // en orden
}

type EnduranceNode = EnduranceStep | EnduranceRepeat

type EnduranceStep = {
  type: "step"
  id: string                        // uuid estable
  phase: "warmup" | "main" | "cooldown" | "drills" | "recovery"
  measure:                          // cómo se mide el paso
    | { kind: "distance"; meters: number }
    | { kind: "time"; seconds: number }
    | { kind: "open" }              // "técnica libre", "estiramientos"
  target?: {
    zone?: number                   // 1..10, según las zonas del atleta
    zoneTo?: number                 // rango o progresivo Z3–Z4
    progressive?: boolean
    rpe?: number                    // 1..10, si no se usan zonas
    paceSecondsPerKm?: number       // carrera (opcional, alternativa a zona)
    paceSecondsPer100m?: number     // natación
    powerPctFtp?: number            // ciclismo
    cadenceRpm?: [number, number]
  }
  swim?: { stroke?: "free" | "back" | "breast" | "fly" | "im" | "choice"; variant?: "full" | "kick" | "pull" | "drill"; equipment?: Array<"pull_buoy" | "paddles" | "fins" | "kickboard" | "snorkel"> }
  rest?: { kind: "rest"; seconds: number } | { kind: "sendoff"; seconds: number }   // desc. fijo o salida c/
  label?: string                    // "Pre-nado", "Drills técnica"
  notes?: string
}

type EnduranceRepeat = {
  type: "repeat"
  id: string
  times: number                     // 2..50
  steps: EnduranceNode[]            // a lo más 2 niveles de anidación: 2 × (5 × 300 m)
  restAfterSeconds?: number         // descanso entre bloques
  label?: string
}
```

- Lo valida un schema zod aparte (`endurance-content-schema.ts`). `routineContentSchema` pasa a ser la unión
  `v1 | v2`. Una rutina `strength` solo acepta v1 y una de resistencia solo v2.
- **Snapshot:** al asignar se copia el contenido igual que hoy. Editar la plantilla no cambia lo asignado.

### 3.3 Métricas derivadas (puras, sin base de datos)

`services/endurance-metrics.ts`:
- `estimate(content, zones?)` → duración total, distancia total y **minutos y metros por zona**.
- Los pasos por distancia sin ritmo se convierten a tiempo con el ritmo de la zona del atleta. Si no hay
  zonas, con un ritmo por defecto marcado como **estimado**.
- `render(content, zones?)` → líneas de texto en la notación de [notacion.md](notacion.md). La usan la web, la
  app y el MCP (una sola implementación, compartida en `packages/`).
- Es el punto donde después entran los **ECOs** (D8): `load = Σ min_zona × puntaje_zona × factor_disciplina`.

### 3.4 Zonas por atleta

Tabla nueva `athlete_zone_set`: una fila por atleta, equipo y disciplina, con historial.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid | |
| `team_id` | FK team | Las zonas son del equipo que entrena al atleta |
| `athlete_id` | FK user | |
| `discipline` | enum `swim`/`bike`/`run` | |
| `zones` | jsonb | `[{ zone, hrMin?, hrMax?, paceMin?, paceMax?, powerMin?, powerMax?, rpeMin?, rpeMax?, label? }]`, de 1 a 10 zonas |
| `reference` | jsonb | Datos de origen opcionales: FC máx, FC de umbral, FTP, ritmo de umbral, CSS |
| `effective_from` | date | La vigente es la más reciente con `effective_from ≤ fecha` |
| `created_by`, `created_at` | | Auditoría |

El número de zonas lo define el coach (1–10). La plantilla por defecto del equipo es de 8 zonas, compatible con
el método del cliente, y se puede cambiar a 5 o 7 (D12).

### 3.5 Cierre de la sesión

- `athlete_session.rpe` (ya existe) toma valores 1–10.
- Columna nueva `athlete_session.comment` (texto ≤ 500).
- `completeMySession` acepta `{ rpe?, comment? }`. Para resistencia es el único cierre; para fuerza se puede
  usar igual (opcional).
- **Carga real sin dispositivos:** `sRPE = RPE × duración programada` (método de Foster) da una carga
  comparable entre sesiones sin Garmin. Se muestra como "carga percibida".

---

## 4. API (tRPC)

| Cambio | Detalle |
|---|---|
| `routines.create/update/get/list` | Aceptan `discipline` y contenido v2; filtro por disciplina |
| `sessions.*` (asignar, calendario, `myPending`, `get`) | Devuelven `discipline` y, en resistencia, `estimate` |
| `sessions.completeMySession` | `{ rpe?, comment? }` |
| `zones.get/list/set` | Coach: leer y escribir zonas de sus atletas. Atleta: leer las suyas |
| `insights.athleteWeek` | Por atleta y rango: programado contra terminado, volumen por zona y disciplina, RPE, sRPE y comentarios |
| Planes | Sin cambios de forma; aceptan rutinas de resistencia |

Todo detrás del flag nuevo **`endurance`** (limitado por usuario, como las demás funciones nuevas). Requiere
`scheduled_sessions` y `training_plans` para el flujo de planes (D16).

---

## 5. MCP — planificación con IA (el corazón de la fase)

### 5.1 Herramientas nuevas o ampliadas

| Herramienta | R/W | Qué hace |
|---|---|---|
| `create_routine` / `update_routine` / `get_routine` | W/R | Aceptan `discipline` y contenido v2. `get_routine` devuelve las líneas en notación y `estimate` |
| `create_plan` / `update_plan` | W | Aceptan rutinas de resistencia en `routines[]`. Sin cambios de forma |
| `estimate_plan` | R | Por semana y disciplina: sesiones, minutos, km y **minutos por zona** del plan, con las zonas de un atleta si se da `athleteId`. La IA lo usa para mostrar y equilibrar la carga antes de guardar |
| `get_athlete_zones` | R | Zonas vigentes por disciplina, con su historial resumido |
| `set_athlete_zones` | W | Guarda una nueva versión de zonas (desde test o a mano), con confirmación |
| `get_athlete_history` | R | Últimas N semanas: programado contra hecho por disciplina y zona, cumplimiento, RPE, sRPE, comentarios y sesiones saltadas. Es la base para ajustar |
| `list_assignments` | R | Añade `discipline` y RPE o comentario del atleta en las terminadas |

### 5.2 Guías (resources)

- `atleta://guia/resistencia`: formato v2 con ejemplo por disciplina, notación, uso de zonas, ambientes y
  material de natación.
- `atleta://guia/periodizacion-resistencia`: reglas que la IA debe respetar por defecto, salvo indicación del
  coach. Distribución de intensidad (polarizada o piramidal; ~80 % en Z1–Z2), progresión de volumen semanal
  moderada (≈ 5–10 %), semana de descarga cada 3–4 semanas, no juntar sesiones duras en días seguidos de la
  misma disciplina, taper antes de la competencia, y sesiones de fuerza complementarias del catálogo.

### 5.3 Prompts

| Prompt | Argumentos | Flujo |
|---|---|---|
| `planificar_mesociclo_resistencia` | `objetivo`, `modalidad`, `distancia`, `semanas`, `dias_por_semana`, `nivel?`, `fecha_inicio?`, `competencia?`, `atletas?` | whoami → atletas → zonas e historial → borrador → `estimate_plan` → propuesta en texto con tabla de volumen por zona → confirmación → `create_plan` → `schedule_plan` con `dryRun` → confirmación → programar |
| `revisar_semana` | `athlete_id`, `semana?` | `get_athlete_history` → resumen (cumplimiento, volumen, RPE, comentarios, alertas) → ajustes sugeridos sin escribir nada |
| `ajustar_siguiente_bloque` | `athlete_id`, `plan_id` | historial → propuesta de cambios en las semanas que faltan → confirmación → `update_plan` o reprogramar |

Las reglas actuales se mantienen: **confirmar antes de escribir**, no inventar ritmos ni potencias si el
atleta no tiene zonas (usar zona o RPE) y respetar los límites de tasa.

### 5.4 ¿IA dentro de Atleta?

En la fase 1, **no**: la IA es la del coach, vía MCP (D14). Así no pagamos tokens, aprovechamos el modelo más
capaz que el coach ya usa y todo pasa por las mismas reglas de la API. Un asistente dentro de la web puede venir
después, reusando las mismas herramientas.

---

## 6. Interfaz

### 6.1 App móvil (atleta)
- **Tarjeta en el día:** icono de disciplina, nombre, duración y distancia estimadas, y zona principal.
- **Vista de sesión de resistencia** (solo lectura, sin temporizadores ni series interactivas):
  - Encabezado: disciplina, ambiente (alberca de 25 m, rodillo…), duración y distancia estimadas.
  - Barra de intensidad por zona (proporción de minutos).
  - Secciones Calentamiento, Principal y Vuelta a la calma, con los pasos en la notación de
    [notacion.md](notacion.md) y el rango personal de la zona al lado.
  - Notas del coach.
  - Botón fijo **"Marcar como terminado"** → hoja con RPE 1–10 (escala con descripciones) y comentario, ambos
    opcionales.
  - Respeta las reglas del día (orden, no iniciar en el futuro): terminar en el futuro no se permite.
- Las sesiones de fuerza siguen con el ejecutor actual.
- Pantalla "Mis zonas" en el perfil (solo lectura).

### 6.2 Web (coach)
> D54 (2026-12-03): del rediseño del dashboard del coach, la fase 1 solo incluye el Expediente del atleta (Semana y Zonas). Constructor de mesociclos, temporada, biblioteca de plantillas, ECOs, macrociclo/competencias/tests, nº de zonas por equipo y edición manual de resistencia pasan a la fase 1b.

- La misma ficha de solo lectura en Asignados y en el detalle de plan o rutina.
- **Zonas del atleta:** tabla por disciplina, editable, con historial.
- **Semana del atleta:** sesiones por día y tabla de minutos y km por zona y disciplina (programado contra
  terminado), RPE y comentarios. Es la versión limpia de la vista de AIYM.
- **Edición manual de sesiones de resistencia:** queda para la fase 1b (D17). En la fase 1 se crean y editan
  con IA, y en la web se pueden duplicar, archivar y asignar.

Antes de implementar la app y la web se hace la vista previa de diseño con al menos tres opciones
(skill `design-preview`).

---

## 7. Paquetes de trabajo y orden

| # | Paquete | Depende de | Entregable |
|---|---|---|---|
| P1 | **Modelo**: `discipline`, schema v2, migración, `endurance-metrics` (estimar y renderizar) en `packages/`, con pruebas | — | Tipos, zod y funciones puras probadas |
| P2 | **Zonas**: tabla, `zones.*`, plantilla por defecto del equipo | P1 | API de zonas con pruebas |
| P3 | **API de sesiones**: rutinas v2, asignar o programar, `estimate` en lecturas, `completeMySession` con RPE y comentario, `insights.athleteWeek`, flag `endurance` | P1, P2 | Pruebas de integración |
| P4 | **MCP**: herramientas, guías y prompts de la §5 | P3 | Pruebas de integración y prueba real con Claude |
| P5 | **App**: tarjeta, vista de resistencia, terminar con RPE, mis zonas | P3 | APK de testing |
| P6 | **Web**: ficha de solo lectura, zonas del atleta, semana del atleta (solo el Expediente del rediseño; el resto en 1b, D54) | P3 | Testing |
| P7 | **Piloto con el cliente**: un coach y 3–5 atletas, un mesociclo real | P4–P6 | Retroalimentación → fase 1b |

P4 y P5/P6 pueden avanzar en paralelo una vez que P3 está listo. El valor que más le interesa al cliente (la
IA) llega en P4.

### Criterios de terminado de la fase
- Un coach crea con Claude un mesociclo de 4 semanas de triatlón (natación, bici, carrera y fuerza) para 2
  atletas, ve el volumen por zona antes de guardarlo y lo programa.
- El atleta ve las sesiones del día en la app, las entiende sin explicación y las marca con RPE y comentario.
- El coach (o su IA) ve la semana con programado contra hecho por zona, RPE y comentarios, y ajusta la
  siguiente semana.

---

## 8. Fuera de la fase 1 (y a dónde va)

| Tema | Fase |
|---|---|
| Edición manual de sesiones de resistencia en la web | 1b |
| Temporada / macrociclo: línea de tiempo con mesociclos, competencias A/B/C y tests | 2 |
| ECOs (falta la tabla de puntajes) y otras cargas (TSS, TRIMP) | 2 |
| Tests que recalculan zonas | 2 |
| Datos reales: subir `.FIT`, y Garmin cuando haya acceso | 3 |
| Organización sobre equipos (filiales, biblioteca y eventos compartidos) | 3 |
| Asistente de IA dentro de la web | Por decidir |
| Strava como fuente para el coach | Descartado (D11) |

---

## 9. Riesgos

| Riesgo | Mitigación |
|---|---|
| La IA genera volúmenes poco razonables | `estimate_plan` antes de guardar, guía de periodización, límites en el schema (máximos por sesión) y confirmación obligatoria |
| Atletas sin zonas | Prescribir por zona o RPE y mostrar "Z3" sin rango; recordar al coach que las cargue |
| Duración estimada imprecisa en pasos por distancia | Marcar "≈" cuando sale de un ritmo por defecto |
| El cliente espera la vista densa de AIYM | El piloto (P7) decide qué se agrega en la vista del coach; la del atleta se mantiene simple |
| Los prompts dependen del cliente MCP | Probar con Claude.ai y ChatGPT; las reglas críticas están en el servidor, no solo en el prompt |
