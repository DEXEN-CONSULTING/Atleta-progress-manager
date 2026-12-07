import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  chunkOf, chunkRange, crumbs, formatMinutes, dayAriaLabel, effectiveAthlete, extendWindow, mergeSeasons, mesoBlock, orderDaySessions, rangeMove, rangeRemove, ringFractions, siblingAthlete,
  slideDir, stepStateIn, weekFromIndex, weekIndex, windowFor, windowWeeks, blockSegments, roundPct,
  arcPath, bandOf, complianceTone, daySummary, parseZoomState, ringSegments, segmentFill, sessionStats, siblingDay, siblingMeso, siblingWeek, stepState,
  timelineBands, timelineBars, timelineRange, topFlag, weekCompliance, weekRange, weekSeasonInfo, withLevel, zoomQuery,
  type TimelineWeek, type ZoomSeason, type ZoomSession,
} from "../src/app/(app)/teams/[teamId]/coach/calendario/zoom-logic"

import { addDays as addDaysStr } from "../src/lib/week"

const TODAY = "2026-12-03" // jueves
const season = (o: Partial<ZoomSeason> = {}): ZoomSeason => ({
  id: "se1", name: "2027", startDate: "2026-12-01", endDate: "2027-03-31", status: "active",
  phases: [{ id: "p1", kind: "base", startDate: "2026-12-01", endDate: "2026-12-31" }],
  events: [], mesocycles: [{ assignmentId: "m1", planId: "pl1", name: "Base 1", startDate: "2026-12-07", endDate: "2027-01-03", phase: "base" }], ...o,
})
let n = 0
const s = (o: Partial<ZoomSession>): ZoomSession => ({
  id: `s${++n}`, date: "2026-12-01", scheduledTime: null, discipline: "strength", routineId: "r", routineName: "Fuerza", category: "training", kind: "main",
  position: 0, status: "pending", athleteCount: 1, rpe: null, partial: false, hasComment: false, durationMinutes: null, ...o,
})
const get = (q: string) => (k: string) => new URLSearchParams(q).get(k)

describe("estado en la URL del zoom", () => {
  it("por defecto: semana de hoy, nivel semana, sin atleta", () => {
    assert.deepEqual(parseZoomState(get(""), TODAY), { athleteId: null, level: "semana", week: "2026-11-30", day: null })
    assert.equal(zoomQuery(parseZoomState(get(""), TODAY), TODAY), "")
  })
  it("normaliza la semana a lunes; un día de la semana fuerza el nivel día; nivel=dia sin día baja a semana", () => {
    assert.deepEqual(parseZoomState(get("atleta=a1&semana=2026-12-09&dia=2026-12-10"), TODAY), { athleteId: "a1", level: "dia", week: "2026-12-07", day: "2026-12-10" })
    assert.equal(parseZoomState(get("nivel=dia"), TODAY).level, "semana")
    assert.equal(parseZoomState(get("semana=2026-12-09&dia=2026-12-20"), TODAY).day, null)
    assert.deepEqual(parseZoomState(get("nivel=meso&dia=2026-12-01"), TODAY), { athleteId: null, level: "meso", week: "2026-11-30", day: null })
    assert.equal(parseZoomState(get("semana=basura&dia=2026-02-31"), TODAY).week, "2026-11-30")
  })
  it("zoomQuery es reversible y omite lo que es por defecto", () => {
    for (const st of [
      { athleteId: "a1", level: "dia" as const, week: "2026-12-07", day: "2026-12-08" },
      { athleteId: "a1", level: "meso" as const, week: "2026-12-14", day: null },
      { athleteId: null, level: "semana" as const, week: "2026-11-23", day: null },
    ]) assert.deepEqual(parseZoomState(get(zoomQuery(st, TODAY).slice(1)), TODAY), st)
    assert.equal(zoomQuery({ athleteId: "a1", level: "semana", week: "2026-11-30", day: null }, TODAY), "?atleta=a1")
  })
  it("withLevel: al bajar a día elige hoy si cae en la semana, si no el lunes", () => {
    const st = { athleteId: "a1", level: "semana" as const, week: "2026-11-30", day: null }
    assert.equal(withLevel(st, "dia", TODAY).day, TODAY)
    assert.equal(withLevel({ ...st, week: "2026-12-07" }, "dia", TODAY).day, "2026-12-07")
    assert.equal(withLevel({ ...st, level: "dia", day: TODAY }, "semana", TODAY).day, null)
  })
})

