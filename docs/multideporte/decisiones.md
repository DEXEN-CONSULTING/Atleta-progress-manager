# Multideporte — Registro de decisiones

Una entrada por decisión, la más reciente arriba. Formato: fecha, decisión, motivo y lo que descarta.
Lo que no aparezca aquí sigue abierto (ver [README.md](README.md)). Las preguntas al cliente están en
[aiym.md](aiym.md) §9 y quedan pendientes.

| # | Fecha | Decisión | Motivo | Descarta / Notas |
|---|---|---|---|---|
| 17 | 2026-12-02 | En la fase 1 las sesiones de resistencia se crean y editan con IA (MCP); el editor manual en la web va en la fase 1b | Llegar antes a lo que más interesa (la IA); la web solo muestra, duplica y asigna | Editor manual en la fase 1 |
| 16 | 2026-12-02 | Todo va detrás de un flag nuevo `endurance` (limitado por usuario) | Igual que las demás funciones nuevas; piloto con el cliente | Lanzarlo abierto |
| 15 | 2026-12-02 | Unidades métricas: natación en m y ritmo /100 m; carrera en m/km y min/km; ciclismo en min/km, % FTP o W y rpm | Es lo usual en México y en el sistema del cliente | Millas o yardas |
| 14 | 2026-12-02 | La IA de la fase 1 es la del coach, vía el conector MCP; sin LLM propio | Sin costo de tokens, modelo más capaz y mismas reglas de la API | Asistente interno (por decidir más adelante) |
| 13 | 2026-12-02 | Se reusa `routine` y los planes existentes con una columna `discipline` y contenido `v: 2`; el brick son dos sesiones seguidas el mismo día | Aprovecha asignación, orden del día, calendario, planes y MCP sin modelo paralelo | Tablas nuevas de sesión de resistencia; tipo "brick" |
| 12 | 2026-12-02 | Zonas por atleta, equipo y disciplina, con historial; de 1 a 10 zonas, con plantilla por defecto de 8 | Compatible con el método del cliente (8 zonas) sin imponerlo | Zonas fijas de 5 o 7 |
| 11 | 2026-12-02 | Strava no se usa como fuente de datos reales para el coach | Su contrato de API (nov-2024) solo permite mostrar los datos al propio atleta | Integración con Strava para coaches |
| 10 | 2026-12-02 | Organización y filiales fuera de la fase 1 | El valor principal es la planificación con IA; los equipos actuales bastan para el piloto | — |
| 9 | 2026-12-02 | Alcance de la fase 1: sesiones de resistencia + zonas por atleta + vista simple en la app + herramientas MCP sobre los planes existentes. Temporada o macrociclo en la fase 2 | Llegar rápido al cliente con lo que más le interesó | Macrociclo en la fase 1 |
| 8 | 2026-12-02 | Carga: en la fase 1, volumen (min y km) por zona y disciplina más carga percibida (RPE × duración). ECOs después, cuando tengamos la tabla de puntajes | Se calcula ya, sin datos que no tenemos; ECOs se suma sin rehacer nada | ECOs con puntajes inventados; sin métricas |
| 7 | 2026-12-02 | La prescripción se guarda en **pasos estructurados** y se muestra como texto con la notación habitual en español ([notacion.md](notacion.md)) | No hay un estándar oficial en México; el esqueleto común (reps × distancia o tiempo + zona + descanso o salida) cabe en datos y permite calcular, validar y exportar | Texto libre como AIYM |
| 6 | 2026-12-02 | "Marcar como terminado" pide RPE 1–10 y comentario, ambos opcionales | Da carga subjetiva (como el ECS del cliente) y material para que la IA ajuste; reusa `athlete_session.rpe` | Solo botón; captura manual de datos reales (fase 3 con `.FIT`) |
| 5 | 2026-12-02 | Fuerza, resistencia muscular y circuitos se quedan igual; natación, ciclismo y carrera tienen una vista simple de solo lectura, sin ejecución interactiva | La ejecución real ocurre en el reloj o la alberca; la app solo debe explicar la sesión | Ejecutor con temporizador para resistencia |
| 4 | 2026-12-02 | La prioridad es la planificación de entrenamientos con IA vía MCP | Es lo que más le interesó al cliente y Atleta ya tiene la base (conector y planes) | — |
| 3 | 2026-12-02 | Crecer Atleta en lugar de migrar a Odoo | Odoo es un ERP; no sirve para periodización ni para la app del atleta, y obliga a cambiar de stack | Odoo como base (se podría integrar por API para cobranza) |
| 2 | 2026-12-02 | No guardar en el repositorio las capturas de AIYM; quedan solo en Notion | Contienen datos personales de atletas | El análisis textual vive en `aiym.md` |
| 1 | 2026-12-02 | Documentar la propuesta en `docs/multideporte/` en una rama propia antes de programar | Discutir y cerrar el diseño primero | — |
