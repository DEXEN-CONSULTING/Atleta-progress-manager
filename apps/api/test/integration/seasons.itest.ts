// Temporada (T4.2): routers seasons.*, events.* y tests.* contra la API real y Postgres.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const BAD = isTrpc("BAD_REQUEST")

describe("temporada (seasons/events/tests)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string
  let seasonId: string

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
  })
  after(async () => {
    await server?.close()
  })

  const base = () => ({ teamId, athleteId, name: "Temporada 2027", startDate: "2027-01-01", endDate: "2027-12-31" })

  it("coach crea con fases ordenadas; el atleta no puede escribir; otro equipo no ve nada", async () => {
    const { coachA, coachB, athleteA } = fx.callers
    const s = await coachA.seasons.create({
      ...base(),
      phases: [
        { kind: "build", startDate: "2027-04-01", endDate: "2027-06-30" },
        { kind: "base", startDate: "2027-01-01", endDate: "2027-03-31" },
      ],
    })
    seasonId = s.id
    assert.deepEqual(s.phases.map((p) => p.kind), ["base", "build"])
    await assert.rejects(athleteA.seasons.create(base()), isTrpc("FORBIDDEN"))
    await assert.rejects(athleteA.seasons.archive({ teamId, seasonId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.seasons.get({ teamId, seasonId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.seasons.create({ ...base(), teamId: fx.teams.b.id }), isTrpc("NOT_FOUND")) // atleta de otro equipo
  })

  it("el atleta lee solo lo suyo", async () => {
    const { coachA, athleteA } = fx.callers
    assert.equal((await athleteA.seasons.get({ teamId, seasonId })).id, seasonId)
    assert.ok((await athleteA.seasons.list({ teamId })).some((s) => s.id === seasonId))
    await assert.rejects(athleteA.seasons.list({ teamId, athleteId: fx.users.coachA.id }), isTrpc("FORBIDDEN"))
    assert.ok((await coachA.seasons.list({ teamId, athleteId })).length >= 1)
  })

  it("fases: traslape, fuera de rango y fechas de temporada inválidas", async () => {
    const { coachA } = fx.callers
    await assert.rejects(coachA.seasons.upsertPhase({ teamId, seasonId, phase: { kind: "specific", startDate: "2027-06-30", endDate: "2027-08-01" } }), BAD)
    await assert.rejects(coachA.seasons.upsertPhase({ teamId, seasonId, phase: { kind: "specific", startDate: "2027-12-01", endDate: "2028-01-05" } }), BAD)
    await assert.rejects(coachA.seasons.setPhases({ teamId, seasonId, phases: [{ kind: "base", startDate: "2027-01-01", endDate: "2027-05-01" }, { kind: "build", startDate: "2027-05-01", endDate: "2027-06-01" }] }), BAD)
    await assert.rejects(coachA.seasons.create({ ...base(), endDate: "2028-02-01" }), BAD)
    const phases = await coachA.seasons.upsertPhase({ teamId, seasonId, phase: { kind: "specific", startDate: "2027-07-01", endDate: "2027-08-31" } })
    assert.deepEqual(phases.map((p) => p.kind), ["base", "build", "specific"])
    // Editar una fase existente sin chocar consigo misma
    const build = phases.find((p) => p.kind === "build")!
    await coachA.seasons.upsertPhase({ teamId, seasonId, phaseId: build.id, phase: { kind: "build", startDate: "2027-04-01", endDate: "2027-06-15" } })
    // Acortar la temporada dejando una fase fuera falla
    await assert.rejects(coachA.seasons.update({ teamId, seasonId, endDate: "2027-07-15" }), BAD)
    const after = await coachA.seasons.removePhase({ teamId, seasonId, phaseId: phases.find((p) => p.kind === "specific")!.id })
    assert.equal(after.length, 2)
  })

  it("competencias: una sola A por temporada, B/C libres, cambio de prioridad", async () => {
    const { coachA, athleteA } = fx.callers
    const mk = (name: string, eventDate: string) => coachA.events.create({ teamId, name, eventDate, modality: "triathlon", distanceLabel: "70.3" })
    const [e1, e2, e3] = [await mk("Mundial", "2027-09-10"), await mk("Regional", "2027-06-01"), await mk("Local", "2027-04-20")]
    await coachA.events.assign({ teamId, seasonId, eventId: e1.id, priority: "A" })
    await assert.rejects(coachA.events.assign({ teamId, seasonId, eventId: e2.id, priority: "A" }), isTrpc("CONFLICT"))
    await coachA.events.assign({ teamId, seasonId, eventId: e2.id, priority: "B" })
    await coachA.events.assign({ teamId, seasonId, eventId: e3.id, priority: "C" })
    // La misma A puede reasignarse; bajarla libera el lugar
    await coachA.events.assign({ teamId, seasonId, eventId: e1.id, priority: "A" })
    await coachA.events.assign({ teamId, seasonId, eventId: e1.id, priority: "B" })
    await coachA.events.assign({ teamId, seasonId, eventId: e2.id, priority: "A" })
    const detail = await coachA.seasons.get({ teamId, seasonId })
    assert.deepEqual(detail.events.map((e) => e.name), ["Local", "Regional", "Mundial"]) // por fecha
    assert.equal(detail.events.filter((e) => e.priority === "A").length, 1)
    // Lista del coach con nº de atletas; el atleta ve solo lo suyo y no puede escribir
    const list = await coachA.events.list({ teamId })
    assert.equal(list.find((e) => e.id === e1.id)?.athleteCount, 1)
    const unlinked = await mk("Sin atletas", "2027-10-01")
    assert.equal((await coachA.events.list({ teamId })).find((e) => e.id === unlinked.id)?.athleteCount, 0)
    const mine = await athleteA.events.list({ teamId })
    assert.ok(!mine.some((e) => e.id === unlinked.id) && mine.some((e) => e.id === e1.id))
    await assert.rejects(athleteA.events.create({ teamId, name: "x", eventDate: "2027-01-01", modality: "run" }), isTrpc("FORBIDDEN"))
    await assert.rejects(athleteA.events.assign({ teamId, seasonId, eventId: e1.id, priority: "C" }), isTrpc("FORBIDDEN"))
    await coachA.events.unassign({ teamId, seasonId, eventId: e1.id })
    await coachA.events.update({ teamId, eventId: e3.id, name: "Local 10K", modality: "run" })
    await coachA.events.delete({ teamId, eventId: e3.id })
    assert.equal((await coachA.seasons.get({ teamId, seasonId })).events.length, 1)
    await assert.rejects(coachA.events.update({ teamId, eventId: e3.id, name: "x" }), isTrpc("NOT_FOUND"))
  })

  it("tests: programar, registrar resultado, fuerza prohibida, cancelar", async () => {
    const { coachA, athleteA } = fx.callers
    const t = await coachA.tests.schedule({ teamId, athleteId, seasonId, discipline: "bike", kind: "ftp", testDate: "2027-03-10" })
    assert.equal(t.status, "planned")
    await assert.rejects(coachA.tests.schedule({ teamId, athleteId, discipline: "strength" as never, kind: "other", testDate: "2027-03-10" }))
    await assert.rejects(coachA.tests.recordResult({ teamId, testId: t.id, result: { hrMax: 190 } }), BAD) // falta ftp
    const done = await coachA.tests.recordResult({ teamId, testId: t.id, result: { ftp: 260 }, testDate: "2027-03-12" })
    assert.equal(done.status, "done")
    assert.equal(done.testDate, "2027-03-12")
    assert.equal(done.result?.ftp, 260)
    assert.equal(done.zoneSetId, null)
    await assert.rejects(coachA.tests.cancel({ teamId, testId: t.id }), BAD)
    const t2 = await coachA.tests.schedule({ teamId, athleteId, discipline: "run", kind: "threshold_pace", testDate: "2027-05-01" })
    assert.equal((await coachA.tests.cancel({ teamId, testId: t2.id })).status, "cancelled")
    await assert.rejects(coachA.tests.recordResult({ teamId, testId: t2.id, result: { thresholdPaceSecondsPerKm: 270 } }), BAD)
    // Lectura: el atleta ve lo suyo; la temporada incluye sus tests
    assert.equal((await athleteA.tests.list({ teamId })).length, 2)
    assert.equal((await athleteA.tests.get({ teamId, testId: t.id })).id, t.id)
    await assert.rejects(athleteA.tests.schedule({ teamId, athleteId, discipline: "run", kind: "other", testDate: "2027-05-01" }), isTrpc("FORBIDDEN"))
    await assert.rejects(athleteA.tests.recordResult({ teamId, testId: t.id, result: { ftp: 300 } }), isTrpc("FORBIDDEN"))
    assert.equal((await coachA.seasons.get({ teamId, seasonId })).tests.length, 1)
    // Temporada de otro atleta
    const other = await coachA.seasons.create({ ...base(), athleteId: fx.users.coachA.id }).catch((e) => e)
    assert.ok(other instanceof TRPCError) // el coach no es atleta del equipo salvo selfAthlete
  })

  it("archivar y aislamiento entre equipos", async () => {
    const { coachA, coachB } = fx.callers
    assert.equal((await coachA.seasons.archive({ teamId, seasonId })).status, "archived")
    assert.equal((await coachA.seasons.list({ teamId, status: "archived" })).length, 1)
    await assert.rejects(coachB.events.list({ teamId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.tests.list({ teamId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.seasons.update({ teamId: fx.teams.b.id, seasonId, name: "x" }), isTrpc("NOT_FOUND"))
  })

  it("athleteTimeline trae temporadas traslapadas con fases y competencias; fuera de rango, ninguna", async () => {
    const { coachA } = fx.callers
    const s = await coachA.seasons.create({ ...base(), name: "Temporada timeline", startDate: "2031-01-04", endDate: "2031-06-30", phases: [{ kind: "base", startDate: "2031-01-04", endDate: "2031-03-01" }] })
    const ev = await coachA.events.create({ teamId, name: "Meta 2031", eventDate: "2031-06-15", modality: "triathlon", distanceLabel: "70.3" })
    await coachA.events.assign({ teamId, seasonId: s.id, eventId: ev.id, priority: "A" })
    const tl = await coachA.sessions.athleteTimeline({ teamId, athleteId, from: "2030-12-01", to: "2031-02-01" })
    const found = tl.seasons.find((x) => x.id === s.id)
    assert.ok(found)
    assert.deepEqual([found.phases.map((p) => p.kind), found.events.map((e) => [e.name, e.priority]), found.mesocycles.length], [["base"], [["Meta 2031", "A"]], 0])
    assert.ok(tl.weeks.some((w) => w.weekStart === "2031-01-27"))
    const none = await coachA.sessions.athleteTimeline({ teamId, athleteId, from: "2032-01-05", to: "2032-02-01" })
    assert.ok(!none.seasons.some((x) => x.id === s.id))
  })
})
