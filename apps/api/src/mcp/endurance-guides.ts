// Guías de resistencia del servidor MCP (P4d), solo con deportes de resistencia habilitados:
//   - atleta://guia/resistencia: formato v2 de entrada, ejemplos por disciplina, topes, notación y edición.
//   - atleta://guia/periodizacion-resistencia: reglas orientativas para planificar y ajustar.
// Los ejemplos son datos tipados (`ENDURANCE_GUIDE_EXAMPLES`): el texto de la guía los serializa y un test los valida
// con normalizeEnduranceContent, y los números (topes, rangos, ritmos por defecto) se importan de sus constantes.
// En los textos, `¤` representa una comilla invertida (para no escapar cada una en un template literal).

import { DEFAULT_BIKE_PACE_SECONDS_PER_KM, DEFAULT_RUN_PACE_SECONDS_PER_KM, DEFAULT_SWIM_PACE_SECONDS_PER_100M, estimate, formatClock, render, TEMPLATE_CONTENT_TAGS, TEMPLATE_DISTANCES, TEMPLATE_LEVELS, TEMPLATE_SPORTS } from "@atleta/endurance"
import {
  CADENCE_RPM_RANGE,
  ENDURANCE_ENVIRONMENTS,
  enduranceStepSchema,
  MAX_ENDURANCE_EXPANDED_STEPS,
  MAX_ENDURANCE_NODES,
  MAX_REPEAT_DEPTH,
  MAX_REPEAT_TIMES,
  MAX_SESSION_METERS,
  MAX_SESSION_SECONDS,
  MAX_TEXT_CHARS,
  MAX_ZONE,
  MIN_REPEAT_TIMES,
  MIN_ZONE,
  PACE_SECONDS_PER_100M_RANGE,
  PACE_SECONDS_PER_KM_RANGE,
  POWER_PCT_FTP_RANGE,
} from "../services/endurance-content-schema"
import { MAX_ENDURANCE_INPUT_JSON_CHARS, normalizeEnduranceContent, type EnduranceContentInput } from "../services/endurance-content-input"
import { MAX_ENDURANCE_EDIT_OPS } from "../services/endurance-edits"
import { summarizeEstimate } from "./format"

export const ENDURANCE_GUIDE_URI = "atleta://guia/resistencia"
export const ENDURANCE_PERIODIZATION_GUIDE_URI = "atleta://guia/periodizacion-resistencia"
/** Resources que solo existen con deportes de resistencia habilitados. */
export const ENDURANCE_GUIDE_URIS: readonly string[] = [ENDURANCE_GUIDE_URI, ENDURANCE_PERIODIZATION_GUIDE_URI]

const bt = (text: string) => text.replaceAll("¤", "`")

// ─── Ejemplos (entrada "amigable" de create_routine.endurance; ids opcionales y omitidos) ───

export type EnduranceGuideDiscipline = "swim" | "bike" | "run"

