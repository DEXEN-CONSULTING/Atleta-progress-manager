// Login de la app móvil con la sesión del navegador (services/mobile-handoff.ts):
// start → create (con la sesión web) → exchange (con el verifier PKCE) → sesión nueva para la app.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { cookieHeader, createFixtures, type Fixtures } from "./fixtures"
import { pkcePair } from "./mcp-helpers"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

describe("app móvil: traspaso de sesión", { skip: integrationSkip }, () => {
  let server: TestServer
  let fx: Fixtures
  let base: string

  before(async () => {
    server = await startTestServer()
    base = server.baseUrl
    fx = await createFixtures(base)
  })

  after(async () => {
    await server?.close()
  })

  async function create(cookie: string, challenge: string) {
    return fetch(`${base}/api/auth/mobile-handoff/create`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base, cookie },
      body: JSON.stringify({ challenge, return: "atleta://auth" }),
    })
  }

  // Como la app: sin cookie, sin Origin, con expo-origin
  async function exchange(code: string, verifier: string) {
    return fetch(`${base}/api/auth/mobile-handoff/exchange`, {
      method: "POST",
      headers: { "content-type": "application/json", "expo-origin": "atleta://" },
      body: JSON.stringify({ code, verifier }),
    })
  }

  async function newCode(challenge: string) {
    const res = await create(fx.users.athleteA.cookie, challenge)
    assert.equal(res.status, 200, await res.clone().text())
    const redirect = new URL(((await res.json()) as { redirect: string }).redirect)
    assert.equal(`${redirect.protocol}//${redirect.host}${redirect.pathname}`, "atleta://auth")
    return redirect.searchParams.get("code")!
  }

  it("start redirige a la página de la web con los parámetros", async () => {
    const { challenge } = pkcePair()
    const q = new URLSearchParams({ mode: "google", challenge, return: "atleta://auth" })
    const res = await fetch(`${base}/api/auth/mobile-handoff/start?${q}`, { redirect: "manual" })
    assert.equal(res.status, 302)
    const location = new URL(res.headers.get("location")!)
    assert.equal(location.pathname, "/app-login")
    assert.equal(location.searchParams.get("challenge"), challenge)
    assert.equal(location.searchParams.get("return"), "atleta://auth")
  })

  it("start rechaza un return que no es de la app", async () => {
    const { challenge } = pkcePair()
    const q = new URLSearchParams({ mode: "browser", challenge, return: "https://malo.example/robar" })
    const res = await fetch(`${base}/api/auth/mobile-handoff/start?${q}`, { redirect: "manual" })
    assert.equal(res.status, 400)
  })

  it("create exige sesión", async () => {
    const res = await create("", pkcePair().challenge)
    assert.equal(res.status, 401)
  })

  it("exchange con el verifier correcto da una sesión nueva del mismo usuario", async () => {
    const { verifier, challenge } = pkcePair()
    const code = await newCode(challenge)
    const res = await exchange(code, verifier)
    assert.equal(res.status, 200, await res.clone().text())
    const body = (await res.json()) as { user: { id: string } }
    assert.equal(body.user.id, fx.users.athleteA.id)

    const appCookie = cookieHeader(res)
    assert.ok(appCookie.includes("session_token"))
    assert.notEqual(appCookie, fx.users.athleteA.cookie)
    const session = await fetch(`${base}/api/auth/get-session`, { headers: { cookie: appCookie } })
    const data = (await session.json()) as { user: { id: string } } | null
    assert.equal(data?.user.id, fx.users.athleteA.id)
  })

  it("el código es de un solo uso", async () => {
    const { verifier, challenge } = pkcePair()
    const code = await newCode(challenge)
    const [a, b] = await Promise.all([exchange(code, verifier), exchange(code, verifier)])
    assert.deepEqual([a.status, b.status].sort(), [200, 401])
  })

  it("sin el verifier correcto no sirve (y queda gastado)", async () => {
    const { verifier, challenge } = pkcePair()
    const code = await newCode(challenge)
    assert.equal((await exchange(code, pkcePair().verifier)).status, 401)
    assert.equal((await exchange(code, verifier)).status, 401)
  })

  it("un código inventado no sirve", async () => {
    assert.equal((await exchange("no-existe", pkcePair().verifier)).status, 401)
  })
})
