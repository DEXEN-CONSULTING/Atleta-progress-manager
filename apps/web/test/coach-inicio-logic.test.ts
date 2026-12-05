import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  type HomeAthlete, type HomeLoad, type HomePending,
  filterAthletes, loadText, longDate, mesoText, minutesText, pendingText, sessionMarks, shortDate, sortAthletes, sortPendings, teamSummary,
} from "../src/app/(app)/teams/[teamId]/coach/inicio/inicio-logic"

const srpe: HomeLoad = { method: "srpe", planned: null, completed: 300, plannedMinutes: 100, completedMinutes: 60, estimated: false }
const eco: HomeLoad = { method: "eco", planned: 200, completed: 120, plannedMinutes: 100, completedMinutes: 60, estimated: false }
const ath = (o: Partial<HomeAthlete> & { name: string }): HomeAthlete => ({
  athleteId: o.name, sessions: { planned: 4, completed: 3, skipped: 0, pending: 1, overdue: 0 }, compliance: 100, load: srpe, mesocycle: null, attention: false, ...o,
})

describe("inicio logic", () => {
  it("resume el equipo ponderando por sesiones exigibles", () => {
    const s = teamSummary({
      loadMethod: "srpe",
      athletes: [
        ath({ name: "A", sessions: { planned: 4, completed: 3, skipped: 1, pending: 0, overdue: 0 }, attention: true }),
        ath({ name: "B", sessions: { planned: 4, completed: 4, skipped: 0, pending: 0, overdue: 0 } }),
      ],
    })
    assert.equal(s.compliance, 88)
    assert.equal(s.loadDone, 600)
    assert.equal(s.loadPlanned, null)
    assert.equal(s.plannedMinutes, 200)
    assert.equal(s.attentionCount, 1)
  })
  it("sin sesiones exigibles el cumplimiento es null; en ECO suma programado", () => {
    const s = teamSummary({ loadMethod: "eco", athletes: [ath({ name: "A", sessions: { planned: 2, completed: 0, skipped: 0, pending: 2, overdue: 0 }, load: eco })] })
    assert.equal(s.compliance, null)
    assert.equal(s.loadPlanned, 200)
    assert.equal(teamSummary({ loadMethod: "srpe", athletes: [] }).loadDone, null)
  })
  it("ordena pendientes por urgencia, fecha y nombre sin mutar", () => {
    const base = { athleteId: "x" }
    const input: HomePending[] = [
      { ...base, kind: "no_zones", athleteName: "Z" },
      { ...base, kind: "high_rpe", athleteName: "B", date: "2026-12-01" },
      { ...base, kind: "missed_session", athleteName: "C", date: "2026-11-30" },
      { ...base, kind: "missed_session", athleteName: "A", date: "2026-12-02" },
    ]
    const out = sortPendings(input)
    assert.deepEqual(out.map((p) => p.athleteName), ["A", "C", "B", "Z"])
    assert.equal(input[0]!.athleteName, "Z")
  })
  it("redacta pendientes", () => {
    assert.equal(pendingText({ kind: "missed_session", athleteId: "1", athleteName: "A", sessionName: "Series", date: "2026-12-02" }), "No hizo “Series” (2 dic)")
    assert.equal(pendingText({ kind: "high_rpe", athleteId: "1", athleteName: "A", rpe: 10 }), "Esfuerzo muy alto en una sesión: RPE 10")
    assert.equal(pendingText({ kind: "no_plan_next_week", athleteId: "1", athleteName: "A" }), "Sin sesiones la próxima semana")
  })
  it("ordena atletas: atención, menor cumplimiento, nombre", () => {
    const out = sortAthletes([ath({ name: "Ana", compliance: 100 }), ath({ name: "Beto", compliance: 50 }), ath({ name: "Cami", compliance: null, attention: true }), ath({ name: "Dani", compliance: 80, attention: true })])
    assert.deepEqual(out.map((a) => a.name), ["Dani", "Cami", "Beto", "Ana"])
    assert.equal(filterAthletes(out, true).length, 2)
  })
  it("formatea carga sin inventar ECOs en sRPE", () => {
    assert.equal(loadText(eco), "120 / 200 ECOs")
    assert.equal(loadText(srpe), "300 sRPE")
    assert.equal(loadText({ ...srpe, completed: null }), "—")
    assert.equal(minutesText(srpe), "60 / 100 min")
    assert.equal(minutesText({ plannedMinutes: 0, completedMinutes: 0 }), "—")
  })
  it("formatea mesociclo y fechas", () => {
    assert.equal(mesoText({ planId: "p", planName: "Base", week: 3, totalWeeks: 8 }), "Sem 3/8 · Base")
    assert.equal(mesoText(null), "Sin mesociclo")
    assert.equal(shortDate("2026-12-03"), "3 dic")
    assert.equal(longDate("2026-12-03"), "Jueves 3 de diciembre")
  })
  it("una marca por sesión con estado por forma", () => {
    assert.deepEqual(sessionMarks({ planned: 5, completed: 2, skipped: 1, pending: 2, overdue: 1 }), ["done", "done", "skipped", "missed", "pending"])
  })
})