export const ENDURANCE_GUIDE_EXAMPLES: Record<EnduranceGuideDiscipline, EnduranceContentInput> = {
  // Natación en alberca de 25 m: técnica + 2 × (4 × 100 m) en Z4 + pull con salida c/
  swim: {
    environment: "pool_25",
    notes: "Técnica y series de umbral. Si el atleta no tiene zonas, guíate por el RPE.",
    steps: [
      { type: "step", phase: "warmup", label: "Pre-nado", measure: { kind: "distance", meters: 400 }, target: { zone: 1 }, swim: { stroke: "free" } },
      {
        type: "repeat",
        times: 4,
        label: "Drills de técnica",
        steps: [{ type: "step", phase: "drills", measure: { kind: "distance", meters: 50 }, swim: { stroke: "free", variant: "drill" }, rest: { kind: "rest", seconds: 20 }, notes: "Una mano espera a la otra al frente" }],
      },
      {
        type: "repeat",
        times: 2,
        label: "Serie principal",
        restAfterSeconds: 120,
        steps: [
          {
            type: "repeat",
            times: 4,
            steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4 }, swim: { stroke: "free" }, rest: { kind: "rest", seconds: 20 } }],
          },
        ],
      },
      {
        type: "repeat",
        times: 4,
        label: "Pull aeróbico",
        steps: [
          {
            type: "step",
            phase: "main",
            measure: { kind: "distance", meters: 100 },
            target: { zone: 2, zoneTo: 3 },
            swim: { stroke: "free", variant: "pull", equipment: ["pull_buoy", "paddles"] },
            rest: { kind: "sendoff", seconds: 110 },
          },
        ],
      },
      { type: "step", phase: "cooldown", measure: { kind: "distance", meters: 200 }, target: { zone: 1 }, swim: { stroke: "choice" } },
    ],
  },
  // Ciclismo en rodillo: 4 × 8 min a 90 % FTP (zona como etiqueta) con cadencia
  bike: {
    environment: "indoor",
    notes: "Sweet spot en rodillo. Aquí zone es solo una etiqueta (para el volumen por zona): manda powerPctFtp, Z3 no equivale a 90 % FTP. Sin FTP del atleta, usa zona o RPE en lugar de powerPctFtp.",
    steps: [
      { type: "step", phase: "warmup", label: "Calentamiento progresivo", measure: { kind: "time", seconds: 900 }, target: { zone: 1, zoneTo: 2, progressive: true } },
      {
        type: "repeat",
        times: 4,
        label: "Sweet spot",
        steps: [
          {
            type: "step",
            phase: "main",
            measure: { kind: "time", seconds: 480 },
            target: { zone: 3, powerPctFtp: 90, cadenceRpm: [90, 100] },
            rest: { kind: "rest", seconds: 180 },
          },
        ],
      },
      { type: "step", phase: "cooldown", measure: { kind: "time", seconds: 600 }, target: { rpe: 2 }, notes: "Pedaleo suave, cadencia alta" },
    ],
  },
  // Carrera por zonas (sin ritmos): 4 × 5 min en Z4 y 6 × 200 m en Z5
  run: {
    environment: "outdoor",
    notes: "Umbral por zonas. El ritmo sale de las zonas del atleta; no escribas ritmos si no las tiene.",
    steps: [
      { type: "step", phase: "warmup", label: "Rodaje progresivo", measure: { kind: "time", seconds: 900 }, target: { zone: 1, zoneTo: 2, progressive: true } },
      {
        type: "repeat",
        times: 4,
        label: "Umbral",
        steps: [{ type: "step", phase: "main", measure: { kind: "time", seconds: 300 }, target: { zone: 4 }, rest: { kind: "rest", seconds: 120 } }],
      },
      {
        type: "repeat",
        times: 6,
        label: "Progresivos cortos",
        steps: [{ type: "step", phase: "main", measure: { kind: "distance", meters: 200 }, target: { zone: 5 }, rest: { kind: "rest", seconds: 60 } }],
      },
      { type: "step", phase: "cooldown", measure: { kind: "time", seconds: 600 }, target: { zone: 1 } },
    ],
  },
}

/** Ids deterministas (solo para mostrar la salida del ejemplo; render y estimate no dependen de ellos). */
function sequentialIds() {
  let n = 0
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
}

/** Salida real (`lines` y resumen de `estimate`) del ejemplo, sin zonas de atleta (ritmos por defecto). */
export function exampleOutput(discipline: EnduranceGuideDiscipline) {
  const content = normalizeEnduranceContent(ENDURANCE_GUIDE_EXAMPLES[discipline], discipline, { newId: sequentialIds() })
  return { lines: render(content), estimate: summarizeEstimate(estimate(content)) }
}

/**
 * Operaciones de edit_endurance_routine sobre el ejemplo de natación. `ref` da el id de cada nodo: la guía muestra
 * marcadores `<…>` y los tests usan ids reales para comprobar que las operaciones aplican.
 */
export function swimEditOpsExample(ref: (node: "serie-principal" | "paso-100-z4") => string) {
  return [
    { op: "update_repeat", nodeId: ref("serie-principal"), patch: { times: 3 } },
    { op: "update_step", nodeId: ref("paso-100-z4"), patch: { target: { zone: 3, zoneTo: 4 } } },
    { op: "add_step", step: { phase: "cooldown", measure: { kind: "distance", meters: 100 }, target: { rpe: 2 }, swim: { stroke: "back" } } },
    { op: "set_meta", notes: "Semana de descarga: una serie menos." },
  ]
}

