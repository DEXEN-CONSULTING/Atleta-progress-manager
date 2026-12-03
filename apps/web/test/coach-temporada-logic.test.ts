import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  addDays, anchorEvent, barSpan, buildLanes, dayFraction, daysBetween, loadBars, loadSummary, markFraction, monthBlocks, monthTicks, nextEvent, phaseInkIsLight,
  phaseOn, phaseSpans, pickSeason, seasonHistoryRange, sortByPriority, spanOf, teamAxis, teamEventMarks, testMarks, timeAxis, weeksUntil,
  type SeasonDetail, type SeasonEvent, type SeasonPhase, type SeasonSummary, type SeasonTest, type TeamEventRow,
} from "../src/app/(app)/teams/[teamId]/coach/temporada/logic"
import type { AthleteHistory, HistoryPeriod } from "../src/app/(app)/teams/[teamId]/coach/atletas/[athleteId]/tabs/historial-logic"

const ev = (o: Partial<SeasonEvent>): SeasonEvent => ({ eventId: "e", priority: "B", name: "Carrera", eventDate: "2027-03-14", modality: "run", distanceLabel: "10k", location: null, notes: null, ...o })
const ph = (kind: SeasonPhase["kind"], startDate: string, endDate: string): SeasonPhase => ({ id: `${kind}-${startDate}`, seasonId: "s", kind, startDate, endDate })
const test = (o: Partial<SeasonTest>): SeasonTest => ({ id: "t", seasonId: "s", discipline: "bike", kind: "ftp", testDate: "2027-01-10", status: "planned", ...o })
const sum = (o: Partial<SeasonSummary>): SeasonSummary => ({ id: "s", teamId: "t", athleteId: "a", name: "T", startDate: "2026-09-01", endDate: "2027-07-31", status: "active", ...o })
const detail = (o: Partial<SeasonDetail>): SeasonDetail => ({ ...sum({}), phases: [], events: [], tests: [], ...o })

describe("temporada · eje de tiempo", () => {
  const axis = timeAxis("2027-01-01", "2027-01-10") // 10 días
  it("días y fechas", () => {
    assert.equal(daysBetween("2027-01-01", "2027-01-11"), 10)
    assert.equal(addDays("2026-12-31", 1), "2027-01-01")
    assert.equal(axis.days, 10)
  })
  it("fracciones recortadas al eje", () => {
    assert.equal(dayFraction("2027-01-06", axis), 0.5)
    assert.equal(dayFraction("2026-12-01", axis), 0)
    assert.equal(dayFraction("2027-02-01", axis), 1)
  })
  it("marca centrada en el día y fuera del eje = null", () => {
    assert.equal(markFraction("2027-01-01", axis), 0.05)
    assert.equal(markFraction("2027-01-10", axis), 0.95)
    assert.equal(markFraction("2027-01-11", axis), null)
    assert.equal(markFraction("2026-12-31", axis), null)
  })
  it("tramo inclusivo, recorte y fuera", () => {
    assert.deepEqual(spanOf("2027-01-01", "2027-01-05", axis), { left: 0, width: 0.5 })
    assert.deepEqual(spanOf("2026-12-20", "2027-01-02", axis), { left: 0, width: 0.2 })
    const tail = spanOf("2027-01-09", "2027-02-01", axis)!
    assert.equal(tail.left, 0.8)
    assert.ok(Math.abs(tail.width - 0.2) < 1e-9)
    assert.equal(spanOf("2027-02-01", "2027-02-05", axis), null)
    assert.equal(spanOf("2026-12-01", "2026-12-31", axis), null)
  })
  it("marcas de mes: inicio del eje y cada día 1", () => {
    const t = monthTicks(timeAxis("2026-12-15", "2027-02-10"))
    assert.deepEqual(t.map((x) => x.date), ["2026-12-15", "2027-01-01", "2027-02-01"])
    assert.equal(t[1]!.label, "ene 27")
    assert.equal(t[2]!.label, "feb")
  })
  it("semanas hasta una fecha", () => {
    assert.equal(weeksUntil("2026-12-10", "2026-12-03"), 1)
    assert.equal(weeksUntil("2026-12-11", "2026-12-03"), 2)
    assert.equal(weeksUntil("2026-12-03", "2026-12-03"), 0)
    assert.equal(weeksUntil("2026-12-02", "2026-12-03"), null)
  })
})

