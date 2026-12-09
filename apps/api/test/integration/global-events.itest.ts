// Eventos globales (flag `events`): visibilidad pública / de equipo / de un atleta, quién edita, inscripción de atletas
// propios, filtros del listado y el rango del calendario del equipo.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const PIXEL = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ=="
const TODAY = "2026-12-08"

describe("globalEvents", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamA: string
  let teamB: string
  let athleteId: string
  let pub: string
  let priv: string
  let solo: string

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamA = fx.teams.a.id
    teamB = fx.teams.b.id
    athleteId = fx.users.athleteA.id
  })
  after(async () => { await server?.close() })

  it("crea un evento público de varios días con etiquetas e imagen; el listado trae la miniatura, no la imagen grande", async () => {
    const { coachA } = fx.callers
    const r = await coachA.globalEvents.create({
      teamId: teamA, name: "  Triatlón de Mazatlán ", description: "Sede en la marina", startDate: "2026-12-12", endDate: "2026-12-14",
      visibility: "public", tags: ["Triathlon", "triathlon", "Nacional"], imageDataUrl: PIXEL, imageThumbDataUrl: PIXEL,
    })
    pub = r.id
    const list = await coachA.globalEvents.list({ teamId: teamA, localDate: TODAY })
    const e = list.find((x) => x.id === pub)!
    assert.equal(e.name, "Triatlón de Mazatlán")
    assert.deepEqual(e.tags, ["triathlon", "Nacional"])
    assert.equal(e.authorName, "Coach A")
    assert.equal(e.teamName, "Equipo A")
    assert.equal(e.imageThumbDataUrl, PIXEL)
    assert.equal("imageDataUrl" in e, false)
    assert.equal("description" in e, false)
    const d = await coachA.globalEvents.get({ teamId: teamA, eventId: pub })
    assert.equal(d.description, "Sede en la marina")
    assert.equal(d.imageDataUrl, PIXEL)
    assert.equal(d.isOwnerTeam, true)
  })

  it("otro equipo ve el público (sin poder editarlo) y no ve los privados", async () => {
    const { coachA, coachB } = fx.callers
    priv = (await coachA.globalEvents.create({ teamId: teamA, name: "Evaluación grupal", startDate: "2026-12-20", endDate: "2026-12-20", visibility: "team" })).id
    const seenByB = await coachB.globalEvents.list({ teamId: teamB, localDate: TODAY })
    assert.ok(seenByB.some((e) => e.id === pub))
    assert.ok(!seenByB.some((e) => e.id === priv))
    await assert.rejects(coachB.globalEvents.get({ teamId: teamB, eventId: priv }), isTrpc("NOT_FOUND"))
    const d = await coachB.globalEvents.get({ teamId: teamB, eventId: pub })
    assert.equal(d.isOwnerTeam, false)
    await assert.rejects(coachB.globalEvents.update({ teamId: teamB, eventId: pub, name: "Mío" }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.globalEvents.delete({ teamId: teamB, eventId: pub }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.globalEvents.enroll({ teamId: teamB, eventId: priv, athleteIds: [athleteId] }), isTrpc("NOT_FOUND"))
  })

  it("rechaza fechas inválidas, imagen sin miniatura, atleta de otro equipo y a un atleta como autor", async () => {
    const { coachA, athleteA } = fx.callers
    const base = { teamId: teamA, name: "X", startDate: "2026-12-12", endDate: "2026-12-14" }
    await assert.rejects(coachA.globalEvents.create({ ...base, endDate: "2026-12-11" }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.globalEvents.create({ ...base, endDate: "2027-12-14" }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.globalEvents.create({ ...base, imageDataUrl: PIXEL }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.globalEvents.create({ ...base, visibility: "athlete" }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.globalEvents.create({ ...base, visibility: "athlete", athleteId: fx.users.coachB.id }), isTrpc("NOT_FOUND"))
    await assert.rejects(athleteA.globalEvents.create(base), isTrpc("FORBIDDEN"))
    await assert.rejects(athleteA.globalEvents.list({ teamId: teamA, localDate: TODAY }), isTrpc("FORBIDDEN"))
  })

  it("inscribe y desinscribe atletas propios (idempotente) y rechaza atletas ajenos", async () => {
    const { coachA, coachB } = fx.callers
    await coachA.globalEvents.enroll({ teamId: teamA, eventId: pub, athleteIds: [athleteId] })
    await coachA.globalEvents.enroll({ teamId: teamA, eventId: pub, athleteIds: [athleteId] })
    assert.deepEqual((await coachA.globalEvents.get({ teamId: teamA, eventId: pub })).enrolledAthleteIds, [athleteId])
    assert.equal((await coachA.globalEvents.list({ teamId: teamA, localDate: TODAY })).find((e) => e.id === pub)!.enrolledCount, 1)
    // Equipo B no ve a los inscritos de A ni puede inscribir al atleta de A
    assert.deepEqual((await coachB.globalEvents.get({ teamId: teamB, eventId: pub })).enrolledAthleteIds, [])
    await assert.rejects(coachB.globalEvents.enroll({ teamId: teamB, eventId: pub, athleteIds: [athleteId] }), isTrpc("NOT_FOUND"))
    await coachA.globalEvents.unenroll({ teamId: teamA, eventId: pub, athleteIds: [athleteId] })
    assert.deepEqual((await coachA.globalEvents.get({ teamId: teamA, eventId: pub })).enrolledAthleteIds, [])
    await coachA.globalEvents.enroll({ teamId: teamA, eventId: pub, athleteIds: [athleteId] })
  })

  it("un evento para un atleta lo deja inscrito y no admite a otros ni quitarlo", async () => {
    const { coachA } = fx.callers
    solo = (await coachA.globalEvents.create({ teamId: teamA, name: "Prueba de esfuerzo", startDate: "2026-12-09", endDate: "2026-12-09", visibility: "athlete", athleteId })).id
    const d = await coachA.globalEvents.get({ teamId: teamA, eventId: solo })
    assert.deepEqual(d.enrolledAthleteIds, [athleteId])
    assert.equal(d.athleteId, athleteId)
    await assert.rejects(coachA.globalEvents.unenroll({ teamId: teamA, eventId: solo, athleteIds: [athleteId] }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachA.globalEvents.enroll({ teamId: teamA, eventId: solo, athleteIds: [fx.users.coachA.id] }), isTrpc("NOT_FOUND"))
  })

  it("filtros del listado: texto sin acentos, ámbito, etiquetas, próximos y pasados", async () => {
    const { coachA, coachB } = fx.callers
    const names = async (o: Record<string, unknown>) => (await coachA.globalEvents.list({ teamId: teamA, localDate: TODAY, ...o } as never)).map((e) => e.name)
    assert.deepEqual(await names({ query: "TRIATLON" }), ["Triatlón de Mazatlán"])
    assert.deepEqual(await names({ tags: ["Nacional"] }), ["Triatlón de Mazatlán"])
    assert.deepEqual(await names({ tags: ["run", "triathlon"] }), ["Triatlón de Mazatlán"])
    assert.deepEqual(await names({ scope: "public" }), ["Triatlón de Mazatlán"])
    assert.equal((await names({ scope: "mine" })).length, 3)
    const past = await coachA.globalEvents.create({ teamId: teamA, name: "Copa vieja", startDate: "2026-11-01", endDate: "2026-11-02", tags: ["run"] })
    assert.ok(!(await names({})).includes("Copa vieja"))
    assert.deepEqual(await names({ when: "past" }), ["Copa vieja"])
    assert.ok((await names({ when: "all" })).includes("Copa vieja"))
    // Orden: el que está más cerca primero
    assert.deepEqual((await names({})).slice(0, 2), ["Prueba de esfuerzo", "Triatlón de Mazatlán"])
    await coachA.globalEvents.delete({ teamId: teamA, eventId: past.id })
    assert.deepEqual(await coachB.globalEvents.list({ teamId: teamB, localDate: TODAY }).then((l) => l.map((e) => e.name)), ["Triatlón de Mazatlán"])
  })

  it("teamRange: inscripciones del equipo que tocan el rango, con tope de días", async () => {
    const { coachA, coachB } = fx.callers
    const r = await coachA.globalEvents.teamRange({ teamId: teamA, from: "2026-12-14", to: "2026-12-20" })
    assert.deepEqual(r.map((x) => [x.name, x.athleteId]), [["Triatlón de Mazatlán", athleteId]])
    assert.deepEqual(await coachA.globalEvents.teamRange({ teamId: teamA, from: "2026-12-15", to: "2026-12-21" }), [])
    assert.deepEqual((await coachA.globalEvents.teamRange({ teamId: teamA, from: "2026-12-07", to: "2026-12-13" })).map((x) => x.name), ["Prueba de esfuerzo", "Triatlón de Mazatlán"])
    assert.deepEqual(await coachB.globalEvents.teamRange({ teamId: teamB, from: "2026-12-07", to: "2026-12-13" }), [])
    await assert.rejects(coachA.globalEvents.teamRange({ teamId: teamA, from: "2026-12-01", to: "2027-03-01" }), isTrpc("BAD_REQUEST"))
    await assert.rejects(coachB.globalEvents.teamRange({ teamId: teamA, from: "2026-12-07", to: "2026-12-13" }), isTrpc("FORBIDDEN"))
  })

  it("editar: parcial, quitar la imagen y cambiar la visibilidad (retira inscripciones de otros equipos)", async () => {
    const { coachA, coachB } = fx.callers
    // Un atleta del equipo B se inscribe al público
    const { signUp } = await import("./fixtures")
    const u = await signUp(server.baseUrl, "atleta-b-eventos@test.local", "Atleta B")
    const { db } = await import("@atleta/db/client")
    const { team, teamMember, globalEventEnrollment } = await import("@atleta/db/schema")
    const { eq } = await import("drizzle-orm")
    await db.update(team).set({ maxAthletes: 4 }).where(eq(team.id, teamB))
    await db.insert(teamMember).values({ teamId: teamB, userId: u.id, role: "athlete" })
    await coachB.globalEvents.enroll({ teamId: teamB, eventId: pub, athleteIds: [u.id] })
    assert.equal((await db.select().from(globalEventEnrollment).where(eq(globalEventEnrollment.eventId, pub))).length, 2)

    await coachA.globalEvents.update({ teamId: teamA, eventId: pub, imageDataUrl: null, imageThumbDataUrl: null, description: null })
    const d = await coachA.globalEvents.get({ teamId: teamA, eventId: pub })
    assert.equal(d.imageDataUrl, null)
    assert.equal(d.description, null)
    assert.equal(d.name, "Triatlón de Mazatlán")
    assert.deepEqual(d.tags, ["triathlon", "Nacional"])

    await coachA.globalEvents.update({ teamId: teamA, eventId: pub, visibility: "team" })
    const rows = await db.select().from(globalEventEnrollment).where(eq(globalEventEnrollment.eventId, pub))
    assert.deepEqual(rows.map((r) => r.athleteId), [athleteId])
    await assert.rejects(coachB.globalEvents.get({ teamId: teamB, eventId: pub }), isTrpc("NOT_FOUND"))
    // De atleta a equipo suelta al atleta del evento
    await coachA.globalEvents.update({ teamId: teamA, eventId: solo, visibility: "team" })
    assert.equal((await coachA.globalEvents.get({ teamId: teamA, eventId: solo })).athleteId, null)
    // Fecha de fin antes del inicio en una edición parcial usa la fecha guardada
    await assert.rejects(coachA.globalEvents.update({ teamId: teamA, eventId: pub, endDate: "2026-12-01" }), isTrpc("BAD_REQUEST"))
  })

  it("eliminar borra las inscripciones en cascada", async () => {
    const { coachA } = fx.callers
    await coachA.globalEvents.delete({ teamId: teamA, eventId: pub })
    assert.deepEqual(await coachA.globalEvents.teamRange({ teamId: teamA, from: "2026-12-07", to: "2026-12-13" }).then((r) => r.map((x) => x.name)), ["Prueba de esfuerzo"])
    await assert.rejects(coachA.globalEvents.get({ teamId: teamA, eventId: pub }), isTrpc("NOT_FOUND"))
  })
})