const json = (v: unknown, indent = 2) => JSON.stringify(v, null, indent)
const compactJson = (v: unknown) => JSON.stringify(v)

const hours = MAX_SESSION_SECONDS / 3600
const clock = (seconds: number) => formatClock(seconds)

function exampleBlock(discipline: EnduranceGuideDiscipline): string {
  const { lines, estimate: e } = exampleOutput(discipline)
  const zones = e.byZone.map((z) => `Z${z.zone} ${z.minutes} min`).join(", ")
  return `¤¤¤json
${json(ENDURANCE_GUIDE_EXAMPLES[discipline])}
¤¤¤

Así se muestra (¤lines¤ de get_routine, sin zonas del atleta):

¤¤¤text
${lines.join("\n")}
¤¤¤

¤estimate¤ resultante: ${e.minutes} min, ${e.meters} m, ¤estimated: ${e.estimated}¤; por zona: ${zones}.`
}

export function enduranceGuide(): string {
  const step = enduranceStepSchema.shape
  const phases = step.phase.options.map((p) => `¤${p}¤`).join(", ")
  const swim = step.swim.unwrap().shape
  const strokes = swim.stroke.unwrap().options.map((s) => `¤${s}¤`).join(", ")
  const variants = swim.variant.unwrap().options.map((s) => `¤${s}¤`).join(", ")
  const equipment = swim.equipment.unwrap().element.options.map((s) => `¤${s}¤`).join(", ")
  const env = (d: EnduranceGuideDiscipline) => ENDURANCE_ENVIRONMENTS[d].map((e) => `¤${e}¤`).join(", ")
  const opsExample = swimEditOpsExample((node) => (node === "serie-principal" ? "<id del bloque «Serie principal»>" : "<id del paso de 100 m Z4>"))

  return bt(`# Sesiones de resistencia: natación, ciclismo y carrera

Para rutinas con ¤discipline¤ ¤swim¤, ¤bike¤ o ¤run¤ (solo con la función de resistencia activa). Se usan ¤create_routine¤ (¤discipline¤ + ¤endurance¤; no uses ¤content¤, que es de fuerza), ¤update_routine¤ (¤endurance¤, reemplaza todo), ¤edit_endurance_routine¤ (cambios puntuales), ¤get_routine¤ (¤lines¤ y ¤estimate¤; ¤format: "detail"¤ devuelve ¤endurance¤ con ids) y ¤create_plan¤ / ¤update_plan¤ (rutinas en ¤routines[]¤ con ¤discipline¤ + ¤endurance¤). Para planificar un bloque de semanas, lee también ¤atleta://guia/periodizacion-resistencia¤.

## 1. Formato de entrada (v2)

¤endurance¤ = ¤{ environment?, notes?, steps: [...] }¤. No lleva ¤v¤, ¤format¤ ni ¤discipline¤ (es la de la rutina). Cada elemento de ¤steps¤ es un paso o un bloque ¤repeat¤:

- **Paso** ¤{ "type": "step", "phase", "measure", "target"?, "swim"?, "rest"?, "label"?, "notes"? }¤
  - ¤phase¤ (obligatoria): ${phases}.
  - ¤measure¤ (obligatoria): ¤{ "kind": "distance", "meters" }¤ · ¤{ "kind": "time", "seconds" }¤ · ¤{ "kind": "open" }¤ (sin medida, solo indicación: no suma tiempo ni distancia). Metros y segundos son enteros positivos.
  - ¤target¤ (intensidad, opcional; ver §2).
  - ¤swim¤ (solo natación): ¤stroke¤ ${strokes} (sin ¤swim¤ o sin ¤stroke¤ es libre); ¤variant¤ ${variants}; ¤equipment¤ (lista) ${equipment}.
  - ¤rest¤: ¤{ "kind": "rest", "seconds" }¤ es una pausa fija **después de cada repetición**; ¤{ "kind": "sendoff", "seconds" }¤ es la salida "c/": el reloj incluye nado + descanso (¤c/1:50¤ en un 100 m = sale cada 1:50). La salida no aplica a pasos ¤open¤.
  - ¤label¤ y ¤notes¤: texto breve (hasta ${MAX_TEXT_CHARS} caracteres) que se muestra al atleta (p. ej. "Pre-nado", "Drills técnica").
- **Bloque** ¤{ "type": "repeat", "times", "steps": [...], "restAfterSeconds"?, "label"? }¤: repite sus pasos ¤times¤ veces (${MIN_REPEAT_TIMES}–${MAX_REPEAT_TIMES}); ¤restAfterSeconds¤ es el descanso **entre** repeticiones del bloque (no después de la última). Máximo ${MAX_REPEAT_DEPTH} niveles: ¤2 × (4 × 100 m)¤ es un bloque dentro de otro; un tercer nivel se rechaza (aplana).
- ¤id¤ (uuid) es opcional en pasos y bloques. Al reescribir con ¤update_routine¤ conserva los de ¤get_routine format: "detail"¤ para mantener la identidad de lo que no cambia; un id repetido se rechaza.
- ¤environment¤ (opcional, según la disciplina): natación ${env("swim")}; ciclismo ${env("bike")}; carrera ${env("run")}. Un ambiente que no corresponde se rechaza.
- **Material:** solo natación tiene campo propio (¤swim.equipment¤); en ciclismo y carrera (rodillo, pista, trail, calzado…) usa ¤environment¤, ¤label¤ o ¤notes¤.
- Orden típico: ¤warmup¤ → ¤drills¤ → ¤main¤ (con bloques ¤repeat¤) → ¤recovery¤ entre series si importa → ¤cooldown¤.

## 2. Intensidad (¤target¤): zonas, RPE o valores explícitos

- ¤zone¤ ${MIN_ZONE}–${MAX_ZONE} (el número de la zona **del atleta**; cada atleta tiene entre 1 y ${MAX_ZONE}, ver ¤get_athlete_zones¤); ¤zoneTo¤ (mayor que ¤zone¤) para un rango "Z3–Z4"; ¤progressive: true¤ (exige rango) para "progresivo de Z1 a Z2". El volumen por zona de ¤estimate¤ sale de ¤zone¤: ponla siempre que haya zonas, aunque también pongas un valor explícito.
- ¤rpe¤ 1–10: úsalo cuando el atleta no tiene zonas.
- Valores explícitos, cada uno solo en su disciplina: ¤paceSecondsPer100m¤ (natación, ${PACE_SECONDS_PER_100M_RANGE[0]}–${PACE_SECONDS_PER_100M_RANGE[1]}), ¤paceSecondsPerKm¤ (carrera, ${PACE_SECONDS_PER_KM_RANGE[0]}–${PACE_SECONDS_PER_KM_RANGE[1]}), ¤powerPctFtp¤ (ciclismo, ${POWER_PCT_FTP_RANGE[0]}–${POWER_PCT_FTP_RANGE[1]} % del FTP) y ¤cadenceRpm¤ ¤[mín, máx]¤ (${CADENCE_RPM_RANGE[0]}–${CADENCE_RPM_RANGE[1]}). Si hay zona y valor explícito, gana el explícito al estimar y al mostrar (la zona queda como etiqueta).
- **No inventes ritmos, potencias ni FTP.** Sin zonas del atleta, usa zona (el coach sabe qué significa) o RPE; solo escribe un ritmo o un % FTP si el usuario te lo dio o sale de las zonas/referencias del atleta (¤get_athlete_zones¤: ritmos, FC, potencia, FTP, CSS). Si faltan zonas, dilo y propón guardarlas con ¤set_athlete_zones¤ (confirmando antes). **Equipos con método AIYM de zonas** (el coach lo activa en Ajustes del equipo): no uses ¤zones¤ ni ¤fromTemplate¤; pide los valores de **Z2, Z4 y Z6** por disciplina (FC y ritmo, o potencia en ciclismo; natación en ritmo por 100 m) y, para Z7–Z10, el criterio y su dato (VAM/PAM: ninguno; reserva o velocidad/potencia máxima: la máxima; marca de 1 min para Z7–Z8; marca de 5 s para Z9–Z10). Guarda con ¤set_athlete_zones¤ ¤aiym¤ (¤dryRun: true¤ primero para mostrar la tabla); si faltan datos de Z7–Z10 se generan solo hasta Z6 u Z8 y el resultado lo avisa.

## 3. Natación

Metros (25/50/100…), libre si no dices estilo; descanso fijo (¤rest¤) o salida (¤sendoff¤); bloques ¤2 × (4 × 100 m)¤ con ¤restAfterSeconds¤ entre series.

${exampleBlock("swim")}

## 4. Ciclismo

Más por tiempo que por distancia (rodillo); intensidad por zona, ¤powerPctFtp¤ (si el atleta tiene FTP) o RPE; cadencia en rpm. Los W se calculan al mostrar si hay FTP en las zonas del atleta. Con ¤powerPctFtp¤ la zona es solo una etiqueta: manda el % FTP (Z3 no equivale a 90 % FTP).

${exampleBlock("bike")}

## 5. Carrera

Distancia o tiempo; intensidad por zona (el ritmo sale de las zonas del atleta) o RPE; descanso entre repeticiones con ¤rest¤ o un paso ¤recovery¤ (trote).

${exampleBlock("run")}

## 6. Topes por sesión (los mismos de ¤whoami.limits.endurance¤)

- Hasta ${MAX_ENDURANCE_NODES} nodos (pasos + bloques escritos) y ${MAX_ENDURANCE_EXPANDED_STEPS} pasos ya expandidos (¤4 × 25 m¤ cuenta 4).
- Hasta ${hours} h de pasos por tiempo y descansos; distancia explícita máxima: natación ${MAX_SESSION_METERS.swim / 1000} km, carrera ${MAX_SESSION_METERS.run / 1000} km, ciclismo ${MAX_SESSION_METERS.bike / 1000} km. ¤times¤ ${MIN_REPEAT_TIMES}–${MAX_REPEAT_TIMES}; ${MAX_REPEAT_DEPTH} niveles de bloques.
- El JSON de ¤endurance¤ no puede pasar de ${MAX_ENDURANCE_INPUT_JSON_CHARS} caracteres. Una sesión de más de ${hours} h o con volúmenes absurdos casi siempre es un error de unidades (metros contra kilómetros, segundos contra minutos): revísalo.

## 7. Leer ¤lines¤ y ¤estimate¤

- ¤lines¤: la sesión en notación legible, una línea por paso o bloque. Se muestra igual al atleta. Convenciones: ¤4 × 25 m¤ (repeticiones), ¤Z4¤ y ¤Z3–Z4¤ (con el rango del atleta al lado si tiene zonas, p. ej. ¤Z4 (165–172 lpm)¤), ¤4:30/km¤ y ¤1:45/100 m¤ (ritmos), ¤90 % FTP¤ (con W si hay FTP), ¤90 rpm¤, ¤desc. 20 s¤ (descanso fijo), ¤c/1:45¤ (salida), bloques entre paréntesis ¤2 × (4 × 100 m Z4 · desc. 20 s) · desc. entre series 2 min¤, y el estilo o material después de la distancia (¤100 m pull · pull buoy¤).
- ¤estimate¤: ¤minutes¤ (con descansos), ¤meters¤ (también de pasos por tiempo, convertidos con un ritmo) y ¤byZone¤ (minutos y metros de **trabajo** por zona; un rango Z3–Z4 se reparte por igual; el trabajo sin zona y los descansos no entran en ¤byZone¤).
- ¤estimated: true¤ = algún tramo usó un ritmo por defecto (natación ${clock(DEFAULT_SWIM_PACE_SECONDS_PER_100M)}/100 m, carrera ${clock(DEFAULT_RUN_PACE_SECONDS_PER_KM)}/km, ciclismo ${3600 / DEFAULT_BIKE_PACE_SECONDS_PER_KM} km/h) porque el paso no trae ritmo explícito y el atleta no tiene zonas con ritmo. Sin ¤athleteId¤ casi toda estimación sale así: tómala como orden de magnitud y dilo al usuario; con ¤athleteId¤ (¤get_routine¤, ¤estimate_plan¤) se usan sus zonas vigentes.

## 8. Editar una sesión (¤edit_endurance_routine¤)

Para cambios puntuales no reenvíes la sesión: lee ¤get_routine¤ con ¤format: "detail"¤ (ids de pasos y bloques y ¤updatedAt¤) y envía ¤{ routineId, expectedUpdatedAt, ops }¤ con 1 a ${MAX_ENDURANCE_EDIT_OPS} operaciones. Son atómicas (si una falla no se aplica ninguna) y cada una debe dejar la sesión válida:

¤¤¤json
${json({ routineId: "<uuid>", expectedUpdatedAt: "<updatedAt de get_routine>", ops: opsExample })}
¤¤¤

- ¤add_step¤ / ¤add_repeat¤ ¤{ parentId?, index?, step | repeat }¤ (sin ¤parentId¤ en la raíz; sin ¤index¤ al final) · ¤update_step¤ ¤{ nodeId, patch }¤ (merge parcial; ¤target¤ y ¤swim¤ se mezclan campo a campo; ¤null¤ borra un campo o el objeto; ¤measure¤ y ¤rest¤ se reemplazan) · ¤update_repeat¤ ¤{ nodeId, patch: { times?, restAfterSeconds?, label? } }¤ · ¤remove_node¤ ¤{ nodeId }¤ (un bloque se quita con sus pasos) · ¤move_node¤ ¤{ nodeId, parentId?, index }¤ · ¤set_meta¤ ¤{ notes?, environment? }¤.
- La respuesta trae ¤changes¤ y ¤lines¤ (la sesión resultante): resúmela al usuario. Si responde ¤CONFLICT¤, vuelve a leer y reintenta.
- Editar la rutina no cambia lo ya asignado a atletas (son copias); para que el cambio llegue hay que reasignar o reprogramar.

## 9. Antes de guardar

1. ¤whoami¤ (límites, hoy) y, si es para un atleta, ¤get_athlete_zones¤.
2. Arma la sesión, revisa ¤lines¤ y ¤estimate¤ (¤get_routine¤ o ¤estimate_plan¤) y comprueba que duración, distancia y zonas coinciden con lo que pidió el usuario.
3. Resume al usuario y **confirma antes de guardar, asignar o programar**.

## 10. Clasificar con atributos
Rutinas y planes se clasifican con ¤attributes¤ (en ¤create_routine¤ / ¤update_routine¤ / ¤create_plan¤ / ¤update_plan¤) y se filtran con ¤attributeFilters¤ (¤list_routines¤ / ¤list_plans¤); no codifiques la clasificación en el nombre. ¤sport¤ (${TEMPLATE_SPORTS.join(", ")}), ¤distance¤ (${TEMPLATE_DISTANCES.map((d) => d.value).join(", ")}), ¤levels¤ ¤{ swim?, bike?, run? }¤ (${TEMPLATE_LEVELS.join(", ")}, de menor a mayor) y ¤content¤ (${TEMPLATE_CONTENT_TAGS.join(", ")}). Todos son opcionales: si el coach no indica un valor, no lo infieras. El significado de los niveles y de CA/DT está pendiente de confirmar con el cliente: usa el código tal cual.
`)
}

