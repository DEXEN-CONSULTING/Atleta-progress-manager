// Modelo de carga del equipo (T0.4): router loadModel.* contra la API real y Postgres.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import { createFixtures, type Fixtures } from "./fixtures"
import { integrationSkip, startTestServer, withSports, type TestServer } from "./setup"

const isTrpc = (code: TRPCError["code"]) => (err: unknown) => err instanceof TRPCError && err.code === code
const BAD_INPUT = isTrpc("BAD_REQUEST")
const today = () => new Date().toISOString().slice(0, 10)
const DAY_MS = 86_400_000
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)

const factors = { swim: 1, bike: 0.9, run: 1.1 }
const model5 = { method: "eco" as const, zoneCount: 5 as const, zoneScores: [1, 2, 4, 8, 16], disciplineFactors: factors }
const runZones = (n: number) => Array.from({ length: n }, (_, i) => ({ zone: i + 1, hrMin: 100 + i * 10, hrMax: 109 + i * 10 }))

describe("modelo de carga del equipo (loadModel.*)", { skip: integrationSkip }, () => {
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

  it("sin filas devuelve sRPE y model null", async () => {
    const r = await fx.callers.coachA.loadModel.get({ teamId })
    assert.equal(r.method, "srpe")
    assert.equal(r.model, null)
    assert.deepEqual(r.versions, [])
  })

  it("coach guarda; vigente por fecha; el mismo día reemplaza; futura no es vigente", async () => {
    const { coachA, athleteA } = fx.callers
    const saved = await coachA.loadModel.set({ teamId, ...model5 })
    assert.equal(saved.effectiveFrom, today())
    // Mismo día: reemplaza (misma fila), no agrega
    const again = await coachA.loadModel.set({ teamId, ...model5, zoneScores: [1, 2, 4, 8, 20] })
    assert.equal(again.id, saved.id)
    // Versión futura: no vigente hoy, sí a su fecha
    const future = addDays(today(), 30)
    const fut = await coachA.loadModel.set({ teamId, ...model5, method: "srpe", effectiveFrom: future })
    const now = await coachA.loadModel.get({ teamId })
    assert.equal(now.model?.id, saved.id)
    assert.deepEqual(now.model?.zoneScores, [1, 2, 4, 8, 20])
    assert.equal(now.versions.length, 2)
    const later = await coachA.loadModel.get({ teamId, date: future })
    assert.equal(later.model?.id, fut.id)
    assert.equal(later.method, "srpe")
    // El atleta del equipo puede leer pero no escribir
    assert.equal((await athleteA.loadModel.get({ teamId })).model?.id, saved.id)
    await assert.rejects(athleteA.loadModel.set({ teamId, ...model5 }), isTrpc("FORBIDDEN"))
  })

  it("validación del servicio: longitud, rangos, decrecientes, nº de zonas", async () => {
    const { coachA } = fx.callers
    const bad = (over: object) => assert.rejects(coachA.loadModel.set({ teamId, ...model5, ...over } as never), BAD_INPUT)
    await bad({ zoneScores: [1, 2, 4, 8] })
    await bad({ zoneScores: [1, 2, 4, 8, 51] })
    await bad({ zoneScores: [1, 4, 2, 8, 16] })
    await bad({ zoneCount: 6, zoneScores: [1, 2, 3, 4, 5, 6] })
    await bad({ disciplineFactors: { swim: 0, bike: 1, run: 1 } })
  })

  it("CHECKs de la tabla y unique por (equipo, fecha)", async () => {
    const [{ db }, { teamLoadModel }] = await Promise.all([import("@atleta/db/client"), import("@atleta/db/schema")])
    const row = { teamId, method: "eco" as const, disciplineFactors: factors, createdBy: fx.users.coachA.id }
    const fails = (v: object) => assert.rejects(db.insert(teamLoadModel).values({ ...row, ...v } as never))
    await fails({ zoneCount: 6, zoneScores: [1, 2, 3, 4, 5, 6], effectiveFrom: "2020-01-01" })
    await fails({ zoneCount: 5, zoneScores: [1, 2, 3], effectiveFrom: "2020-01-01" })
    await fails({ zoneCount: 5, zoneScores: { a: 1 }, effectiveFrom: "2020-01-01" })
    await db.insert(teamLoadModel).values({ ...row, zoneCount: 5, zoneScores: [1, 2, 3, 4, 5], effectiveFrom: "2020-01-01" })
    await fails({ zoneCount: 5, zoneScores: [1, 2, 3, 4, 5], effectiveFrom: "2020-01-01" })
  })

  it("sin deportes de resistencia habilitados: FORBIDDEN en todo; no coach / otro equipo: FORBIDDEN", async () => {
    const { coachA, coachB, athleteA } = fx.callers
    await withSports("strength", async () => {
      await assert.rejects(coachA.loadModel.get({ teamId }), isTrpc("FORBIDDEN"))
      await assert.rejects(coachA.loadModel.set({ teamId, ...model5 }), isTrpc("FORBIDDEN"))
      await assert.rejects(coachA.loadModel.previewZoneChange({ teamId, zoneCount: 7 }), isTrpc("FORBIDDEN"))
      await assert.rejects(coachA.loadModel.remap({ teamId, zoneCount: 7 }), isTrpc("FORBIDDEN"))
    })
    await assert.rejects(coachB.loadModel.get({ teamId }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.loadModel.set({ teamId, ...model5 }), isTrpc("FORBIDDEN"))
    await assert.rejects(coachB.loadModel.remap({ teamId, zoneCount: 7 }), isTrpc("FORBIDDEN"))
    await assert.rejects(athleteA.loadModel.previewZoneChange({ teamId, zoneCount: 7 }), isTrpc("FORBIDDEN"))
    await assert.rejects(athleteA.loadModel.remap({ teamId, zoneCount: 7 }), isTrpc("FORBIDDEN"))
  })

  it("previewZoneChange es de solo lectura; remap crea versión reinterpolada y no toca athlete_zone_set", async () => {
    const { coachA } = fx.callers
    await coachA.zones.set({ teamId, athleteId, discipline: "run", zones: runZones(5) })
    const zonesBefore = await coachA.zones.list({ teamId, athleteId })
    const versionsBefore = (await coachA.loadModel.get({ teamId })).versions.length

    const preview = await coachA.loadModel.previewZoneChange({ teamId, zoneCount: 7 })
    assert.equal(preview.newZoneCount, 7)
    assert.equal(preview.reinterpolatedScores?.length, 7)
    const a = preview.affectedAthletes.find((x) => x.athleteId === athleteId)
    assert.deepEqual(a?.versions.map((v) => [v.discipline, v.zoneCount]), [["run", 5]])
    // Con 5 zonas nadie queda afectado
    assert.equal((await coachA.loadModel.previewZoneChange({ teamId, zoneCount: 5 })).affectedAthletes.find((x) => x.athleteId === athleteId), undefined)
    assert.equal((await coachA.loadModel.get({ teamId })).versions.length, versionsBefore)

    const remapped = await coachA.loadModel.remap({ teamId, zoneCount: 7 })
    assert.equal(remapped.zoneCount, 7)
    assert.equal(remapped.zoneScores.length, 7)
    assert.equal(remapped.method, "eco")
    assert.deepEqual(remapped.disciplineFactors, factors)
    assert.equal((await coachA.loadModel.get({ teamId })).model?.zoneCount, 7)

    // Las zonas del atleta siguen intactas (V46)
    const zonesAfter = await coachA.zones.list({ teamId, athleteId })
    assert.deepEqual(zonesAfter.history.map((h) => [h.id, h.zoneCount]), zonesBefore.history.map((h) => [h.id, h.zoneCount]))
    assert.equal((await coachA.zones.get({ teamId, athleteId, discipline: "run" }))?.zones.length, 5)

    await assert.rejects(coachA.loadModel.remap({ teamId, zoneCount: 7 }), BAD_INPUT)
  })

  it("remap sin modelo previo es BAD_REQUEST", async () => {
    await assert.rejects(fx.callers.coachB.loadModel.remap({ teamId: fx.teams.b.id, zoneCount: 7 }), BAD_INPUT)
  })
})
