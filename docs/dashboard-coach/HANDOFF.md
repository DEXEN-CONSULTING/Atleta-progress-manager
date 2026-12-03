# Traspaso — Dashboard del coach

> **Fecha:** 2026-12-03. **Rama:** `claude/affectionate-wright-kjej7k`.
> **Estado:** visión de diseño cerrada (V1–V41 en [vision.md](vision.md)). **No hay código de la app escrito.**

## Cómo se trabaja

- **Todo el desarrollo se delega a agentes Sonnet**, uno por tarea acotada (Agent con `model: sonnet`), para
  ahorrar contexto y tokens. La sesión principal define, revisa y decide; no implementa.
- Antes de tocar una feature: revisar [../funcionalidades.md](../funcionalidades.md); al terminar, actualizarlo con la fecha.
- Otro agente trabaja **multideporte** (P5 app, P6 web). Este dashboard **absorbe P6** (semana del atleta y zonas
  en la web): coordinar antes de implementar para no duplicar pantallas. Decisiones D1–D52 en
  [../multideporte/decisiones.md](../multideporte/decisiones.md).

## Lo decidido (resumen; el detalle y el porqué están en vision.md)

| Pieza | Elección | Decisiones | Vista previa |
|---|---|---|---|
| Inicio + Expediente | Inicio de A con toggle Lista/Semana; Expediente de C (Semana · Plan · Zonas · Historial); selector de atletas de B plegado; acento azul; barra lateral con etiquetas; móvil rápido y limitado | V1–V18 | [dashboard-coach](https://claude.ai/artifact/1hBxHgx4sqLwtMW8aDxjxM) |
| Constructor de mesociclos | Layout B + curva de carga diaria de C; 3 orígenes (plantilla, cero, IA por MCP); panel lateral de sesión; carga solo informativa; copia editable por atleta | V19–V24 | [constructor](https://claude.ai/artifact/QpHW6w29u16yy43MY5mDB3) |
| Línea de temporada | Vista de equipo + atleta; atleta: B (carga protagonista) en escritorio, C (vertical) en móvil; prioridad A/B/C; test propone zonas; carga programada vs hecha; fases en grises | V25–V30 | [temporada](https://claude.ai/artifact/EzaE1r6fywq9pWQ2UyXkHZ) |
| Biblioteca de plantillas | Una biblioteca filtrada por nivel; personal + publicar al equipo; editar no cambia lo asignado; filtros disciplina/fase/duración con curva; vista B (lista + panel) con cambio a C (jerarquía) | V31–V35 | [biblioteca](https://claude.ai/artifact/7eHSSYYtBJ3Pagc72Sfujf) |
| Zonas del atleta | Tres disciplinas en una vista; referencia recalcula + ajuste manual marcado; historial como gráfica + comparar 2 versiones; vista de equipo con "zonas viejas" (>8 sem); nº de zonas por equipo; vista B (tabla) + barra a escala de C | V36–V41 | [zonas](https://claude.ai/artifact/LdNTjkDfLpYA38K41RuxxT) |

Las vistas previas son privadas. Copia del HTML de cada una en [previews/](previews/) (abre directo en el
navegador; son maquetas con datos falsos, no código de producción). En cada archivo hay varias opciones: la
elegida es la de la tabla de arriba.

Sistema visual (§4 de vision.md): lienzo `#EEEEEC`, tarjetas `#FFF`, tinta `#111`, secundario `#56564F`,
acento `#2D62EE`; disciplinas Fuerza `#7B3FC4`, Natación `#0B8EA0`, Ciclismo `#D02F6B`, Carrera `#E0601E`;
zonas Z1–Z8 `#C6DDF0 #8EBFE3 #E5D77E #F3B95F #EE8A48 #DD5F37 #BF3A2F #8A1C2B`; fases en rampa de grises;
estados por forma (lleno ✓, anillo, anillo punteado, ✕); Inter + Barlow Condensed; radio 24 px; píldoras.

## Lo que falta para cerrar la visión

1. **Pestaña Historial del Expediente** (sin diseñar): semanas pasadas, cumplimiento, carga y RPE, comentarios.
2. **Ajustes del equipo** (sin diseñar): tabla de puntajes ECOs por zona (V12), nº de zonas (V40), plantillas
   publicadas, miembros.
3. **Modelo de datos** de macrociclo, competencias (prioridad A/B/C) y tests, y de las plantillas de semana,
   meso y temporada (V7, V31). Hoy el nivel más alto es el plan de 1–16 semanas.
4. **Plan de implementación por fases** (tareas acotadas para agentes Sonnet), coordinado con multideporte P5/P6.

## Dependencias externas

- **Tabla de puntajes ECOs** del cliente (o captura por equipo, V12). Sin ella se muestra sRPE.
- **Editor manual de resistencia** (V6) reabre D17.
- Vista previa sin usar, opcional borrar: https://claude.ai/artifact/8SghGCVAgcjK77i7y2ueKP (lienzo vacío).