describe("semanas y vecinos", () => {
  it("weekRange y timelineRange", () => {
    assert.deepEqual(weekRange("2026-11-25", "2026-12-09"), ["2026-11-23", "2026-11-30", "2026-12-07"])
    assert.deepEqual(timelineRange("2026-12-02", 2, 1), { from: "2026-11-16", to: "2026-12-13" })
  })
  it("día vecino cruza el límite de semana", () => {
    assert.deepEqual(siblingDay("2026-12-06", 1), { day: "2026-12-07", week: "2026-12-07" })
    assert.deepEqual(siblingDay("2026-12-07", -1), { day: "2026-12-06", week: "2026-11-30" })
    assert.equal(siblingWeek("2026-11-30", -1), "2026-11-23")
  })
  it("stepState según el nivel", () => {
    const st = { athleteId: "a", level: "dia" as const, week: "2026-11-30", day: "2026-12-06" }
    assert.deepEqual(stepState(st, 1), { ...st, week: "2026-12-07", day: "2026-12-07" })
    assert.equal(stepState({ ...st, level: "semana", day: null }, -1).week, "2026-11-23")
  })
})

describe("resumen del día", () => {
  it("tono: hecho, aviso (no hecha, saltada o a medias) y neutro (futuro, vacío, pendiente de hoy)", () => {
    const done = [s({ status: "completed", rpe: 6 }), s({ status: "completed", rpe: 8, hasComment: true, durationMinutes: 45 })]
    assert.deepEqual(daySummary(done, "2026-12-01", TODAY), { count: 2, done: 2, tone: "done", rpe: 8, hasComment: true, minutes: 45, past: true, today: false })
    assert.equal(daySummary([s({ status: "completed" }), s({ status: "missed" })], "2026-12-01", TODAY).tone, "warn")
    assert.equal(daySummary([s({ date: TODAY, status: "pending", partial: true })], TODAY, TODAY).tone, "warn")
    assert.equal(daySummary([s({ date: TODAY, status: "pending" })], TODAY, TODAY).tone, "neutral")
    assert.equal(daySummary([s({ date: "2026-12-05" })], "2026-12-05", TODAY).tone, "neutral")
    assert.equal(daySummary([], "2026-12-01", TODAY).tone, "neutral")
  })
})

describe("anillo", () => {
  it("un segmento por sesión con color de la disciplina y relleno por estado", () => {
    const segs = ringSegments([s({ discipline: "run", status: "completed" }), s({ discipline: "swim", partial: true }), s({ status: "skipped" }), s({ status: "missed" })], 20, 4)
    assert.deepEqual(segs.map((x) => x.fill), ["done", "partial", "skipped", "missed"])
    assert.deepEqual(segs.map((x) => x.filled), [1, 0.5, 0, 0])
    assert.equal(segs.length, 4)
    assert.ok(segs.every((x) => x.end > x.start && !x.full))
    assert.notEqual(segs[0]!.color, segs[1]!.color)
  })
  it("una sola sesión: círculo completo; ninguna: sin segmentos", () => {
    const [one] = ringSegments([s({})], 20, 4)
    assert.equal(one!.full, true)
    assert.ok(Math.abs(one!.end - one!.start - 2 * Math.PI) < 1e-9)
    assert.deepEqual(ringSegments([], 20, 4), [])
  })
  it("segmentFill y arcPath", () => {
    assert.equal(segmentFill({ status: "missed", partial: true }), "partial")
    assert.equal(segmentFill({ status: "completed", partial: false }), "done")
    assert.match(arcPath(10, 10, 5, -Math.PI / 2, 0), /^M 10\.00 5\.00 A 5\.00 5\.00 0 0 1 15\.00 10\.00$/)
  })
})

describe("cumplimiento y volumen", () => {
  it("sessionStats: exigibles, a medias cuentan la mitad, hoy pendiente no cuenta", () => {
    const st = sessionStats([
      s({ status: "completed", durationMinutes: 60, rpe: 7, hasComment: true }),
      s({ status: "missed", partial: true, durationMinutes: 40 }),
      s({ date: TODAY, status: "pending", durationMinutes: 30 }),
      s({ date: "2026-12-05", status: "pending", durationMinutes: 30 }),
      s({ status: "skipped" }),
    ], TODAY)
    assert.deepEqual(st, { planned: 5, due: 3, pct: 50, plannedMinutes: 160, doneMinutes: 80, rpe: 7, comments: 1 })
    assert.equal(sessionStats([], TODAY).pct, null)
  })
  it("weekCompliance, tono y barras", () => {
    assert.equal(weekCompliance({ completed: 2, due: 3 }), 67)
    assert.equal(weekCompliance({ completed: 0, due: 0 }), null)
    assert.deepEqual([complianceTone(90), complianceTone(60), complianceTone(10), complianceTone(null)], ["good", "mid", "low", "none"])
    const w = (o: Partial<TimelineWeek>): TimelineWeek => ({ weekStart: "2026-11-30", planned: 4, completed: 2, skipped: 0, missed: 0, pending: 2, due: 2, compliancePct: 100, plannedMinutes: null, doneMinutes: null, commentsCount: 0, rpeMean: null, ...o })
    assert.deepEqual(timelineBars([w({ plannedMinutes: 200, doneMinutes: 100 }), w({ plannedMinutes: 100, doneMinutes: 100 })]).map((b) => [b.planned, b.done]), [[1, 0.5], [0.5, 0.5]])
    assert.deepEqual(timelineBars([w({})]).map((b) => [b.planned, b.done]), [[1, 0.5]]) // sin minutos: por conteo
  })
})

