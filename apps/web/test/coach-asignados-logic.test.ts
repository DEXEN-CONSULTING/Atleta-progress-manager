import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { buildRows, filterRows, groupByDay, statusOf, defaultFilters, addDays } from "../src/app/(app)/teams/[teamId]/rutinas/asignados-logic"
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
    assert.deepEqual(groupByDay(rows).map((g) => g.date), ["2026-12-03", today])
    assert.equal(filterRows(rows, { ...defaultFilters(today), status: "done" }).length, 1)
    assert.equal(filterRows(rows, { ...defaultFilters(today), athleteId: "b" }).length, 1)
  })
  it("rango por defecto", () => {
    const f = defaultFilters(today)
    assert.equal(f.from, addDays(today, -7))
    assert.equal(f.to, addDays(today, 21))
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
