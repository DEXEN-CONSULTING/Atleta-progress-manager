# Terminología de la UI web

Lo que ve la persona usa estos nombres. Los nombres internos no cambian.

| Antes | Ahora | Qué es |
|---|---|---|
| Plantilla | **Entrenamiento** | Lo que el coach diseña: ejercicios, series, circuitos. |
| Sesión | **Asignado** | Un entrenamiento puesto a atletas en una fecha. Se crea con el botón "Asignar". |
| Mis rutinas | **Hoy** | Lo que me toca hacer (atleta, y coach con auto-entrenamiento). |
| Rutinas (grupo del menú) | **Entrenamientos** | Una sola entrada del menú del coach (vista clásica), con dos pestañas: "Mis entrenamientos" e "Historial". |
| Asignados (lista de lo asignado) | **Historial** | Registro de las sesiones de los atletas, de la más reciente a la más antigua, con filtros de atleta, estado, fechas y disciplina (`/rutinas`). Ya no se asigna desde ahí: se asigna desde Calendario o desde la Biblioteca (botón "Asignar"). |
| Mis ejercicios | **Ejercicios** | Catálogo de ejercicios. |
| — (nuevo) | **Plan de entrenamiento** | Varias semanas (1–16) de entrenamientos por día. Al programarlo a atletas desde una fecha se crea un asignado por entrenamiento. Interno: `training_plan`, `plans.*`. Hoy solo existe por el conector MCP (flag `training_plans`). En textos visibles se dice "plan" o "plan de entrenamiento". |

"Rutina" ya no se usa como sinónimo en textos visibles: se dice "entrenamiento".

## Resistencia: ambientes

Español de México, igual en la web (`apps/web/src/lib/endurance-format.ts`) y en la app (`apps/mobile/src/lib/endurance.ts`). Ambientes reales: `ENDURANCE_ENVIRONMENTS` en la API.

| Valor interno | Se muestra |
|---|---|
| `pool_25` / `pool_50` (natación) | **Alberca 25 m** / **Alberca 50 m** (no "piscina") |
| `open_water` | **Aguas abiertas** |
| `indoor` en ciclismo | **Rodillo** |
| `indoor` en carrera | **Caminadora** (no "bajo techo") |
| `outdoor` | **Exterior** |
| `track` | **Pista** |
| `trail` | **Sendero** |

## Navegación

- Coach: Equipo · Entrenamientos · Ejercicios · Explorar · Atletas (solo con el flag `endurance`: expediente con Semana y Zonas) · Progreso (solo con el flag `progress`).
- Atleta: Hoy · Ejercicios · Explorar · Progreso (solo con el flag `progress`).
- Coach con auto-entrenamiento: añade "Hoy" tras "Entrenamientos".

"Entrenamientos" agrupa las rutas `plantillas` (pestaña Mis entrenamientos) y `rutinas`/`sesiones` (pestaña Historial). El botón "Asignar" de cada entrenamiento abre `sesiones/new?routineId=<id>` con el entrenamiento preseleccionado.

## Regla

Los nombres internos (tablas, tipos, endpoints de API, variables y URLs como `/plantillas`, `/rutinas`, `/sesiones`, `/mis-rutinas`) **no cambian**: mobile y los enlaces compartidos dependen de ellos. Solo se renombra lo visible.