describe("temporada · fases, eventos y tests", () => {
  const axis = timeAxis("2026-09-01", "2026-09-30") // 30 días
  it("fases ordenadas y recortadas; las de fuera se descartan", () => {
    const spans = phaseSpans([ph("build", "2026-09-16", "2026-10-31"), ph("base", "2026-08-01", "2026-09-15"), ph("transition", "2026-07-01", "2026-07-31")], axis)
    assert.deepEqual(spans.map((s) => s.kind), ["base", "build"])
    assert.equal(spans[0]!.left, 0)
    assert.equal(spans[0]!.width, 0.5)
    assert.equal(spans[1]!.left, 0.5)
  })
  it("fase de una fecha", () => {
    const phases = [ph("base", "2026-09-01", "2026-09-15"), ph("build", "2026-09-16", "2026-09-30")]
    assert.equal(phaseOn(phases, "2026-09-15")?.kind, "base")
    assert.equal(phaseOn(phases, "2026-09-16")?.kind, "build")
    assert.equal(phaseOn(phases, "2026-10-01"), null)
  })
  it("rampa: solo las fases oscuras llevan rótulo claro", () => {
    assert.equal(phaseInkIsLight("base"), false)
    assert.equal(phaseInkIsLight("competition"), true)
  })
  it("orden por prioridad A, B, C y luego fecha", () => {
    const sorted = sortByPriority([
      ev({ eventId: "c", priority: "C", eventDate: "2027-01-01" }),
      ev({ eventId: "b2", priority: "B", eventDate: "2027-05-01" }),
      ev({ eventId: "a", priority: "A", eventDate: "2027-09-01" }),
      ev({ eventId: "b1", priority: "B", eventDate: "2027-02-01" }),
    ])
    assert.deepEqual(sorted.map((e) => e.eventId), ["a", "b1", "b2", "c"])
  })
  it("anclaje A y próxima competencia", () => {
    const events = [ev({ eventId: "x", eventDate: "2026-11-01" }), ev({ eventId: "a", priority: "A", eventDate: "2027-03-01" }), ev({ eventId: "y", eventDate: "2026-12-10" })]
    assert.equal(anchorEvent(events)?.eventId, "a")
    assert.equal(anchorEvent([ev({})]), null)
    assert.equal(nextEvent(events, "2026-12-03")?.eventId, "y")
    assert.equal(nextEvent(events, "2027-04-01"), null)
  })
  it("tests como marcas: sin cancelados ni fuera del eje", () => {
    const marks = testMarks([test({ id: "1", testDate: "2026-09-10" }), test({ id: "2", testDate: "2026-09-12", status: "cancelled" }), test({ id: "3", testDate: "2026-10-12" })], axis)
    assert.deepEqual(marks.map((m) => m.id), ["1"])
  })
  it("elige la temporada: activa vigente, activa más reciente, borrador", () => {
    const list = [
      sum({ id: "old", startDate: "2025-09-01", endDate: "2026-07-31" }),
      sum({ id: "cur", startDate: "2026-09-01", endDate: "2027-07-31" }),
      sum({ id: "d", status: "draft", startDate: "2027-09-01", endDate: "2028-07-31" }),
      sum({ id: "arc", status: "archived" }),
    ]
    assert.equal(pickSeason(list, "2026-12-03")?.id, "cur")
    assert.equal(pickSeason(list, "2028-01-01")?.id, "cur")
    assert.equal(pickSeason([list[2]!, list[3]!], "2026-12-03")?.id, "d")
    assert.equal(pickSeason([list[3]!], "2026-12-03"), null)
    assert.equal(pickSeason([], "2026-12-03"), null)
  })
})

