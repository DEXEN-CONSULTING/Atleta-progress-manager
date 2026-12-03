// Plantillas de temporada (T4.5): seasonTemplates.* contra la API real y Postgres.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { TRPCError } from "@trpc/server"
import { addDays, mondayOf } from "../../src/services/plan-calendar"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const T = new Date().toISOString().slice(0, 10)
const runContent: EnduranceContent = {
  v: 2, format: "endurance", discipline: "run",
  steps: [{ type: "step", id: crypto.randomUUID(), phase: "main", measure: { kind: "distance", meters: 5000 }, target: { zone: 2 } }],
}

describe("plantillas de temporada (seasonTemplates)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  let planId: string
  let seasonId: string
  let templateId: string
  const start = mondayOf(addDays(T, 14))

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    const { coachA } = fx.callers
    const r = await coachA.routines.create({ teamId, name: "Rodaje", discipline: "run", content: runContent })
    const plan = await coachA.plans.create({ teamId, name: "Base 2 sem", weeks: 2, workouts: [{ week: 1, weekday: 1, routineId: r.id }, { week: 2, weekday: 3, routineId: r.id }] } as never)
    planId = plan.planId
    const s = await coachA.seasons.create({
      teamId, athleteId, name: "Origen", startDate: start, endDate: addDays(start, 8 * 7 - 1),
      phases: [{ kind: "base", startDate: start, endDate: addDays(start, 4 * 7 - 1) }, { kind: "build", startDate: addDays(start, 4 * 7), endDate: addDays(start, 8 * 7 - 1) }],
    })
    seasonId = s.id
    const ev = await coachA.events.create({ teamId, name: "Final 10K", eventDate: addDays(start, 7 * 7 + 5), modality: "run" })
    await coachA.events.assign({ teamId, eventId: ev.id, seasonId, priority: "A" })
    await coachA.plans.schedule({ planId, athleteIds: [athleteId], startDate: start, dryRun: false }) // sin season_id: no es bloque
  })
  after(async () => {
    await server?.close()
  })

  it("solo coach; crea desde temporada con estructura en semanas", async () => {
    const { coachA, athleteA, coachB } = fx.callers
    await assert.rejects(athleteA.seasonTemplates.list({ teamId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.seasonTemplates.list({ teamId }), isTrpc("FORBIDDEN"))
    const t = await coachA.seasonTemplates.createFromSeason({ teamId, seasonId, name: "Plantilla 8 sem", visibility: "personal" })
    templateId = t.id
    assert.equal(t.weeksCount, 8)
    assert.deepEqual(t.structure.phases, [{ kind: "base", startWeek: 0, weeks: 4 }, { kind: "build", startWeek: 4, weeks: 4 }])
    assert.deepEqual(t.structure.events, [{ label: "Final 10K", weekOffset: 7, priority: "A" }])
    assert.equal((await coachA.seasonTemplates.get({ teamId, templateId })).name, "Plantilla 8 sem")
  })

  it("publicar/despublicar, editar y visibilidad", async () => {
    const { coachA } = fx.callers
    assert.equal((await coachA.seasonTemplates.publish({ teamId, templateId })).visibility, "team")
    const u = await coachA.seasonTemplates.unpublish({ teamId, templateId })
    assert.equal(u.visibility, "personal")
    assert.equal(u.publishedAt, null)
    assert.equal((await coachA.seasonTemplates.update({ teamId, templateId, name: "Plantilla v2" })).name, "Plantilla v2")
    assert.ok((await coachA.seasonTemplates.list({ teamId })).some((x) => x.id === templateId))
  })

  it("aplica con fecha de inicio: temporada, fases, evento y asignación con season_id; reintento = error por atleta", async () => {
    const { coachA } = fx.callers
    // Bloque: se arma con una temporada que sí tiene asignación etiquetada
    const { db } = await import("@atleta/db/client")
    const { trainingPlanAssignment } = await import("@atleta/db/schema")
    const { eq } = await import("drizzle-orm")
    const [a] = await db.select().from(trainingPlanAssignment).where(eq(trainingPlanAssignment.planId, planId)).limit(1)
    await db.update(trainingPlanAssignment).set({ seasonId, phase: "base" }).where(eq(trainingPlanAssignment.id, a!.id))
    const t2 = await coachA.seasonTemplates.createFromSeason({ teamId, seasonId, name: "Con bloque", visibility: "team" })
    assert.deepEqual(t2.structure.blocks, [{ planId, startWeek: 0, phase: "base" }])
    assert.ok(t2.publishedAt)

    const newStart = addDays(start, 70)
    const r1 = await coachA.seasonTemplates.applyTemplate({ teamId, templateId: t2.id, athleteIds: [athleteId], anchor: { startDate: newStart } })
    assert.equal(r1.results[0]!.status, "created")
    const created = r1.results[0]! as { seasonId: string; assignmentIds: string[] }
    const detail = await coachA.seasons.get({ teamId, seasonId: created.seasonId })
    assert.equal(detail.templateId, t2.id)
    assert.equal(detail.startDate, newStart)
    assert.equal(detail.phases.length, 2)
    assert.equal(detail.events[0]!.priority, "A")
    const [asg] = await db.select().from(trainingPlanAssignment).where(eq(trainingPlanAssignment.id, created.assignmentIds[0]!))
    assert.equal(asg!.seasonId, created.seasonId)
    assert.equal(asg!.phase, "base")

    const r2 = await coachA.seasonTemplates.applyTemplate({ teamId, templateId: t2.id, athleteIds: [athleteId], anchor: { startDate: newStart } })
    assert.equal(r2.results[0]!.status, "error") // plan ya programado; la temporada del reintento se deshizo
    assert.equal((await coachA.seasons.list({ teamId, athleteId })).filter((s) => s.templateId === t2.id).length, 1)
  })

  it("ancla a la A: el inicio sale hacia atrás; atleta ajeno falla sin afectar al resto", async () => {
    const { coachA } = fx.callers
    const aDate = addDays(start, 200)
    const r = await coachA.seasonTemplates.applyTemplate({ teamId, templateId, athleteIds: [fx.users.coachB.id, athleteId], anchor: { competitionADate: aDate } })
    assert.equal(r.startDate, addDays(aDate, -7 * 7))
    assert.equal(r.results[0]!.status, "error")
    assert.equal(r.results[1]!.status, "created")
    const created = r.results[1]! as { seasonId: string }
    const detail = await coachA.seasons.get({ teamId, seasonId: created.seasonId })
    assert.equal(detail.events.find((e) => e.priority === "A")!.eventDate, aDate)
  })

  it("rechaza ancla A sin competencia A, más de 380 días y atletas de otro equipo", async () => {
    const { coachA, coachB } = fx.callers
    const noA = await coachA.seasons.create({ teamId, athleteId, name: "Sin A", startDate: addDays(start, 400), endDate: addDays(start, 420) })
    const t = await coachA.seasonTemplates.createFromSeason({ teamId, seasonId: noA.id, name: "Sin A", visibility: "personal" })
    await assert.rejects(coachA.seasonTemplates.applyTemplate({ teamId, templateId: t.id, athleteIds: [athleteId], anchor: { competitionADate: addDays(start, 300) } }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachB.seasonTemplates.applyTemplate({ teamId, templateId, athleteIds: [athleteId], anchor: { startDate: start } }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.seasonTemplates.get({ teamId: fx.teams.b.id, templateId }), isTrpc("NOT_FOUND"))
  })

  it("borrar la plantilla conserva lo aplicado (template_id → null)", async () => {
    const { coachA } = fx.callers
    await coachA.seasonTemplates.delete({ teamId, templateId })
    await assert.rejects(coachA.seasonTemplates.get({ teamId, templateId }), isTrpc("NOT_FOUND"))
    assert.ok((await coachA.seasons.list({ teamId, athleteId })).some((s) => s.templateId === null && s.name === "Plantilla v2"))
  })
})
