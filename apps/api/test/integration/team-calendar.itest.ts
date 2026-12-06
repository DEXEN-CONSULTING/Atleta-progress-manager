// sessions.teamRange (calendario del equipo) y sessions.reschedule.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { catalogExerciseIds, createFixtures, type Fixtures } from "./fixtures"
import { utcDate } from "./mcp-inmemory"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

describe("Calendario del equipo", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let routineId: string
  const teamId = () => fx.teams.a.id
  const coach = () => fx.callers.coachA
  const athlete = () => fx.callers.athleteA

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    const [ex] = await catalogExerciseIds(1)
    const content = { v: 1 as const, items: [{ type: "exercise" as const, id: crypto.randomUUID(), exerciseId: ex!, order: 0, sets: [{ setNumber: 1, setType: "reps" as const, targetReps: 10 }] }] }
    routineId = (await coach().routines.create({ teamId: teamId(), name: "Fuerza A", content })).id
  })

  after(async () => { await server?.close() })

  it("teamRange: devuelve atletas y sesiones del rango; solo coach; rango ≤ 42 días", async () => {
    const date = utcDate(3)
    const [s] = await coach().sessions.createMany({ routineId, teamId: teamId(), athleteIds: [fx.users.athleteA.id], dates: [date], scheduledTime: "07:30" })
    const out = await coach().sessions.teamRange({ teamId: teamId(), from: utcDate(0), to: utcDate(6) })
    assert.ok(out.athletes.some((a) => a.athleteId === fx.users.athleteA.id))
    const mine = out.sessions.find((x) => x.id === s!.id)
    assert.ok(mine)
    assert.deepEqual([mine.date, mine.scheduledTime, mine.status, mine.athleteCount, mine.routineName], [date, "07:30", "pending", 1, "Fuerza A"])
    const filtered = await coach().sessions.teamRange({ teamId: teamId(), from: utcDate(0), to: utcDate(6), athleteIds: ["otro"] })
    assert.equal(filtered.sessions.length, 0)
    await assert.rejects(athlete().sessions.teamRange({ teamId: teamId(), from: utcDate(0), to: utcDate(6) }))
    await assert.rejects(coach().sessions.teamRange({ teamId: teamId(), from: utcDate(0), to: utcDate(42) }), /rango máximo/)
    await assert.rejects(coach().sessions.teamRange({ teamId: teamId(), from: utcDate(5), to: utcDate(0) }))
    await assert.rejects(fx.callers.coachB.sessions.teamRange({ teamId: teamId(), from: utcDate(0), to: utcDate(6) }))
    await coach().sessions.cancel({ id: s!.id })
    const after = await coach().sessions.teamRange({ teamId: teamId(), from: utcDate(0), to: utcDate(6) })
    assert.ok(!after.sessions.some((x) => x.id === s!.id))
  })

  it("reschedule: mueve fecha y hora; solo coach; no mueve completadas ni canceladas", async () => {
    const [s] = await coach().sessions.createMany({ routineId, teamId: teamId(), athleteIds: [fx.users.athleteA.id], dates: [utcDate(2)], scheduledTime: "07:30" })
    await assert.rejects(athlete().sessions.reschedule({ sessionId: s!.id, date: utcDate(4) }))
    const moved = await coach().sessions.reschedule({ sessionId: s!.id, date: utcDate(4), scheduledTime: null })
    assert.equal(moved.scheduledDate, utcDate(4))
    assert.equal(moved.scheduledTime, null)
    assert.equal(moved.status, "scheduled")
    const out = await coach().sessions.teamRange({ teamId: teamId(), from: utcDate(0), to: utcDate(6) })
    assert.equal(out.sessions.find((x) => x.id === s!.id)?.date, utcDate(4))

    // Hoy: queda activa y el atleta puede completarla; después ya no se mueve
    const today = await coach().sessions.reschedule({ sessionId: s!.id, date: utcDate(0), scheduledTime: "09:00" })
    assert.equal(today.status, "active")
    assert.equal(today.scheduledTime, "09:00")
    await athlete().sessions.completeMySession({ sessionId: s!.id })
    await assert.rejects(coach().sessions.reschedule({ sessionId: s!.id, date: utcDate(3) }), /pendientes|terminó/)

    const [c] = await coach().sessions.createMany({ routineId, teamId: teamId(), athleteIds: [fx.users.athleteA.id], dates: [utcDate(2)] })
    await coach().sessions.cancel({ id: c!.id })
    await assert.rejects(coach().sessions.reschedule({ sessionId: c!.id, date: utcDate(3) }), /pendientes/)
  })
})
