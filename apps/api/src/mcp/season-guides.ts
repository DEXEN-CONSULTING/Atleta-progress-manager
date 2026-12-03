// Guía de periodización de temporada del servidor MCP (T5.1), solo con el flag `seasons`:
//   - atleta://guia/periodizacion-temporada: cómo armar una temporada hacia atrás desde la competencia A.
// Como las de resistencia, no se lista sin el flag y leerla sin él da FORBIDDEN (server.ts). Las reglas son orientativas
// (D50): manda lo que digan el coach o el atleta. Los topes se importan de season-rules (D19).

import { MAX_PHASES, MAX_SEASON_DAYS, PHASE_KINDS } from "../services/season-rules"

export const SEASON_GUIDE_URI = "atleta://guia/periodizacion-temporada"
/** Resources que solo existen con el flag `seasons`. */
export const SEASON_GUIDE_URIS: readonly string[] = [SEASON_GUIDE_URI]

const bt = (text: string) => text.replaceAll("¤", "`")

export function seasonGuide(): string {
  return bt(`# Periodización de temporada (hacia atrás desde la competencia A)

Reglas **orientativas** para armar la temporada de un atleta de resistencia. Si el coach o el atleta indican otra cosa (modalidad, nivel, semanas disponibles, lesiones), manda lo que digan; lo que no esté aquí ni lo hayan dicho, pregúntalo en vez de inventarlo. Sesiones: ¤atleta://guia/resistencia¤; reglas de un mesociclo: ¤atleta://guia/periodizacion-resistencia¤.

## Modelo
- La **temporada** es de un atleta (¤create_season¤): nombre, fechas (máx. ${MAX_SEASON_DAYS} días) y hasta ${MAX_PHASES} **fases** sin traslape y dentro de las fechas.
- La **competencia** es del equipo (¤create_event¤); la **prioridad A/B/C** es de cada atleta: la A de uno puede ser C de otro.
- Los **tests** (¤schedule_test¤, ¤record_test_result¤) son del atleta, con o sin temporada.
- Los **mesociclos** son los planes de entrenamiento ya existentes (¤create_plan¤ + ¤schedule_plan¤); cada uno cubre una fase.

## Una sola A
- Cada temporada tiene como mucho **una competencia A**: la más importante, la que ancla toda la periodización. Dos A se rechazan (¤CONFLICT¤): cambia la prioridad de la actual antes.
- **B**: competencias preparatorias o importantes pero secundarias (se entrenan con un taper corto o sin taper). **C**: entrenamientos con dorsal, sin descanso especial.
- Si el usuario no dice cuál es la A, pregúntalo. No elijas por él.

## Hacia atrás desde la A
1. Fija la fecha de la A y la fecha de inicio de la temporada; cuenta las semanas lunes–domingo entre ambas.
2. Coloca primero lo que está pegado a la A y reparte hacia atrás (los números son puntos de partida, no reglas):
   - **competition** (la última): la semana de la A y, si hay, las del taper (1–3 semanas antes, ver ¤atleta://guia/periodizacion-resistencia¤).
   - **specific**: lo más parecido a la competencia (ritmos, distancias y formato de la A); ≈ 4–8 semanas.
   - **build**: sube volumen e intensidad de forma gradual; ≈ 6–10 semanas.
   - **base**: volumen en intensidad baja y técnica; es la fase más larga si hay tiempo.
   - **transition** (la primera): descanso activo tras la temporada anterior; 1–3 semanas; no hace falta si la temporada empieza con el atleta en forma.
3. Las fases usan estos kinds, de menos a más cerca de competir (así se dibujan en la rampa de grises de la web): ${PHASE_KINDS.join(" → ")}. Pueden faltar fases, pero no se traslapan ni se salen de la temporada. Las fechas de cada fase: de lunes a domingo, una pegada a la otra.
4. Dentro de cada fase, mesociclos de 3–4 semanas con una de descarga (≈ 30–40 % menos de volumen) al final, y progresión ≈ 5–10 % entre semanas. Si hay una B dentro de una fase, ajusta solo esa semana (taper corto), sin romper la progresión.
5. Si la A queda a menos semanas de las que pide una fase, **acorta primero base y build**, no el taper; avisa al usuario de lo que recortas.

## Tests
- Pon un test al **inicio de la temporada** (o de la fase base) para tener zonas vigentes, y otro al **final de build / inicio de specific** para actualizarlas. Evita testear en la semana de descarga previa a la A y en el taper.
- Tipos: ¤ftp¤ (ciclismo), ¤threshold_pace¤ (carrera), ¤css¤ (natación), ¤hr_max¤ y ¤other¤. No hay tests de fuerza.
- Tras ¤record_test_result¤ las zonas no cambian solas. **No inventes ritmos ni potencias**: usa solo los datos del test o del usuario; compara con ¤get_athlete_zones¤ y, tras confirmar, guarda la versión nueva con ¤set_athlete_zones¤ (¤fromTemplate¤ con la referencia del test).

## Flujo con las herramientas
1. ¤whoami¤ y ¤list_athletes¤ (atleta); ¤list_seasons¤ para no duplicar una temporada existente; ¤get_athlete_zones¤ y ¤get_athlete_history¤ para partir de lo real.
2. Con el usuario: la A (nombre, fecha, modalidad, distancia), otras competencias (B/C), fecha de inicio, días y horas por semana.
3. Propón en texto la tabla de fases (kind, fechas, semanas, enfoque) y los tests; espera la **confirmación**.
4. ¤create_season¤ con ¤phases¤ → ¤create_event¤ con ¤assign¤ (A, B, C) → ¤schedule_test¤.
5. Para cada fase, si el usuario lo pide, planifica el mesociclo (prompt ¤planificar_mesociclo_resistencia¤) y prográmalo con ¤schedule_plan¤ ¤dryRun¤ primero.

## Antes de guardar
Resume atleta, fechas, fases, competencias con su prioridad y tests, y **confirma con el usuario antes de crear nada**. Lo creado se corrige en la web o con nuevas llamadas; no hay herramienta para borrar temporadas ni competencias.
`)
}
