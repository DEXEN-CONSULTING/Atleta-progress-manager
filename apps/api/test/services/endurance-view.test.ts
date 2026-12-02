import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { pickEffectiveZoneRow } from "../../src/services/athlete-zones"
import { toRealIndex, type DayPlanEntry } from "../../src/services/day-plan"
import { buildEnduranceView } from "../../src/services/endurance-view"
import { toSessionOutput } from "../../src/services/routine-output"
import { zoneDateOf } from "../../src/services/session-endurance"

const uuid = () => crypto.randomUUID()

const run: EnduranceContent = {
  v: 2, format: "endurance", discipline: "run",
  steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "distance", meters: 1000 }, target: { zone: 3 } }],
}
const bike: EnduranceContent = {
  v: 2, format: "endurance", discipline: "bike",
  steps: [{ type: "step", id: uuid(), phase: "main", measure: { kind: "time", seconds: 1200 }, target: { powerPctFtp: 75 } }],
}

describe("buildEnduranceView", () => {
  it("sin zonas la estimación sale marcada estimated", () => {
    const v = buildEnduranceView(run)
    assert.equal(v.estimate.estimated, true)
    assert.equal(v.estimate.durationSeconds, 360)
    assert.deepEqual(v.lines, ["1 km Z3"])
    assert.equal(buildEnduranceView(run, null, null).estimate.estimated, true)
  })

  it("con zonas usa su ritmo y no es estimated", () => {
    const v = buildEnduranceView(run, [{ zone: 3, paceMin: 290, paceMax: 310, hrMin: 150, hrMax: 160 }])
    assert.equal(v.estimate.estimated, false)
    assert.equal(v.estimate.durationSeconds, 300)
    assert.deepEqual(v.lines, ["1 km Z3 (150–160 lpm)"])
  })

  it("el FTP convierte % FTP a W en las líneas", () => {
    assert.deepEqual(buildEnduranceView(bike).lines, ["20 min 75 % FTP"])
    assert.deepEqual(buildEnduranceView(bike, undefined, 240).lines, ["20 min 75 % FTP (≈ 180 W)"])
  })
})

describe("pickEffectiveZoneRow", () => {
  const v = [{ effectiveFrom: "2026-03-01", n: 2 }, { effectiveFrom: "2026-01-01", n: 1 }, { effectiveFrom: "2026-06-01", n: 3 }]
  it("la más reciente con effective_from <= fecha, sin importar el orden", () => {
    assert.equal(pickEffectiveZoneRow(v, "2025-12-31"), null)
    assert.equal(pickEffectiveZoneRow(v, "2026-01-01")?.n, 1)
    assert.equal(pickEffectiveZoneRow(v, "2026-02-28")?.n, 1)
    assert.equal(pickEffectiveZoneRow(v, "2026-03-01")?.n, 2)
    assert.equal(pickEffectiveZoneRow(v, "2026-12-31")?.n, 3)
    assert.equal(pickEffectiveZoneRow([], "2026-01-01"), null)
  })
})

describe("zoneDateOf", () => {
  it("scheduledDate o, sin ella, el día UTC de startedAt", () => {
    assert.equal(zoneDateOf({ scheduledDate: "2026-05-02", startedAt: new Date("2026-01-01T10:00:00Z") }), "2026-05-02")
    assert.equal(zoneDateOf({ scheduledDate: null, startedAt: new Date("2026-01-01T23:30:00Z") }), "2026-01-01")
  })
})

describe("toSessionOutput", () => {
  it("resistencia: placeholder v1 y endurance; fuerza y null sin cambios", () => {
    const e = toSessionOutput({ id: "a", content: run as never })
    assert.deepEqual(e.content, { v: 1, items: [] })
    assert.deepEqual(e.endurance, run)
    const s = toSessionOutput({ id: "b", content: { v: 1, items: [] } })
    assert.deepEqual(s, { id: "b", content: { v: 1, items: [] }, endurance: null })
    assert.deepEqual(toSessionOutput({ id: "c", content: null }), { id: "c", content: null, endurance: null })
  })
})

describe("toRealIndex (coach sin flag endurance)", () => {
  const e = (discipline: DayPlanEntry["discipline"], position: number): DayPlanEntry =>
    ({ sessionId: uuid(), routineName: "x", kind: null, position, athleteNames: [], status: "pending", scheduledDate: null, discipline })
  // Día real: fuerza A, resistencia E (oculta), fuerza B. El coach sin flag ve [A, B]
  const plan = [e("strength", 0), e("run", 1), e("strength", 2)]
  const isBadRequest = (err: unknown) => err instanceof TRPCError && err.code === "BAD_REQUEST"

  it("con flag el índice no cambia", () => {
    assert.equal(toRealIndex(plan, 3, false), 3)
  })
  it("traduce el índice visible: antes de A, antes de B y al final del día", () => {
    assert.equal(toRealIndex(plan, 0, true), 0)
    assert.equal(toRealIndex(plan, 1, true), 2)
    assert.equal(toRealIndex(plan, 2, true), 3)
  })
  it("rechaza lo que sobrepasa lo visible", () => {
    assert.throws(() => toRealIndex(plan, 3, true), isBadRequest)
    assert.throws(() => toRealIndex(plan, -1, true), isBadRequest)
  })
  it("sin sesiones visibles: 0 = al final del día", () => {
    assert.equal(toRealIndex([e("run", 0)], 0, true), 1)
    assert.equal(toRealIndex([], 0, true), 0)
  })
})