const per = (from: string, to: string, o: Partial<HistoryPeriod> = {}): HistoryPeriod => ({
  from, to, current: false,
  sessions: { planned: 3, completed: 0, skipped: 0, pending: 0, overdue: 0 }, compliancePct: null,
  load: { method: "eco", planned: 100, completed: 80, estimated: false }, minutes: { planned: 300, completed: 240 },
  rpe: { count: 0, mean: null }, disciplines: [], sessionList: [], ...o,
})
const hist = (periods: HistoryPeriod[], granularity: "week" | "month" = "week"): AthleteHistory => ({ from: periods[0]!.from, to: periods.at(-1)!.to, today: "2026-12-03", granularity, periods })

describe("temporada · carga semanal programada vs hecha", () => {
  it("rango del historial: la temporada, con tope de 365 días", () => {
    assert.deepEqual(seasonHistoryRange({ startDate: "2026-09-01", endDate: "2027-01-31" }), { from: "2026-09-01", to: "2027-01-31" })
    const long = seasonHistoryRange({ startDate: "2026-09-01", endDate: "2027-09-15" })
    assert.ok(daysBetween(long.from, long.to) <= 365)
  })
  it("barras semanales en ECOs; futuras sin hecho", () => {
    const { bars, metric } = loadBars(hist([
      per("2026-11-23", "2026-11-29"),
      per("2026-11-30", "2026-12-06", { current: true, load: { method: "eco", planned: 120, completed: 40, estimated: false } }),
      per("2026-12-07", "2026-12-13", { load: { method: "eco", planned: 90, completed: null, estimated: false } }),
    ]))
    assert.equal(metric, "eco")
    assert.deepEqual(bars.map((b) => [b.planned, b.done, b.future, b.current]), [[100, 80, false, false], [120, 40, false, true], [90, 0, true, false]])
  })
  it("sin ECOs usa minutos", () => {
    const { bars, metric } = loadBars(hist([per("2026-11-23", "2026-11-29", { load: { method: "srpe", planned: null, completed: null, estimated: false } })]))
    assert.equal(metric, "minutes")
    assert.equal(bars[0]!.planned, 300)
  })
  it("periodos mensuales: promedio por semana con totales intactos", () => {
    const { bars } = loadBars(hist([per("2026-09-01", "2026-09-28", { load: { method: "eco", planned: 400, completed: 300, estimated: false } })], "month"))
    assert.equal(bars[0]!.weeks, 4)
    assert.equal(bars[0]!.planned, 100)
    assert.equal(bars[0]!.doneTotal, 300)
  })
  it("resumen: solo periodos terminados; null sin programado", () => {
    const { bars } = loadBars(hist([
      per("2026-11-16", "2026-11-22", { load: { method: "eco", planned: 100, completed: 50, estimated: false } }),
      per("2026-11-23", "2026-11-29", { load: { method: "eco", planned: 100, completed: 100, estimated: false } }),
      per("2026-11-30", "2026-12-06", { current: true }),
    ]))
    assert.deepEqual(loadSummary(bars), { planned: 200, done: 150, pct: 75 })
    assert.deepEqual(loadSummary([]), { planned: 0, done: 0, pct: null })
  })
  it("posición de una barra en el eje", () => {
    const axis = timeAxis("2026-11-23", "2026-12-06")
    const { bars } = loadBars(hist([per("2026-11-30", "2026-12-06")]))
    assert.deepEqual(barSpan(bars[0]!, axis), { left: 0.5, width: 0.5 })
  })
})