describe("temporadas → semanas", () => {
  const season: ZoomSeason = {
    id: "se1", name: "2027", startDate: "2026-12-01", endDate: "2027-03-31", status: "active",
    phases: [{ id: "p1", kind: "base", startDate: "2026-12-01", endDate: "2026-12-31" }, { id: "p2", kind: "build", startDate: "2027-01-01", endDate: "2027-03-31" }],
    events: [{ eventId: "e1", name: "70.3", eventDate: "2027-03-28", modality: "triathlon", priority: "A" }, { eventId: "e2", name: "10K", eventDate: "2027-03-27", modality: "run", priority: "C" }],
    mesocycles: [{ assignmentId: "m1", planId: "pl1", name: "Base 1", startDate: "2026-12-07", endDate: "2027-01-03", phase: "base" }],
  }
  it("semana fuera de toda temporada: todo vacío", () => {
    assert.deepEqual(weekSeasonInfo("2026-10-05", [season]), { seasonId: null, seasonName: null, phase: null, mesocycle: null, flags: [] })
    assert.equal(weekSeasonInfo("2026-12-07", []).seasonId, null)
  })
  it("fase, mesociclo y banderas de una semana dentro de la temporada", () => {
    const w = weekSeasonInfo("2026-12-07", [season])
    assert.deepEqual([w.seasonId, w.phase, w.mesocycle?.name, w.flags.length], ["se1", "base", "Base 1", 0])
    const last = weekSeasonInfo("2027-03-22", [season])
    assert.deepEqual(last.flags.map((f) => f.priority), ["C", "A"])
    assert.equal(topFlag(last.flags)?.name, "70.3")
    assert.equal(topFlag([]), null)
  })
  it("fase con más días gana en la semana que cruza el cambio", () => {
    assert.equal(weekSeasonInfo("2026-12-28", [season]).phase, "base") // 4 días de dic, 3 de ene
    assert.equal(weekSeasonInfo("2027-01-04", [season]).phase, "build")
  })
  it("bandas: semanas sueltas, mesociclo y fase sin mesociclo, contiguas y sin fusionar distintas", () => {
    const weeks = weekRange("2026-11-23", "2027-01-11")
    const bands = timelineBands(weeks, [season])
    assert.deepEqual(bands.map((b) => [b.key, b.span]), [[null, 1], ["p:base", 1], ["m:m1", 4], ["p:build", 2]])
    assert.equal(bands[0]!.key, null)
    assert.equal(bands.find((b) => b.key === "m:m1")?.span, 4)
    assert.equal(bands.reduce((a, b) => a + b.span, 0), weeks.length)
    assert.equal(bandOf("2026-12-14", bands)?.label, "Base 1")
    assert.equal(bandOf("2026-11-23", bands)?.key, null)
  })
  it("mesociclo vecino", () => {
    const two: ZoomSeason = { ...season, mesocycles: [...season.mesocycles, { assignmentId: "m2", planId: "pl2", name: "Base 2", startDate: "2027-01-04", endDate: "2027-01-31", phase: "build" }] }
    const bands = timelineBands(weekRange("2026-11-23", "2027-02-01"), [two])
    assert.equal(siblingMeso("2026-12-14", bands, 1), "2027-01-04")
    assert.equal(siblingMeso("2026-12-14", bands, -1), null)
    assert.equal(siblingMeso("2026-11-23", bands, 1), "2026-12-07") // desde una semana suelta: el más cercano
    assert.equal(stepState({ athleteId: "a", level: "meso", week: "2026-12-14", day: null }, 1, bands).week, "2027-01-04")
  })
})