export function periodizationGuide(): string {
  return bt(`# Periodización de resistencia (orientativa)

Reglas por defecto para armar y ajustar mesociclos de natación, ciclismo y carrera. Son **orientativas**: si el coach o el atleta indican otra cosa (modalidad, nivel, competencia, lesiones, disponibilidad), manda lo que digan; si algo no lo defines aquí ni el coach lo dio, pregúntalo en vez de inventarlo. Formato de las sesiones: ¤atleta://guia/resistencia¤.

## Antes de planificar
0. Las herramientas de planes (¤create_plan¤, ¤update_plan¤, ¤schedule_plan¤, ¤estimate_plan¤…) solo existen con la función ¤training_plans¤. Si no aparecen, propón las sesiones una por una como rutinas (¤create_routine¤) y asígnalas con ¤assign_routine¤ o ¤assign_sequence¤.
1. ¤get_athlete_zones¤: sin zonas (o sin FTP, CSS o umbral) no inventes ritmos ni potencias; usa zonas por número o RPE y propón guardar zonas con ¤set_athlete_zones¤ (confirmando).
2. ¤get_athlete_history¤ (4–8 semanas): volumen real por disciplina y zona, cumplimiento, RPE y comentarios. Parte de lo que el atleta **sí hace**, no de lo que "debería" hacer.
3. Pregunta (o toma de las instrucciones del usuario) objetivo, modalidad y distancia de la competencia, fecha, semanas disponibles, días por semana y nivel.

## Distribución de la intensidad
- Orientativo: la mayor parte del volumen (~80 %) en intensidad baja (las primeras zonas, en un sistema de 5 a 10 zonas típicamente Z1–Z2) y el resto en zonas altas, ya sea **polarizado** (poco en el medio, más en lo muy intenso) o **piramidal** (decrece al subir de zona). Revisa qué significa "baja" en las zonas del atleta (¤get_athlete_zones¤ trae etiquetas y RPE por zona).
- Comprueba la distribución con ¤estimate_plan¤ (minutos por zona por semana y disciplina) antes de guardar y muéstrasela al usuario; ajusta si se desvía sin motivo.

## Progresión y descarga
- Orientativo: sube el volumen semanal de a poco (≈ 5–10 % sobre la semana anterior, por disciplina) y no subas volumen e intensidad a la vez.
- Una semana de descarga cada 3–4 semanas (≈ 30–40 % menos de volumen, conservando algo de intensidad); márcala en ¤weekMeta¤ del plan.
- Antes de una competencia, reduce el volumen las últimas 1–3 semanas (taper) manteniendo la intensidad; no metas cargas nuevas en esa fase.
- No juntes sesiones duras de la misma disciplina en días seguidos; coloca las duras separadas por una fácil o descanso. Dos sesiones el mismo día (p. ej. bici y carrera seguidas) se asignan con ¤assign_sequence¤ o como dos entrenamientos del mismo día del plan.
- Fuerza complementaria: puedes agregar sesiones de fuerza del catálogo (rutinas normales, 1–2 por semana si el coach lo quiere), lejos de las sesiones duras de carrera o bici. La fuerza cuenta sesiones, no minutos por zona.

## Volumen por disciplina
No hay proporciones fijas entre natación, bici y carrera: dependen de la modalidad, del punto débil del atleta y de la carga de impacto (la carrera sube más despacio que la bici o la natación). Parte del reparto real del historial y cámbialo gradualmente; si no hay historial, propón un reparto razonable, márcalo como supuesto y pide confirmación.

## Ajustar con datos (¤get_athlete_history¤, ¤list_assignments¤)
- **Cumplimiento** (completadas ÷ exigibles): sostenido alto y RPE razonable = hay margen para progresar; bajo o con sesiones vencidas = no subas la carga, revisa si el plan cabe en su semana (menos días o sesiones más cortas).
- **RPE** de cada sesión (1–10) y **sRPE** (RPE × minutos programados): compáralos con lo prescrito. Una sesión fácil con RPE alto, o semanas con sRPE creciente sin mejora, piden bajar o descargar; RPE bajo en trabajo intenso, margen para subir.
- **Comentarios** del atleta (dolor, sueño, fatiga, enfermedad, viaje): tienen prioridad sobre los números; ante dolor o enfermedad propón reducir o descansar y avísale al coach, no lo diagnostiques.
- Un cambio chico por vez y explica por qué. Los números de ¤estimate¤ son del plan, no datos reales del reloj: ¤estimated: true¤ = ritmos por defecto.

## Cómo proponer cambios
Ajusta solo las semanas que faltan: sesiones con ¤edit_endurance_routine¤ o ¤update_plan¤ (¤addWorkouts¤, ¤replaceWorkouts¤…). Lo ya programado no cambia: para reprogramar usa ¤cancel_plan_assignment¤ (con ¤fromDate¤) y ¤schedule_plan¤ con ¤dryRun¤. **Confirma con el usuario antes de guardar.**
`)
}