describe("temporada · equipo y vertical", () => {
  it("eje del equipo = unión de las temporadas", () => {
    const a = teamAxis([sum({ startDate: "2026-09-01", endDate: "2027-06-30" }), sum({ startDate: "2026-10-01", endDate: "2027-08-31" })])!
    assert.equal(a.from, "2026-09-01")
    assert.equal(a.to, "2027-08-31")
    assert.equal(teamAxis([]), null)
  })
  it("carriles ordenados por la A más cercana, luego nombre; sin A al final", () => {
    const axis = timeAxis("2026-09-01", "2027-07-31")
    const mk = (id: string, athleteId: string, events: SeasonEvent[]) => detail({ id, athleteId, events, phases: [ph("base", "2026-09-01", "2026-12-31")] })
    const lanes = buildLanes(
      [mk("1", "z", []), mk("2", "b", [ev({ priority: "A", eventDate: "2027-05-01" })]), mk("3", "c", [ev({ priority: "A", eventDate: "2027-03-01" })]), mk("4", "a", [])],
      { a: "Ana", b: "Beto", c: "Carla", z: "Zoe" }, axis, "2026-12-03",
    )
    assert.deepEqual(lanes.map((l) => l.name), ["Carla", "Beto", "Ana", "Zoe"])
    assert.equal(lanes[0]!.current?.kind, "base")
    assert.equal(lanes[0]!.weeksToAnchor, 13)
  })
  it("fila de competencias: cuenta solo atletas de temporadas activas", () => {
    const axis = timeAxis("2026-09-01", "2027-07-31")
    const row = (o: Partial<TeamEventRow>): TeamEventRow => ({ id: "e", name: "Carrera", eventDate: "2027-03-14", modality: "run", distanceLabel: "10k", location: null, athleteCount: 0, athletes: [], ...o })
    const marks = teamEventMarks([
      row({ id: "2", eventDate: "2027-05-01", athletes: [{ seasonId: "s1", athleteId: "a", priority: "B" }] }),
      row({ id: "1", eventDate: "2027-03-14", athletes: [{ seasonId: "s1", athleteId: "a", priority: "A" }, { seasonId: "arch", athleteId: "b", priority: "A" }] }),
      row({ id: "3", eventDate: "2028-01-01" }),
    ], axis, new Set(["s1"]))
    assert.deepEqual(marks.map((m) => [m.id, m.count, m.hasA]), [["1", 1, true], ["2", 1, false]])
  })
  it("vertical: un bloque por mes con fases recortadas, eventos, tests y carga", () => {
    const season = detail({
      startDate: "2026-11-15",
      endDate: "2027-01-20",
      phases: [ph("base", "2026-11-15", "2026-12-20"), ph("build", "2026-12-21", "2027-01-20")],
      events: [ev({ eventId: "c", priority: "C", eventDate: "2026-12-05" }), ev({ eventId: "a", priority: "A", eventDate: "2026-12-28" })],
      tests: [test({ testDate: "2027-01-10" }), test({ id: "x", testDate: "2026-12-02", status: "cancelled" })],
    })
    const { bars } = loadBars(hist([per("2026-11-30", "2026-12-06"), per("2026-12-07", "2026-12-13")]))
    const months = monthBlocks(season, bars, "2026-12-03")
    assert.deepEqual(months.map((m) => m.key), ["2026-11", "2026-12", "2027-01"])
    assert.equal(months[0]!.from, "2026-11-15")
    assert.equal(months[1]!.current, true)
    assert.deepEqual(months[1]!.phases.map((p) => [p.kind, p.start, p.end]), [["base", "2026-12-01", "2026-12-20"], ["build", "2026-12-21", "2026-12-31"]])
    assert.deepEqual(months[1]!.events.map((e) => e.eventId), ["a", "c"])
    assert.equal(months[1]!.tests.length, 0)
    assert.equal(months[2]!.tests.length, 1)
    assert.equal(months[2]!.to, "2027-01-20")
    assert.equal(months[1]!.planned, 200)
    assert.equal(months[1]!.done, 160)
  })
})
