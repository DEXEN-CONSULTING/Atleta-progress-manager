# Multideporte y periodización — Propuesta

> **Estado:** Fase 1 planeada ([plan-fase-1.md](plan-fase-1.md)). Nada implementado.
> **Última revisión:** 2026-12-02.
> **Decisiones:** [decisiones.md](decisiones.md) (registro con fecha; lo que no esté ahí sigue abierto).
> **Retomar en otra sesión:** [HANDOFF.md](HANDOFF.md).
> **Plan de la fase 1:** [plan-fase-1.md](plan-fase-1.md) (sesiones de resistencia, zonas, IA vía MCP, vista simple en la app).
> **Notación de sesiones:** [notacion.md](notacion.md).
> **Análisis a fondo del sistema de referencia:** [aiym.md](aiym.md) (metodología ECOs, modelo de datos, pantallas, limitaciones, mercado y oportunidades).

## Contexto

Un cliente con un software propio de entrenamiento y monitoreo para natación, ciclismo y carrera
(y sus combinaciones: triatlón, duatlón, acuatlón) pidió evaluarlo. Al mismo tiempo, Atleta necesita
planes más largos (macrociclos). Este documento junta las dos cosas: qué tomar de ese sistema y cómo
encajarlo en Atleta.

Notas y capturas originales: Notion, página "App de entrenamiento".

## Lo que hace el sistema de referencia (AIYM)

Resumen; el detalle está en [aiym.md](aiym.md).

- **Línea de tiempo por atleta**: semanas numeradas con filas de Macrociclo, Programa (mesociclos),
  Competiciones y Tests.
- **Biblioteca de mesociclos** identificados por códigos (`ME1TSPRNB2C…`), filtrables por modalidad
  (triatlón, duatlón, acuatlón), número de mesociclo, distancia (p. ej. SPR) y nivel/contenido por
  disciplina. Se pueden combinar. También hay microciclos, macrociclos y una librería personal.
- **Vista semanal**: sesiones por día con hora y disciplina; la prescripción es texto
  ("4 x 25 Mts Zona 4 r'=20 Seg") con métricas: ECOs, zona, km, minutos.
- **Programado vs. real** por semana: minutos y km por zona (1–10) y disciplina, % de cumplimiento;
  totales de sesiones, horas, ECOs y calorías. Sesgo por fases (% tiempo / % carga).
- **Zonas por atleta y deporte**: FC, ritmo, velocidad, RPE (y kcal/min en la edición).
- **Detalle de actividad** importada (Garmin/Strava): laps, gráfica de dos variables, exportar a Excel.
- **Ficha del atleta**: niveles N/B/C, contrato, entrevista, electro, contacto de emergencia, informes,
  seguimiento (notas), objetivos con el coach, mensajes.
- **Organización**: "filiales", una por estado; dentro de la filial todos los entrenadores ven todo.
  Los eventos (competencias) son globales: cualquiera los crea y todos los ven.

### Problemas observados

- Accesos compartidos por filial (sin cuentas individuales ni auditoría).
- Filiales como parche de multi-tenencia.
- Prescripción por bloques que calcula ECOs, pero se lee como texto abreviado y no se vio envío al reloj.
- Códigos crípticos como interfaz principal; pantallas densas; sin experiencia móvil.

## Encaje con Atleta

| Concepto de referencia | Hoy en Atleta | Lo que faltaría |
|---|---|---|
| Filial / federación | Equipo | Capa **Organización** sobre equipos: biblioteca y eventos compartidos, cuentas y roles por coach |
| Mesociclo | Plan de 1–16 semanas (`training_plans`, solo MCP) | UI web; atributos (modalidad, nivel, distancia) en lugar de códigos |
| Macrociclo | — | **Temporada del atleta**: línea de tiempo con fases, mesociclos colocados, competencias y tests |
| Sesión nado/bici/carrera | Solo fuerza (builder actual) | **Sesión de resistencia** con pasos estructurados (repeticiones × distancia/tiempo, zona, descanso) |
| Zonas | — | Zonas por atleta y disciplina, con historial (los tests las actualizan) |
| Competencias | — | Catálogo de eventos a nivel organización; atleta inscrito con prioridad A/B/C |
| Tests | Evaluación (limitada) | Reusar y extender a tests de resistencia |
| Programado vs. real | — | Importar actividades y calcular carga/volumen por zona |

Pieza clave: **pasos estructurados**. Permiten calcular solos km/min por zona y la carga, comparar
contra lo real y, después, exportar al reloj.

## Plataforma: Atleta vs. Odoo

Decidido: crecer Atleta (D3 en [decisiones.md](decisiones.md)). Odoo, si hace falta, solo para cobranza o CRM integrado por API.

## Riesgos por verificar

1. **Strava**: desde nov-2024 una app solo puede mostrar los datos de un atleta a ese atleta; varios
   análisis concluyen que el coach humano no debería verlos. No construir "lo real" sobre Strava.
2. **Garmin**: el programa de desarrolladores requiere aprobación y, según reportes de sep-2026, las
   solicitudes nuevas están en pausa. Plan B: subir archivos `.FIT`.
3. **ECOs**: método de Cejuela y Esteve-Lanao (co-fundador de AIYM). Fórmula conocida; falta la tabla
   de puntajes por zona. Ver [aiym.md](aiym.md#31-ecos--equivalente-de-carga-objetiva).

## Fases

1. **Fase 1** — sesiones de natación, ciclismo y carrera estructuradas, zonas por atleta, vista simple con
   "Marcar como terminado" (RPE + comentario) y planificación con IA vía MCP sobre los planes existentes.
   Detalle: [plan-fase-1.md](plan-fase-1.md).
2. **Fase 1b** — editor manual de sesiones de resistencia en la web; ajustes del piloto.
3. **Fase 2** — temporada o macrociclo (línea de tiempo con competencias y tests), ECOs y tests que recalculan zonas.
4. **Fase 3** — datos reales (`.FIT`, Garmin) y organización sobre equipos (filiales).

## Preguntas abiertas para el cliente (pendientes)

- ¿Buscan licenciar Atleta o algo a la medida?
- ¿Cuántos coaches, atletas y filiales? ¿Datos a migrar?
- ¿Qué significan exactamente los códigos y los niveles N/B/C?
- ¿Las filiales deben verse entre sí o solo compartir eventos y biblioteca?
