import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  chartBars, complianceSeries, detailPeriods, hasEstimated, historyRange, isEmptyHistory, loadMetric, loadText, mondayOf, periodLabel, periodTitle, summarize, zonesText,
  type AthleteHistory, type HistoryPeriod,
} from "../src/app/(app)/teams/[teamId]/coach/atletas/[athleteId]/tabs/historial-logic"

const sc = { planned: 0, completed: 0, skipped: 0, pending: 0, overdue: 0 }
const per = (o: Partial<HistoryPeriod>): HistoryPeriod => ({
  from: "2026-11-30", to: "2026-12-06", current: false, sessions: sc, compliancePct: null,
  load: { method: "eco", planned: 0, completed: 0, estimated: false }, minutes: { planned: 0, completed: 0 }, rpe: { count: 0, mean: null }, disciplines: [], sessionList: [], ...o,
})
const hist = (periods: HistoryPeriod[], granularity: "week" | "month" = "week"): AthleteHistory => ({ from: "2026-11-23", to: "2026-12-06", today: "2026-12-03", granularity, periods })
const session = { id: "s", date: "2026-12-01", discipline: "run" as const, name: null, status: "completed" as const, rpe: 5, comment: null, estimate: null, load: null }

describe("historial logic", () => {
  it("rango: últimas n semanas hasta el domingo de esta semana", () => {
    assert.equal(mondayOf("2026-12-03"), "2026-11-30")
    assert.equal(mondayOf("2026-12-06"), "2026-11-30")
    assert.deepEqual(historyRange("2026-12-03", "8"), { from: "2026-10-12", to: "2026-12-06" })
    const y = historyRange("2026-12-03", "52")
    assert.ok((Date.parse(y.to) - Date.parse(y.from)) / 86_400_000 <= 366)
  })
  it("etiquetas y títulos", () => {
    assert.equal(periodLabel({ from: "2026-11-30" }, "week"), "30 nov")
    assert.equal(periodLabel({ from: "2026-11-01" }, "month"), "nov 26")
    assert.equal(periodTitle({ from: "2026-11-30", to: "2026-12-06" }, "week"), "30 nov – 6 dic")
    assert.equal(periodTitle({ from: "2026-12-01", to: "2026-12-06" }, "week"), "1–6 dic")
    assert.equal(periodTitle({ from: "2026-11-01", to: "2026-11-30" }, "month"), "nov 2026")
  })
  it("métrica: ECOs solo si todos los periodos con sesiones son ECO", () => {
    const a = per({ sessions: { ...sc, planned: 1 }, load: { method: "eco", planned: 100, completed: 80, estimated: false }, minutes: { planned: 60, completed: 50 } })
    const b = per({ from: "2026-12-07", sessions: { ...sc, planned: 1 }, load: { method: "srpe", planned: null, completed: 300, estimated: false }, minutes: { planned: 40, completed: 30 } })
    assert.equal(loadMetric([a, per({})]), "eco")
    assert.equal(loadMetric([a, b]), "minutes")
    assert.equal(loadMetric([per({})]), "minutes")
    assert.deepEqual(chartBars(hist([a]), "eco"), [{ label: "30 nov", planned: 100, done: 80, current: false }])
    assert.deepEqual(chartBars(hist([a]), "minutes"), [{ label: "30 nov", planned: 60, done: 50, current: false }])
    assert.deepEqual(complianceSeries(hist([a, per({ compliancePct: 80 })])), [null, 80])
  })
  it("resumen y vacío", () => {
    const a = per({ sessions: { planned: 4, completed: 3, skipped: 1, pending: 0, overdue: 0 }, minutes: { planned: 200, completed: 149.6 }, rpe: { count: 3, mean: 6 }, sessionList: [session] })
    const b = per({ from: "2026-12-07", sessions: { planned: 2, completed: 1, skipped: 0, pending: 1, overdue: 1 }, rpe: { count: 1, mean: 8 }, sessionList: [session] })
    assert.deepEqual(summarize(hist([a, b])), { compliance: 67, rpe: 6.5, completed: 4, planned: 6, minutes: 150 })
    assert.equal(summarize(hist([per({})])).compliance, null)
    assert.equal(isEmptyHistory(hist([per({}), per({})])), true)
    assert.equal(isEmptyHistory(hist([per({}), a])), false)
    assert.deepEqual(detailPeriods(hist([per({}), a, b])).map((p) => p.from), ["2026-12-07", "2026-11-30"])
  })
  it("textos de carga, zonas y estimados", () => {
    assert.equal(loadText({ method: "eco", planned: 1, completed: 1240, estimated: false }, "eco"), "1240 ECOs".replace("1240", (1240).toLocaleString("es-MX")))
    assert.equal(loadText({ method: "srpe", planned: null, completed: 980, estimated: false }, "srpe").endsWith("sRPE"), true)
    assert.equal(loadText({ planned: null, completed: null }, "srpe"), "—")
    assert.equal(zonesText([{ zone: 2, plannedMinutes: 60, plannedMeters: 0, completedMinutes: 45, completedMeters: 0 }, { zone: 1, plannedMinutes: 20, plannedMeters: 0, completedMinutes: 0, completedMeters: 0 }]), "Z2 45 min")
    assert.equal(zonesText(null), null)
    assert.equal(hasEstimated(per({})), false)
    assert.equal(hasEstimated(per({ load: { method: "srpe", planned: null, completed: 1, estimated: true } })), true)
  })
})
