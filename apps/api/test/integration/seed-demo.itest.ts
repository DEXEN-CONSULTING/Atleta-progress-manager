// Seed demo (03_accounts.sql / runMigrations con SEED_DEMO_DATA): idempotente, no toca las cuentas demo
// existentes y repone el equipo Demo Resistencia si falta (BD con las cuentas demo viejas).

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const NEW_EMAILS = ["coach.resistencia@gmail.com", "atleta.natacion@gmail.com", "atleta.triatlon@gmail.com"]
const OLD_EMAILS = ["tester@gmail.com", "abuela@gmail.com", "arturogomezgz04@gmail.com", "coach@atleta.com"]

describe("seed demo", { skip: integrationSkip }, () => {
  let server: TestServer

  before(async () => {
    server = await startTestServer()
  })
  after(async () => {
    await server?.close()
  })

  async function snapshot() {
    const [{ db }, { sql }] = await Promise.all([import("@atleta/db/client"), import("drizzle-orm")])
    const q = async <T>(text: string) => (await db.execute(sql.raw(text))) as unknown as T[]
    return {
      q,
      users: await q<{ email: string; id: string }>(`select email, id from "user" where email = any(array['${[...NEW_EMAILS, ...OLD_EMAILS].join("','")}']) order by email`),
      counts: (await q<{ t: string; n: number }>(`select 'zones' t, count(*)::int n from athlete_zone_set union all select 'routines', count(*)::int from routine where discipline <> 'strength' union all select 'members', count(*)::int from team_member tm join team t on t.id = tm.team_id where t.name = 'Demo Resistencia' union all select 'teams', count(*)::int from team where name = 'Demo Resistencia' union all select 'credentials', count(*)::int from account a join "user" u on u.id = a.user_id where u.email like '%resistencia%' or u.email like 'atleta.%'`)).map((r) => `${r.t}=${r.n}`),
    }
  }

  it("el seed ya aplicó el equipo Demo Resistencia; volver a correrlo no duplica ni cambia ids", async () => {
    const { runMigrations } = await import("../../src/migrate")
    const first = await snapshot()
    assert.equal(first.users.length, NEW_EMAILS.length + OLD_EMAILS.length)
    assert.deepEqual(first.counts, ["zones=2", "routines=2", "members=3", "teams=1", "credentials=3"])
    await runMigrations()
    await runMigrations()
    const again = await snapshot()
    assert.deepEqual(again.users, first.users)
    assert.deepEqual(again.counts, first.counts)
  })

  it("sobre una BD con las cuentas demo viejas (sin Demo Resistencia) las agrega sin tocar las existentes", async () => {
    const { runMigrations } = await import("../../src/migrate")
    const before = await snapshot()
    // Estado anterior al cambio: sin el equipo ni las tres cuentas nuevas
    await before.q(`delete from team where name = 'Demo Resistencia'`)
    await before.q(`delete from "user" where email = any(array['${NEW_EMAILS.join("','")}'])`)
    const old = await snapshot()
    assert.deepEqual(old.users.map((u) => u.email).sort(), [...OLD_EMAILS].sort())
    await runMigrations()
    const after = await snapshot()
    assert.deepEqual(after.counts, before.counts)
    for (const u of old.users) assert.equal(after.users.find((x) => x.email === u.email)?.id, u.id, `${u.email} conserva su id`)
    assert.deepEqual(after.users.map((u) => u.email).sort(), [...NEW_EMAILS, ...OLD_EMAILS].sort())
  })
})