describe("ventana de la línea de tiempo", () => {
  it("índices de semana y bloques alineados", () => {
    assert.equal(weekIndex(weekFromIndex(2900)), 2900)
    assert.equal(weekIndex("2026-12-07") - weekIndex("2026-11-30"), 1)
    const c = chunkOf("2026-11-30")
    const r = chunkRange(c)
    assert.ok(r.from <= "2026-11-30" && "2026-11-30" <= r.to)
    assert.equal(chunkRange(c + 1).from, addDaysStr(r.to, 1))
  })
  it("windowFor conserva, amplía o reinicia; extendWindow respeta el máximo", () => {
    const c = chunkOf("2026-11-30")
    const w = windowFor(null, "2026-11-30")
    assert.deepEqual(w, { lo: c - 1, hi: c + 1 })
    assert.equal(windowFor(w, "2026-11-30"), w)
    assert.deepEqual(windowFor(w, chunkRange(c + 2).from), { lo: c - 1, hi: c + 3 })
    assert.deepEqual(windowFor(w, "2030-01-07"), { lo: chunkOf("2030-01-07") - 1, hi: chunkOf("2030-01-07") + 1 })
    assert.deepEqual(extendWindow(w, -1), { lo: c - 2, hi: c + 1 })
    assert.equal(windowWeeks(w).length, 78)
    let big = w
    for (let i = 0; i < 20; i++) big = extendWindow(big, 1)
    assert.equal(big.hi - big.lo + 1, 8)
  })
  it("mergeSeasons no repite", () => {
    const a = season()
    assert.equal(mergeSeasons([[a], [{ ...a, name: "otra" }]]).length, 1)
    assert.equal(mergeSeasons([[a], [{ ...a, id: "x" }]])[0]!.name, a.name)
  })
})

describe("bloque del nivel meso y ruta", () => {
  it("dentro de un mesociclo: sus semanas y ruta por número", () => {
    const seasons = [season()]
    const b = mesoBlock("2026-12-14", seasons)
    assert.equal(b.loose, false)
    assert.deepEqual(b.weeks, ["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"])
    assert.equal(b.label, "Base 1")
    const st = { athleteId: null, level: "dia" as const, week: "2026-12-14", day: "2026-12-17" }
    assert.deepEqual(crumbs(st, seasons).map((c) => c.label), ["Base 1", "Semana 2", "Jue 17"])
    assert.deepEqual(crumbs({ ...st, level: "meso", day: null }, seasons).map((c) => c.current), [true])
  })
  it("fuera de temporada: bloque suelto de 4 semanas, estable y con vecinos", () => {
    const b = mesoBlock("2027-03-01", [])
    assert.equal(b.label, "Sin temporada")
    assert.equal(b.weeks.length, 4)
    assert.ok(b.weeks.includes("2027-03-01"))
    for (const w of b.weeks) assert.equal(mesoBlock(w, []).key, b.key)
    const st = { athleteId: null, level: "meso" as const, week: "2027-03-01", day: null }
    const next = stepStateIn(st, 1, [])
    assert.equal(next.week, addDaysStr(b.weeks[3]!, 7))
    assert.equal(stepStateIn(next, -1, []).week, b.weeks[0])
    assert.equal(crumbs({ ...st, level: "semana" }, []).at(-1)!.label, "1 – 7 mar")
  })
  it("mesociclo largo se recorta a 12 semanas alrededor de la seleccionada", () => {
    const long = season({ startDate: "2026-01-01", endDate: "2026-12-31", mesocycles: [{ assignmentId: "L", planId: "p", name: "Largo", startDate: "2026-01-05", endDate: "2026-12-27", phase: null }], phases: [] })
    const b = mesoBlock("2026-06-15", [long])
    assert.equal(b.weeks.length, 12)
    assert.ok(b.weeks.includes("2026-06-15"))
  })
})

describe("movimiento y atletas", () => {
  it("slideDir: acercar o avanzar = 1; alejar o retroceder = -1", () => {
    const a = { athleteId: null, level: "semana" as const, week: "2026-11-30", day: null }
    assert.equal(slideDir(null, a), 1)
    assert.equal(slideDir(a, { ...a, level: "dia", day: "2026-12-01" }), 1)
    assert.equal(slideDir({ ...a, level: "dia", day: "2026-12-01" }, a), -1)
    assert.equal(slideDir(a, { ...a, week: "2026-12-07" }), 1)
    assert.equal(slideDir(a, { ...a, week: "2026-11-23" }), -1)
  })
  it("siblingAthlete da la vuelta; effectiveAthlete cae al primero", () => {
    const list = [{ athleteId: "a", name: "A" }, { athleteId: "b", name: "B" }, { athleteId: "c", name: "C" }]
    assert.equal(siblingAthlete(list, "c", 1), "a")
    assert.equal(siblingAthlete(list, "a", -1), "c")
    assert.equal(siblingAthlete(list.slice(0, 1), "a", 1), null)
    assert.equal(effectiveAthlete(list, "zzz"), "a")
    assert.equal(effectiveAthlete(list, "b"), "b")
    assert.equal(effectiveAthlete([], null), null)
  })
})

