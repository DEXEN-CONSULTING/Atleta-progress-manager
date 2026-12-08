import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  applyMove, applyRemove, calQuery, canEdit, canMove, filterAthletes, localToday, parseCalState, rowSize, sortSessions, weekDays, weekLabel, weeksToPatch,
  type CalData, type CalSession,
} from "../src/app/(app)/teams/[teamId]/coach/calendario/logic"

const TODAY = "2026-12-06" // domingo
const s = (o: Partial<CalSession>): CalSession => ({
  id: "s1", athleteId: "a1", date: "2026-12-02", scheduledTime: null, discipline: "strength", routineId: "r", routineName: "Fuerza", category: "training",
  kind: "main", position: 0, status: "pending", rpe: null, ...o,
})
const data = (sessions: CalSession[]): CalData => ({ athletes: [{ athleteId: "a1", name: "Ana" }], sessions })

describe("estado en la URL del calendario", () => {
  const get = (q: string) => (k: string) => new URLSearchParams(q).get(k)
  it("sin parámetros: la semana de hoy, todos los atletas", () => {
    assert.deepEqual(parseCalState(get(""), TODAY), { from: "2026-11-30", athleteIds: [] })
  })
  it("normaliza semana a lunes y lee atletas", () => {
    assert.deepEqual(parseCalState(get("semana=2026-12-09&atletas=a,b,a"), TODAY), { from: "2026-12-07", athleteIds: ["a", "b"] })
    assert.equal(parseCalState(get("semana=basura"), TODAY).from, "2026-11-30")
  })
  it("calQuery omite los valores por defecto y es reversible", () => {
    assert.equal(calQuery({ from: "2026-11-30", athleteIds: [] }, TODAY), "")
    const st = { from: "2026-12-07", athleteIds: ["a", "b"] }
    const q = calQuery(st, TODAY)
    assert.equal(q, "?semana=2026-12-07&atletas=a,b")
    assert.deepEqual(parseCalState(get(q.slice(1)), TODAY), st)
  })
})

describe("presentación", () => {
  it("semana y etiquetas", () => {
    assert.equal(weekDays("2026-11-30").length, 7)
    assert.equal(weekLabel("2026-11-30"), "30 nov – 6 dic")
    assert.equal(localToday(new Date(2026, 11, 6, 23, 30)), "2026-12-06")
  })
  it("las filas crecen cuando hay pocos atletas", () => {
    assert.deepEqual([1, 2, 3, 5, 6, 12, 13, 80].map(rowSize), ["xl", "xl", "lg", "lg", "md", "md", "sm", "sm"])
  })
  it("solo se mueven las pendientes o vencidas", () => {
    assert.deepEqual((["pending", "missed", "completed", "skipped"] as const).map((status) => canMove({ status })), [true, true, false, false])
  })
  it("busca atletas sin acentos", () => {
    const list = [{ athleteId: "1", name: "José Pérez" }, { athleteId: "2", name: "Ana" }]
    assert.deepEqual(filterAthletes(list, "jose").map((a) => a.athleteId), ["1"])
    assert.equal(filterAthletes(list, "").length, 2)
  })
})

describe("cambios optimistas", () => {
  const range = { from: "2026-11-30", to: "2026-12-06" }
  it("mover dentro de la semana cambia fecha, hora y orden; recalcula el estado", () => {
    const d = data([s({ id: "x", date: "2026-12-02", scheduledTime: "07:00" }), s({ id: "y", date: "2026-12-04", position: 0 })])
    const out = applyMove(d, d.sessions, "x", "2026-12-04", "18:00", range, "2026-12-03")
    const x = out.sessions.find((q) => q.id === "x")!
    assert.deepEqual([x.date, x.scheduledTime, x.position, x.status], ["2026-12-04", "18:00", 1, "pending"])
    const back = applyMove(d, d.sessions, "x", "2026-12-01", undefined, range, "2026-12-03")
    assert.deepEqual([back.sessions.find((q) => q.id === "x")!.scheduledTime, back.sessions.find((q) => q.id === "x")!.status], ["07:00", "missed"])
  })
  it("mover a otra semana la quita de ésta y la agrega a la destino", () => {
    const d = data([s({ id: "x" })])
    assert.equal(applyMove(d, d.sessions, "x", "2026-12-09", undefined, range, TODAY).sessions.length, 0)
    const next = applyMove(data([]), d.sessions, "x", "2026-12-09", undefined, { from: "2026-12-07", to: "2026-12-13" }, TODAY)
    assert.equal(next.sessions[0]!.date, "2026-12-09")
  })
  it("quitar elimina la sesión", () => {
    assert.equal(applyRemove(data([s({ id: "x" })]), "x").sessions.length, 0)
  })
  it("no toca las completadas y ordena", () => {
    const out = applyMove(data([s({ id: "x", status: "completed" })]), [s({ id: "x", status: "completed" })], "x", "2026-12-05", undefined, range, "2026-12-01")
    assert.equal(out.sessions[0]!.status, "completed")
    assert.deepEqual(sortSessions([s({ id: "b", scheduledTime: "09:00" }), s({ id: "a", scheduledTime: "07:00" }), s({ id: "c", scheduledTime: null })]).map((q) => q.id), ["a", "b", "c"])
  })
  it("semanas a parchar incluyen vecinas y destino", () => {
    assert.deepEqual(weeksToPatch("2026-12-07", "2026-12-30").sort(), ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-28"])
  })
})

describe("editar la copia de una sesión asignada", () => {
  it("vale para las cuatro disciplinas mientras esté planeada y venga de una plantilla", () => {
    for (const discipline of ["strength", "swim", "bike", "run"] as const) {
      assert.equal(canEdit(s({ discipline })), true, discipline)
      assert.equal(canEdit(s({ discipline, status: "missed" })), true, `${discipline} atrasada`)
    }
  })
  it("no vale si ya empezó, se hizo o se saltó, ni en evaluaciones ni sin plantilla", () => {
    for (const status of ["done", "skipped", "active"] as const) assert.equal(canEdit(s({ status: status as CalSession["status"] })), false, status)
    assert.equal(canEdit(s({ category: "evaluation" })), false)
    assert.equal(canEdit(s({ routineId: null })), false)
  })
})
