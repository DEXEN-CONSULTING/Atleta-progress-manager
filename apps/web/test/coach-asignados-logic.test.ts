import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { buildRows, filterRows, groupByDay, statusOf, defaultFilters, addDays, serverFilters, formatDuration } from "../src/app/(app)/teams/[teamId]/rutinas/asignados-logic"
import { ageText, matchesZoneFilter, sortByZoneUrgency, teamAgeSummary } from "../src/app/(app)/teams/[teamId]/coach/atletas/[athleteId]/tabs/zonas-logic"

const today = "2026-12-05"
const s = (o: Record<string, unknown>) => ({ id: "s1", status: "scheduled", startedAt: "2026-12-01T10:00:00Z", scheduledDate: today, routineName: "Fondo", discipline: "run", athletes: [{ userId: "a", name: "Ana", status: "scheduled" }], ...o })

describe("asignados", () => {
  it("estado por día y por atleta", () => {
    assert.equal(statusOf("2026-12-04", false, today), "missed")
    assert.equal(statusOf(today, false, today), "today")
    assert.equal(statusOf("2026-12-06", false, today), "pending")
    assert.equal(statusOf("2026-12-01", true, today), "done")
  })
  it("una fila por atleta, sin canceladas, y agrupa por día", () => {
    const rows = buildRows([
      s({ athletes: [{ userId: "a", name: "Ana", status: "completed", rpe: 7 }, { userId: "b", name: "Beto", status: "scheduled" }] }),
      s({ id: "s2", status: "cancelled" }),
      s({ id: "s3", scheduledDate: "2026-12-03" }),
    ], today)
    assert.equal(rows.length, 3)
    assert.equal(rows.find((r) => r.athleteId === "a")!.rpe, 7)
    assert.deepEqual(groupByDay(rows).map((g) => g.date), [today, "2026-12-03"])
    assert.deepEqual(groupByDay(rows, "asc").map((g) => g.date), ["2026-12-03", today])
    assert.equal(filterRows(rows, { ...defaultFilters(today), status: "done" }).length, 1)
    assert.equal(filterRows(rows, { ...defaultFilters(today), athleteId: "b" }).length, 1)
  })
  it("rango por defecto del Historial: últimos 30 días hasta hoy", () => {
    const f = defaultFilters(today)
    assert.equal(f.from, addDays(today, -30))
    assert.equal(f.to, today)
  })
})

describe("zonas de equipo por antigüedad", () => {
  const row = (old: boolean) => ({ old }) as never
  it("viejas por fecha, independiente del modelo", () => {
    assert.equal(matchesZoneFilter([row(true)], "old"), true)
    assert.equal(matchesZoneFilter([row(false)], "old"), false)
    assert.equal(matchesZoneFilter([], "none"), true)
    assert.deepEqual(sortByZoneUrgency([{ name: "B", rows: [row(false)] }, { name: "A", rows: [] }, { name: "C", rows: [row(true)] }]).map((x) => x.name), ["C", "A", "B"])
  })
  it("textos", () => {
    assert.equal(ageText(3), "Actualizado hace 3 sem")
    assert.equal(ageText(0), "Actualizado esta semana")
    assert.match(teamAgeSummary(4, 2, 1), /2 con zonas viejas.*1 sin zonas/)
    assert.match(teamAgeSummary(4, 0, 0), /al día/)
  })
})

describe("serverFilters", () => {
  const base = { status: null, athleteId: null, discipline: null, from: "2026-11-28", to: "2026-12-26" } as const
  it("manda atleta, disciplina y fechas", () => {
    assert.deepEqual(serverFilters({ ...base, athleteId: "a", discipline: "run" }, today), { athleteId: "a", discipline: "run", from: "2026-11-28", to: "2026-12-26" })
  })
  it("estrecha las fechas según el estado", () => {
    assert.equal(serverFilters({ ...base, status: "today" }, today).from, today)
    assert.equal(serverFilters({ ...base, status: "today" }, today).to, today)
    assert.equal(serverFilters({ ...base, status: "pending" }, today).from, today)
    assert.equal(serverFilters({ ...base, status: "missed" }, today).to, "2026-12-04")
    assert.equal(serverFilters({ ...base, status: "done" }, today).to, "2026-12-26")
  })
})

describe("formatDuration", () => {
  it("formatea horas y minutos", () => {
    assert.equal(formatDuration(150), "2 h 30")
    assert.equal(formatDuration(180), "3 h")
    assert.equal(formatDuration(45), "45 min")
    assert.equal(formatDuration(65), "1 h 5")
  })
  it("entradas no válidas", () => {
    assert.equal(formatDuration(null), "")
    assert.equal(formatDuration(0), "")
    assert.equal(formatDuration(NaN), "")
  })
})