describe("anillo, orden y etiquetas del día", () => {
  it("ringFractions: minutos si hay, si no conteo", () => {
    assert.deepEqual(ringFractions({ pct: 50, plannedMinutes: 200, doneMinutes: 100, planned: 4, completed: 1 }), { outer: 0.5, inner: 0.5 })
    assert.deepEqual(ringFractions({ pct: null, plannedMinutes: null, doneMinutes: null, planned: 4, completed: 1 }), { outer: 0, inner: 0.25 })
    assert.deepEqual(ringFractions({ pct: 100, plannedMinutes: 60, doneMinutes: 90, planned: 1, completed: 1 }), { outer: 1, inner: 1 })
  })
  it("orderDaySessions: calentamiento → principal → recuperación", () => {
    const list = [s({ kind: "recovery", position: 0 }), s({ kind: "main", position: 1 }), s({ kind: "warmup", position: 2 }), s({ kind: null, position: 0, scheduledTime: "08:00" })]
    assert.deepEqual(orderDaySessions(list).map((x) => x.kind), ["warmup", null, "main", "recovery"])
  })
  it("formatMinutes", () => {
    assert.deepEqual([80, 45, 120, 0, 59.6].map(formatMinutes), ["1 h 20 min", "45 min", "2 h", "", "1 h"])
  })
  it("dayAriaLabel", () => {
    assert.equal(dayAriaLabel("2026-12-08", [], TODAY), "martes 8 dic. Sin entrenamientos, agregar")
    const l = dayAriaLabel(TODAY, [s({ date: TODAY, status: "completed", rpe: 7, hasComment: true }), s({ date: TODAY, partial: true })], TODAY)
    assert.equal(l, "jueves 3 dic, hoy. 2 entrenamientos: 1 hecha, 1 a medias. RPE 7. Con comentario")
  })
  it("rangeMove / rangeRemove", () => {
    const a = s({ id: "m1", date: "2026-12-01", position: 0 })
    const data = { from: "2026-11-30", to: "2026-12-06", today: TODAY, sessions: [a, s({ id: "m2", date: "2026-12-05", position: 0 })] }
    const moved = rangeMove(data, data.sessions, "m1", "2026-12-05", "09:00")
    assert.deepEqual(moved.sessions.map((x) => [x.id, x.date, x.position, x.scheduledTime]), [["m2", "2026-12-05", 0, null], ["m1", "2026-12-05", 1, "09:00"]])
    assert.equal(moved.sessions[1]!.status, "pending")
    assert.equal(rangeMove(data, data.sessions, "m1", "2026-12-20", undefined).sessions.length, 1)
    assert.equal(rangeMove(data, data.sessions, "m1", "2026-12-05", undefined).sessions[1]!.scheduledTime, null)
    assert.equal(rangeMove(data, data.sessions, "m1", "2026-12-02", undefined).sessions[0]!.status, "missed")
    assert.equal(rangeRemove(data, "m2").sessions.length, 1)
  })
})

describe("porcentajes y tramos del bloque", () => {
  it("roundPct quita decimales", () => {
    assert.equal(roundPct(85.7), 86)
    assert.equal(roundPct(85.4), 85)
    assert.equal(roundPct(null), null)
    assert.equal(roundPct(undefined), null)
  })
  it("blockSegments marca dónde empieza un tramo nuevo", () => {
    const seasons = [season({
      phases: [{ id: "p1", kind: "base", startDate: "2026-12-01", endDate: "2026-12-20" }, { id: "p2", kind: "build", startDate: "2026-12-21", endDate: "2027-03-31" }],
      mesocycles: [],
    })]
    const segs = blockSegments(["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"], seasons)
    assert.deepEqual(segs.map((x) => x.starts), [false, false, true, false])
    assert.deepEqual(segs.map((x) => x.label), ["Base", "Base", "Construcción", "Construcción"])
  })
  it("un solo tramo: sin fronteras", () => {
    const segs = blockSegments(["2026-12-07", "2026-12-14"], [season()])
    assert.ok(segs.every((x) => !x.starts))
    assert.equal(segs[0]!.label, "Base 1 · Base")
    assert.deepEqual(blockSegments(["2030-01-07", "2030-01-14"], []).map((x) => x.label), ["Sin temporada", "Sin temporada"])
  })
})
