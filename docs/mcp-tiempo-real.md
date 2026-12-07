# Reflejo casi en vivo de cambios del conector MCP

> **Fecha:** 2026-12-07 · **Estado:** opción 1 implementada.

Objetivo: que lo que un agente (p. ej. un bot de WhatsApp/Claude vía `/mcp`) cambie se vea en el calendario del equipo o del atleta lo antes posible. Las herramientas MCP llaman a los mismos routers tRPC (`sessions.*`, `plans.*`), así que cualquier opción cubre web y MCP por igual. No existe bot de WhatsApp en este repositorio (solo el bot de administración de Telegram).

| Opción | Qué es | Esfuerzo | Riesgo |
|---|---|---|---|
| 1. Sondeo (hecha) | `sessions.teamVersion` (conteo + hash de fechas/estados) consultado cada 4 s con la pestaña visible; si cambia, se invalidan `teamRange`/`athleteRange`/`athleteTimeline` y lo nuevo pulsa con un halo + aviso "N cambios nuevos" | ~1 día | Bajo; retraso hasta ~4 s |
| 2. SSE + bus de eventos en proceso | Emitir eventos desde la capa de mutación (con `source: mcp\|web`, actor y resumen) y empujarlos por `GET /events/team/:teamId`; permite avisos como "Claude asignó 'Fuerza A' a Ana (mar 9)" | 2–3 días | Solo con una instancia de API (hoy es el caso); conexiones largas a través del proxy |
| 3. Postgres LISTEN/NOTIFY | Opción 2 para varias réplicas | +1 día | Conexión dedicada; payload ≤ 8 kB |

Siguiente paso sugerido si el efecto gusta o el retraso molesta: opción 2, sin cambiar la UI (el hook `useLiveCalendar` deja de sondear y escucha eventos).
