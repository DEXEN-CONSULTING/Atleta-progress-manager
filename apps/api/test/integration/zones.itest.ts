// Zonas por atleta (P2): router zones.* contra la API real y Postgres, y la conexión con
// estimate/render de @atleta/endurance.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import type { EnduranceContent } from "@atleta/db/schema"
import { estimate, render } from "@atleta/endurance"
import { TRPCError } from "@trpc/server"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, withSports, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const BAD_INPUT = (err: unknown) => err instanceof TRPCError && err.code === "BAD_REQUEST"

const DAY_MS = 86_400_000
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
const today = () => new Date().toISOString().slice(0, 10)

const runZones = (n: number, base = 300) =>
  Array.from({ length: n }, (_, i) => ({ zone: i + 1, paceMin: base - (i + 1) * 20, paceMax: base - i * 20, hrMin: 100 + i * 10, hrMax: 109 + i * 10 }))

describe("zonas por atleta (zones.*)", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let teamId: string
  let athleteId: string

  before(async () => {
    server = await startTestServer()
    fx = await createFixtures(server.baseUrl)
    teamId = fx.teams.a.id
    athleteId = fx.users.athleteA.id
  })

  after(async () => {
    await server?.close()
  })

  it("coach escribe y lee las zonas de su atleta; sin datos devuelve null", async () => {
    const { coachA } = fx.callers
    assert.equal(await coachA.zones.get({ teamId, athleteId, discipline: "run" }), null)
    const saved = await coachA.zones.set({ teamId, athleteId, discipline: "run", zones: runZones(5), reference: { thresholdPaceSecondsPerKm: 300, hrThreshold: 165 } })
    assert.equal(saved.effectiveFrom, today())
    assert.equal(saved.zones.length, 5)
    const got = await coachA.zones.get({ teamId, athleteId, discipline: "run" })
    assert.equal(got?.id, saved.id)
    assert.deepEqual(got?.reference, { thresholdPaceSecondsPerKm: 300, hrThreshold: 165 })
    assert.equal(await coachA.zones.get({ teamId, athleteId, discipline: "bike" }), null)
    // El historial trae la referencia de cada versión (D57)
    const run = (await coachA.zones.list({ teamId, athleteId })).history.find((h) => h.id === saved.id)
    assert.deepEqual(run?.reference, { thresholdPaceSecondsPerKm: 300, hrThreshold: 165 })
  })

  it("el atleta lee las suyas pero no escribe ni lee las de otro", async () => {
    const { athleteA, coachA } = fx.callers
    const mine = await athleteA.zones.get({ teamId, athleteId, discipline: "run" })
    assert.equal(mine?.zones.length, 5)
    const list = await athleteA.zones.list({ teamId, athleteId })
    assert.equal(list.current.length, 1)
    await assert.rejects(athleteA.zones.set({ teamId, athleteId, discipline: "run", zones: runZones(5) }), isTrpc("FORBIDDEN"))
    // Pedir las de otro usuario (aquí el coach) es FORBIDDEN
    await assert.rejects(athleteA.zones.get({ teamId, athleteId: fx.users.coachA.id, discipline: "run" }), isTrpc("FORBIDDEN"))
    await assert.rejects(athleteA.zones.list({ teamId, athleteId: fx.users.coachA.id }), isTrpc("FORBIDDEN"))
    // El coach no se puede dar zonas si no es atleta del equipo
    await assert.rejects(coachA.zones.set({ teamId, athleteId: fx.users.coachA.id, discipline: "run", zones: runZones(5) }), isTrpc("NOT_FOUND"))
  })

  it("coach de otro equipo no lee ni escribe; atleta inexistente en el equipo es NOT_FOUND", async () => {
    const { coachB, coachA } = fx.callers
    await assert.rejects(coachB.zones.get({ teamId, athleteId, discipline: "run" }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.zones.list({ teamId, athleteId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.zones.set({ teamId, athleteId, discipline: "run", zones: runZones(5) }), isTrpc("FORBIDDEN"))
    // Con su propio equipo, el atleta de A no pertenece
    await assert.rejects(coachB.zones.get({ teamId: fx.teams.b.id, athleteId, discipline: "run" }), isTrpc("NOT_FOUND"))
    await assert.rejects(coachB.zones.set({ teamId: fx.teams.b.id, athleteId, discipline: "run", zones: runZones(5) }), isTrpc("NOT_FOUND"))
    // Las zonas están ligadas al equipo: lo del equipo A no se filtra al B
    assert.equal((await coachA.zones.list({ teamId, athleteId })).current.length, 1)
  })

  it("sin deportes de resistencia habilitados: FORBIDDEN en todo", async () => {
    const { coachA } = fx.callers
    await withSports("strength", async () => {
      await assert.rejects(coachA.zones.get({ teamId, athleteId, discipline: "run" }), isTrpc("FORBIDDEN"))
      await assert.rejects(coachA.zones.list({ teamId, athleteId }), isTrpc("FORBIDDEN"))
      await assert.rejects(coachA.zones.set({ teamId, athleteId, discipline: "run", zones: runZones(5) }), isTrpc("FORBIDDEN"))
      await assert.rejects(coachA.zones.template({ discipline: "run", reference: { hrMax: 190 }, zoneCount: 8 }), isTrpc("FORBIDDEN"))
    })
  })

  it("historial: una versión futura no es vigente y el mismo día hace upsert", async () => {
    const { coachA, athleteA } = fx.callers
    const t = today()
    const future = addDays(t, 30)
    const past = addDays(t, -30)

    const futureSet = await coachA.zones.set({ teamId, athleteId, discipline: "bike", zones: [{ zone: 1, powerMin: 0, powerMax: 150 }], effectiveFrom: future })
    // Solo hay una versión futura: hoy no hay vigente, en esa fecha sí
    assert.equal(await coachA.zones.get({ teamId, athleteId, discipline: "bike" }), null)
    assert.equal((await coachA.zones.get({ teamId, athleteId, discipline: "bike", date: future }))?.id, futureSet.id)

    const old = await coachA.zones.set({ teamId, athleteId, discipline: "bike", zones: [{ zone: 1, powerMin: 0, powerMax: 140 }], effectiveFrom: past })
    assert.equal((await coachA.zones.get({ teamId, athleteId, discipline: "bike" }))?.id, old.id)
    // Antes de la primera versión no hay zonas
    assert.equal(await coachA.zones.get({ teamId, athleteId, discipline: "bike", date: addDays(past, -1) }), null)

    // Una versión de hoy gana a la antigua; la futura sigue sin ser vigente
    const todaySet = await coachA.zones.set({ teamId, athleteId, discipline: "bike", zones: [{ zone: 1, powerMin: 0, powerMax: 160 }] })
    assert.equal((await athleteA.zones.get({ teamId, athleteId, discipline: "bike" }))?.id, todaySet.id)

    // Mismo día: upsert, misma fila, zonas nuevas
    const again = await coachA.zones.set({ teamId, athleteId, discipline: "bike", zones: [{ zone: 1, powerMin: 0, powerMax: 170 }, { zone: 2, powerMin: 171, powerMax: 220 }] })
    assert.equal(again.id, todaySet.id)
    const cur = await coachA.zones.get({ teamId, athleteId, discipline: "bike" })
    assert.equal(cur?.zones.length, 2)

    const list = await coachA.zones.list({ teamId, athleteId })
    const bike = list.history.filter((h) => h.discipline === "bike")
    assert.deepEqual(bike.map((h) => h.effectiveFrom), [future, t, past])
    assert.equal(bike[1]!.zoneCount, 2)
    assert.deepEqual(bike.map((h) => h.reference), [null, null, null]) // versiones sin referencia
    assert.equal(list.current.find((c) => c.discipline === "bike")?.id, todaySet.id)
    // Nada de lo anterior se borró
    assert.equal((await coachA.zones.get({ teamId, athleteId, discipline: "bike", date: past }))?.id, old.id)
  })

  it("zod rechaza 0 y 11 zonas, huecos, min > max, fuerza y fecha mala", async () => {
    const { coachA } = fx.callers
    const set = (over: object) => coachA.zones.set({ teamId, athleteId, discipline: "run", zones: runZones(5), ...over } as never)
    await assert.rejects(set({ zones: [] }), BAD_INPUT)
    await assert.rejects(set({ zones: runZones(11) }), BAD_INPUT)
    await assert.rejects(set({ zones: [{ zone: 1, hrMin: 100, hrMax: 110 }, { zone: 3, hrMin: 111, hrMax: 120 }] }), BAD_INPUT)
    await assert.rejects(set({ zones: [{ zone: 1, hrMin: 150, hrMax: 140 }] }), BAD_INPUT)
    await assert.rejects(set({ zones: [{ zone: 1 }] }), BAD_INPUT)
    await assert.rejects(set({ discipline: "strength" }), BAD_INPUT)
    await assert.rejects(set({ effectiveFrom: "2026-02-30" }), BAD_INPUT)
    // Nada se guardó con los intentos fallidos: el run sigue en 5 zonas
    assert.equal((await coachA.zones.get({ teamId, athleteId, discipline: "run" }))?.zones.length, 5)
    // 10 zonas es el máximo permitido
    const r = await set({ discipline: "swim", zones: Array.from({ length: 10 }, (_, i) => ({ zone: i + 1, paceMin: 60 + i * 5, paceMax: 64 + i * 5 })) })
    assert.equal(r.zones.length, 10)
    // La BD también rechaza fuerza (CHECK), aunque se salte el router
    const [{ db }, { athleteZoneSet }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema")])
    await assert.rejects(db.insert(athleteZoneSet).values({ teamId, athleteId, discipline: "strength", zones: [{ zone: 1, hrMin: 100 }], effectiveFrom: today(), createdBy: fx.users.coachA.id }))
  })

  it("fecha fuera de 1900–2100 es BAD_REQUEST (no 500) en get y set", async () => {
    const { coachA } = fx.callers
    await assert.rejects(coachA.zones.get({ teamId, athleteId, discipline: "run", date: "0000-01-01" }), BAD_INPUT)
    await assert.rejects(coachA.zones.set({ teamId, athleteId, discipline: "run", zones: runZones(5), effectiveFrom: "0000-01-01" }), BAD_INPUT)
  })

  it("coach selfAthlete lee y escribe sus zonas, con zonas distintas por equipo", async () => {
    const { coachA } = fx.callers
    const me = fx.users.coachA.id
    await assert.rejects(coachA.zones.get({ teamId, athleteId: me, discipline: "run" }), isTrpc("NOT_FOUND"))
    const [{ db }, { team }, { inArray }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema"), import("drizzle-orm")])
    const teamC = await coachA.teams.create({ name: "Equipo C" })
    // Plazas de atleta suficientes para el auto-entrenamiento
    await db.update(team).set({ maxAthletes: 10 }).where(inArray(team.id, [teamId, teamC.id]))
    await coachA.teams.toggleSelfTraining({ teamId, enabled: true })
    await coachA.teams.toggleSelfTraining({ teamId: teamC.id, enabled: true })

    await coachA.zones.set({ teamId, athleteId: me, discipline: "run", zones: runZones(5) })
    await coachA.zones.set({ teamId: teamC.id, athleteId: me, discipline: "run", zones: runZones(3) })
    assert.equal((await coachA.zones.get({ teamId, athleteId: me, discipline: "run" }))?.zones.length, 5)
    assert.equal((await coachA.zones.get({ teamId: teamC.id, athleteId: me, discipline: "run" }))?.zones.length, 3)
    assert.equal((await coachA.zones.list({ teamId: teamC.id, athleteId: me })).history.length, 1)
    // El atleta del equipo A no ve las zonas del coach en A
    await assert.rejects(fx.callers.athleteA.zones.get({ teamId, athleteId: me, discipline: "run" }), isTrpc("FORBIDDEN"))
  })

  it("template devuelve 8 zonas por defecto y admite 7 y 5", async () => {
    const { coachA } = fx.callers
    const t8 = await coachA.zones.template({ discipline: "run", reference: { thresholdPaceSecondsPerKm: 300, hrMax: 190 } })
    assert.equal(t8.length, 8)
    assert.equal((await coachA.zones.template({ discipline: "bike", reference: { ftp: 250 }, zoneCount: 7 })).length, 7)
    assert.equal((await coachA.zones.template({ discipline: "swim", reference: { cssSecondsPer100m: 90 }, zoneCount: 5 })).length, 5)
    await assert.rejects(coachA.zones.template({ discipline: "bike", reference: {}, zoneCount: 8 }), BAD_INPUT)
    await assert.rejects(coachA.zones.template({ discipline: "bike", reference: { ftp: 1501 }, zoneCount: 8 }), BAD_INPUT)
    await assert.rejects(coachA.zones.template({ discipline: "run", reference: { hrMax: 190 }, zoneCount: 6 as never }), BAD_INPUT)
    // La plantilla es válida para guardarla tal cual con `set`
    const saved = await coachA.zones.set({ teamId, athleteId, discipline: "run", zones: t8, effectiveFrom: addDays(today(), -5) })
    assert.equal(saved.zones.length, 8)
  })

  it("las zonas vigentes alimentan a estimate y render (ritmo de la zona, no estimado)", async () => {
    const { coachA } = fx.callers
    const { getEffectiveZones } = await import("../../src/services/athlete-zones")
    await coachA.zones.set({ teamId, athleteId, discipline: "run", zones: [{ zone: 1, paceMin: 280, paceMax: 320, label: "Fácil" }, { zone: 2, paceMin: 240, paceMax: 279 }], effectiveFrom: addDays(today(), 1) })
    const eff = await getEffectiveZones(athleteId, teamId, "run", addDays(today(), 1))
    assert.ok(eff)
    const content: EnduranceContent = {
      v: 2,
      format: "endurance",
      discipline: "run",
      steps: [{ type: "step", id: "00000000-0000-4000-8000-000000000001", phase: "main", measure: { kind: "distance", meters: 5000 }, target: { zone: 1 } }],
    }
    const withZones = estimate(content, eff.zones)
    assert.equal(withZones.estimated, false)
    assert.equal(withZones.durationSeconds, 5 * 300) // ritmo medio de la zona 1: 300 s/km
    assert.equal(estimate(content).estimated, true)
    assert.ok(render(content, eff.zones).length > 0)
  })
})