import { quickActions } from "../src/app/(app)/teams/[teamId]/coach/inicio/inicio-logic"

describe("acciones rápidas móviles (V9)", () => {
  const base = { athleteId: "a1", athleteName: "Ana" }
  it("comentario o sesión no hecha: ver sesión primero, expediente después", () => {
    const a = quickActions({ ...base, kind: "new_comment", sessionId: "s1" }, "t1")
    assert.deepEqual(a.map((x) => x.href), ["/teams/t1/sesiones/s1", "/teams/t1/coach/atletas/a1"])
    assert.equal(a[0].label, "Ver comentario")
    assert.equal(quickActions({ ...base, kind: "missed_session", sessionId: "s1" }, "t1")[0].label, "Ver sesión")
  })
  it("sin plan: asignar sesión; sin sesión: solo expediente", () => {
    assert.equal(quickActions({ ...base, kind: "no_plan_next_week" }, "t1")[0].href, "/teams/t1/sesiones/new?category=training")
    assert.deepEqual(quickActions({ ...base, kind: "no_zones" }, "t1").map((x) => x.key), ["expediente"])
  })
})

import { agendaFor, athleteStates, attentionCounts, defaultAgendaDate, setupSummary, splitPendings, weekDays } from "../src/app/(app)/teams/[teamId]/coach/inicio/inicio-logic"

describe("inicio rediseño", () => {
  const p = (kind: any, athleteId = "a1") => ({ kind, athleteId, athleteName: athleteId }) as any
  it("separa atención de configuración y cuenta por tipo", () => {
    const s = splitPendings([p("no_plan_next_week"), p("missed_session"), p("high_rpe", "a2"), p("no_zones", "a2")])
    assert.deepEqual(s.attention.map((x) => x.kind), ["missed_session", "high_rpe"])
    assert.deepEqual(attentionCounts(s.attention).map((c) => c.count), [1, 1])
    assert.equal(setupSummary(s.setup), "1 atleta sin plan la próxima semana · 1 atleta sin zonas")
  })
  it("estado del atleta: atención gana a configurar", () => {
    const m = athleteStates([p("no_zones"), p("missed_session"), p("no_plan_next_week", "a2")])
    assert.equal(m.get("a1"), "attention")
    assert.equal(m.get("a2"), "setup")
  })
  it("agenda: hoy y, sin sesiones, mañana", () => {
    const days = weekDays("2026-11-30")
    const ath: any = [{ athleteId: "a", name: "Ana", weekSessions: [{ id: "s1", date: "2026-12-04", discipline: "run", name: null, status: "pending" }] }]
    assert.equal(days.length, 7)
    assert.equal(agendaFor(ath, "2026-12-04").length, 1)
    assert.deepEqual(defaultAgendaDate(ath, "2026-12-03", days), { date: "2026-12-04", isTomorrow: true })
    assert.deepEqual(defaultAgendaDate(ath, "2026-12-04", days), { date: "2026-12-04", isTomorrow: false })
  })
})
