// Empalme de mesociclos: el nuevo sobrescribe las sesiones aún no empezadas del anterior (solo en la ventana del nuevo).

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { addDays, mondayOf } from "../../src/services/plan-calendar"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const T = new Date().toISOString().slice(0, 10)
const runContent: EnduranceContent = {
  v: 2, format: "endurance", discipline: "run",
  steps: [{ type: "step", id: crypto.randomUUID(), phase: "main", measure: { kind: "distance", meters: 5000 }, target: { zone: 3 } }],
}

describe("plans.schedule: empalme de mesociclos", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  let planId: string

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    const { coachA } = fx.callers
    const r = await coachA.routines.create({ teamId, name: "Rodaje", discipline: "run", content: runContent })
    // 2 semanas, una sesión por semana (lunes)
    const plan = await coachA.plans.create({ teamId, name: "Base", weeks: 2, workouts: [{ week: 1, weekday: 1, routineId: r.id }, { week: 2, weekday: 1, routineId: r.id }] } as never)
    planId = plan.planId
  })

  after(async () => {
    await server?.close()
  })

  it("avisa en dryRun, cancela lo empalmado al confirmar y conserva lo anterior a la ventana", async () => {
    const { coachA } = fx.callers
    const start1 = addDays(mondayOf(T), 7)
    const start2 = addDays(start1, 7) // empieza una semana después: empalma la 2.ª semana del primero
    const first = await coachA.plans.schedule({ planId, athleteIds: [athleteId], startDate: start1, dryRun: false })
    assert.deepEqual(first.overlaps, [])

    const dry = await coachA.plans.schedule({ planId, athleteIds: [athleteId], startDate: start2, dryRun: true })
    assert.equal(dry.overlaps.length, 1)
    assert.equal(dry.overlaps[0]!.assignmentId, first.assignmentId)
    assert.equal(dry.overlaps[0]!.sessions, 1)

    const second = await coachA.plans.schedule({ planId, athleteIds: [athleteId], startDate: start2, dryRun: false })
    assert.equal(second.overlaps.length, 1)

    const list = await coachA.sessions.list({ teamId, planAssignmentId: first.assignmentId } as never)
    const open = (list as { scheduledDate: string | null; status: string }[]).filter((s) => s.status !== "cancelled")
    assert.deepEqual(open.map((s) => s.scheduledDate), [start1]) // la semana 2 del primero quedó sobrescrita
  })

  it("también reemplaza las rutinas sueltas (días vacíos del plan) dentro de la ventana", async () => {
    const { coachA } = fx.callers
    const r = await coachA.routines.create({ teamId, name: "Suelta", discipline: "run", content: runContent })
    const start = addDays(mondayOf(T), 28)
    const inside = addDays(start, 2) // miércoles: el plan solo tiene lunes
    const outside = addDays(start, 14) // fuera de las 2 semanas
    await coachA.sessions.create({ routineId: r.id, teamId, athleteIds: [athleteId], scheduledDate: inside } as never)
    await coachA.sessions.create({ routineId: r.id, teamId, athleteIds: [athleteId], scheduledDate: outside } as never)
    const dry = await coachA.plans.schedule({ planId, athleteIds: [athleteId], startDate: start, dryRun: true })
    assert.deepEqual(dry.overlaps.map((o) => [o.assignmentId, o.sessions]), [[null, 1]])
    await coachA.plans.schedule({ planId, athleteIds: [athleteId], startDate: start, dryRun: false })
    const list = (await coachA.sessions.list({ teamId } as never)) as { scheduledDate: string | null; status: string; planAssignmentId: string | null }[]
    const loose = list.filter((s) => s.planAssignmentId === null && s.status !== "cancelled").map((s) => s.scheduledDate)
    assert.ok(!loose.includes(inside) && loose.includes(outside))
  })
})
