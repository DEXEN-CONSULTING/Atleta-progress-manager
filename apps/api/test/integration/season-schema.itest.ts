// Esquema de temporada (T4.1, migración 0013): CHECKs, únicos y FKs clave directamente en Postgres.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

describe("esquema de temporada (migración 0013)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  let coachId: string

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
    coachId = fx.users.coachA.id
  })
  after(async () => {
    await server?.close()
  })

  const mkSeason = async (start = "2027-01-01", end = "2027-12-31") => {
    const [{ db }, s] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema")])
    const [row] = await db.insert(s.season).values({ teamId, athleteId, name: "T", startDate: start, endDate: end, createdBy: coachId }).returning()
    return { db, s, row: row! }
  }
  const mkEvent = async (name: string) => {
    const [{ db }, s] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema")])
    const [row] = await db.insert(s.teamEvent).values({ teamId, name, eventDate: "2027-06-01", modality: "triathlon", createdBy: coachId }).returning()
    return row!
  }

  it("season: end >= start y duración <= 380 días", async () => {
    const { db, s } = await mkSeason()
    const bad = (startDate: string, endDate: string) => db.insert(s.season).values({ teamId, athleteId, name: "x", startDate, endDate, createdBy: coachId })
    await assert.rejects(bad("2027-05-02", "2027-05-01"))
    await assert.rejects(bad("2027-01-01", "2028-01-27")) // 391 días
    await bad("2027-01-01", "2028-01-16") // 380 días: ok
  })

  it("season_phase: end >= start y se borra en cascada con la temporada", async () => {
    const { db, s, row } = await mkSeason()
    await assert.rejects(db.insert(s.seasonPhase).values({ seasonId: row.id, kind: "base", startDate: "2027-02-10", endDate: "2027-02-01" }))
    await db.insert(s.seasonPhase).values({ seasonId: row.id, kind: "base", startDate: "2027-02-01", endDate: "2027-03-01" })
    const { eq } = await import("drizzle-orm")
    await db.delete(s.season).where(eq(s.season.id, row.id))
    assert.equal((await db.select().from(s.seasonPhase).where(eq(s.seasonPhase.seasonId, row.id))).length, 0)
  })

  it("season_event: una sola A por temporada; B y C múltiples; PK evita repetir evento", async () => {
    const { db, s, row } = await mkSeason()
    const [e1, e2, e3, e4] = [await mkEvent("e1"), await mkEvent("e2"), await mkEvent("e3"), await mkEvent("e4")]
    await db.insert(s.seasonEvent).values({ seasonId: row.id, eventId: e1.id, priority: "A" })
    await assert.rejects(db.insert(s.seasonEvent).values({ seasonId: row.id, eventId: e2.id, priority: "A" }))
    await db.insert(s.seasonEvent).values([
      { seasonId: row.id, eventId: e2.id, priority: "B" },
      { seasonId: row.id, eventId: e3.id, priority: "C" },
    ])
    await assert.rejects(db.insert(s.seasonEvent).values({ seasonId: row.id, eventId: e4.id, priority: "Z" as never }))
    await assert.rejects(db.insert(s.seasonEvent).values({ seasonId: row.id, eventId: e2.id, priority: "C" }))
    // La A de otro atleta/temporada no choca: la prioridad es por temporada
    const other = await mkSeason()
    await db.insert(s.seasonEvent).values({ seasonId: other.row.id, eventId: e1.id, priority: "A" })
  })

  it("athlete_test: fuerza no permitida; borrar la temporada o las zonas deja el test (set null)", async () => {
    const { db, s, row } = await mkSeason()
    const { eq } = await import("drizzle-orm")
    const base = { teamId, athleteId, kind: "ftp" as const, testDate: "2027-03-01", createdBy: coachId }
    await assert.rejects(db.insert(s.athleteTest).values({ ...base, discipline: "strength" }))
    const [zs] = await db.insert(s.athleteZoneSet).values({ teamId, athleteId, discipline: "bike", zones: [{ zone: 1, hrMin: 100 }], effectiveFrom: "2027-03-01", createdBy: coachId }).returning()
    const [t] = await db.insert(s.athleteTest).values({ ...base, discipline: "bike", seasonId: row.id, zoneSetId: zs!.id }).returning()
    assert.equal(t!.status, "planned")
    await db.delete(s.season).where(eq(s.season.id, row.id))
    await db.delete(s.athleteZoneSet).where(eq(s.athleteZoneSet.id, zs!.id))
    const [after] = await db.select().from(s.athleteTest).where(eq(s.athleteTest.id, t!.id))
    assert.equal(after?.seasonId, null)
    assert.equal(after?.zoneSetId, null)
  })

  it("season_template: weeks_count 1–54; borrar la plantilla deja la temporada (set null)", async () => {
    const [{ db }, s, { eq }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    const structure = { phases: [], blocks: [], events: [] }
    const mk = (weeksCount: number) => db.insert(s.seasonTemplate).values({ teamId, createdBy: coachId, name: "P", weeksCount, structure }).returning()
    await assert.rejects(mk(0))
    await assert.rejects(mk(55))
    const [tpl] = await mk(54)
    const [se] = await db.insert(s.season).values({ teamId, athleteId, name: "T", startDate: "2027-01-01", endDate: "2027-12-01", templateId: tpl!.id, createdBy: coachId }).returning()
    await db.delete(s.seasonTemplate).where(eq(s.seasonTemplate.id, tpl!.id))
    const [after] = await db.select().from(s.season).where(eq(s.season.id, se!.id))
    assert.equal(after?.templateId, null)
  })

  it("training_plan_assignment: season_id/phase opcionales; borrar la temporada no borra la asignación", async () => {
    const { db, s, row } = await mkSeason()
    const { eq } = await import("drizzle-orm")
    const [a] = await db.insert(s.trainingPlanAssignment).values({ teamId, assignedBy: coachId, startDate: "2027-02-01", seasonId: row.id, phase: "build" }).returning()
    await db.delete(s.season).where(eq(s.season.id, row.id))
    const [after] = await db.select().from(s.trainingPlanAssignment).where(eq(s.trainingPlanAssignment.id, a!.id))
    assert.equal(after?.seasonId, null)
    assert.equal(after?.phase, "build")
  })
})
