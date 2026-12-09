// Panel de administración: rol global, aprobación de cuentas (ADMIN_ACCESS), equipos con ubicación y límites.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import { callerFor, signIn, signUp, type Caller, type FixtureUser } from "./fixtures"
import { integrationSkip, startTestServer, type TestServer } from "./setup"

const code = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e instanceof TRPCError ? e.code : "OTRO"
  }
  return "OK"
}

describe("admin: acceso por aprobación y panel", { skip: integrationSkip }, () => {
  let server: TestServer
  let admin: Caller
  let adminUser: FixtureUser
  let team: { id: string }

  before(async () => {
    server = await startTestServer({ env: { ADMIN_ACCESS: "true", ADMIN_EMAILS: "admin@test.local" } })
    adminUser = await signUp(server.baseUrl, "admin@test.local", "Admin")
    admin = await callerFor(adminUser)
  })

  after(async () => {
    await server?.close()
  })

  it("el correo de ADMIN_EMAILS nace administrador y aprobado, y entra al panel sin equipos", async () => {
    assert.equal(admin && (await admin.admin.pendingCount()), 0)
    assert.deepEqual(await admin.teams.list(), [])
  })

  it("una cuenta nueva nace pendiente: tiene sesión pero ninguna ruta protegida le responde", async () => {
    const u = await signUp(server.baseUrl, "nueva@test.local", "Nueva")
    const c = await callerFor(u)
    assert.equal(await code(c.teams.list()), "FORBIDDEN")
    assert.equal(await code(c.admin.pendingCount()), "FORBIDDEN")
    assert.equal(await admin.admin.pendingCount(), 1)
  })

  it("un usuario aprobado que no es administrador no entra al panel", async () => {
    const u = await signUp(server.baseUrl, "coach@test.local", "Coach")
    await admin.admin.approveUser({ userId: u.id })
    const c = await callerFor(u)
    assert.deepEqual(await c.teams.list(), [])
    assert.equal(await code(c.admin.summary()), "FORBIDDEN")
    assert.equal(await code(c.admin.setAdmin({ userId: u.id, isAdmin: true })), "FORBIDDEN")
  })

  it("el administrador crea una filial con ubicación y la edita", async () => {
    team = await admin.admin.createTeam({ name: "Filial Norte", city: "Monterrey", address: "Av. Siempre Viva 123", maxAthletes: 20, maxCoaches: 2 })
    await admin.admin.updateTeam({ teamId: team.id, city: "San Pedro", address: "" })
    const [t] = (await admin.admin.teams()).filter((x) => x.id === team.id)
    assert.deepEqual([t?.name, t?.city, t?.address, t?.maxAthletes], ["Filial Norte", "San Pedro", null, 20])
    assert.equal(await code(admin.admin.createTeam({ name: " ", maxAthletes: 1, maxCoaches: 1 })), "BAD_REQUEST")
    assert.equal(await code(admin.admin.updateTeam({ teamId: crypto.randomUUID(), name: "X" })), "NOT_FOUND")
  })

  it("aprobar con filial y rol deja a la persona dentro del equipo y respeta los límites", async () => {
    const a = await signUp(server.baseUrl, "atleta1@test.local", "Atleta Uno")
    const b = await signUp(server.baseUrl, "coach2@test.local", "Coach Dos")
    const c = await signUp(server.baseUrl, "coach3@test.local", "Coach Tres")
    const pending = await admin.admin.users({ status: "pending" })
    assert.ok(["atleta1@test.local", "coach2@test.local", "coach3@test.local"].every((e) => pending.users.some((u) => u.email === e)))

    await admin.admin.approveUser({ userId: a.id, teamId: team.id, role: "athlete" })
    await admin.admin.approveUser({ userId: b.id, teamId: team.id, role: "coach" })
    // maxCoaches = 2: el segundo coach entra, el tercero no
    await admin.admin.approveUser({ userId: c.id, teamId: team.id, role: "coach" })
    const d = await signUp(server.baseUrl, "coach4@test.local", "Coach Cuatro")
    assert.equal(await code(admin.admin.approveUser({ userId: d.id, teamId: team.id, role: "coach" })), "BAD_REQUEST")
    // La aprobación y el alta son atómicas: si el alta falla, la cuenta sigue pendiente
    assert.equal((await admin.admin.users({ search: "coach4" })).users[0]?.accessStatus, "pending")

    const [t] = (await admin.admin.teams()).filter((x) => x.id === team.id)
    assert.deepEqual([t?.coaches, t?.athletes], [2, 1])
    const members = await admin.admin.teamMembers({ teamId: team.id })
    assert.equal(members.length, 3)
    assert.equal((await (await callerFor(a)).teams.list()).length, 1)
  })

  it("cambiar de rol y quitar de la filial", async () => {
    const [m] = (await admin.admin.teamMembers({ teamId: team.id })).filter((x) => x.email === "atleta1@test.local")
    await admin.admin.setMembership({ userId: m!.userId, teamId: team.id, role: "athlete" })
    assert.equal(await code(admin.admin.setMembership({ userId: m!.userId, teamId: team.id, role: "coach" })), "BAD_REQUEST")
    await admin.admin.removeMembership({ userId: m!.userId, teamId: team.id })
    assert.equal((await admin.admin.teamMembers({ teamId: team.id })).some((x) => x.userId === m!.userId), false)
    // Sin aprobar no se asigna a equipos
    const p = await signUp(server.baseUrl, "pendiente@test.local", "Pendiente")
    assert.equal(await code(admin.admin.setMembership({ userId: p.id, teamId: team.id, role: "athlete" })), "BAD_REQUEST")
  })

  it("rechazar deja rastro, cierra sesiones y bloquea el regreso; se puede reabrir", async () => {
    const u = await signUp(server.baseUrl, "rechazada@test.local", "Rechazada")
    await admin.admin.rejectUser({ userId: u.id })
    const [row] = (await admin.admin.users({ status: "rejected" })).users.filter((x) => x.id === u.id)
    assert.ok(row?.accessDecidedAt)
    // La sesión anterior ya no existe y una nueva queda bloqueada
    await assert.rejects(() => callerFor(u))
    const res = await signIn(server.baseUrl, "rechazada@test.local")
    assert.equal(res.ok, true)
    const again = await callerFor({ ...u, cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") })
    assert.equal(await code(again.teams.list()), "FORBIDDEN")
    // Reabrir = aprobar
    await admin.admin.approveUser({ userId: u.id })
    // El caller guarda la sesión que leyó: se vuelve a leer para ver el estado nuevo
    assert.deepEqual(await (await callerFor({ ...u, cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") })).teams.list(), [])
  })

  it("el administrador no se rechaza ni se quita su propio rol, ni rechaza a otro administrador", async () => {
    assert.equal(await code(admin.admin.rejectUser({ userId: adminUser.id })), "BAD_REQUEST")
    assert.equal(await code(admin.admin.setAdmin({ userId: adminUser.id, isAdmin: false })), "BAD_REQUEST")
    const u = await signUp(server.baseUrl, "segundo@test.local", "Segundo")
    assert.equal(await code(admin.admin.setAdmin({ userId: u.id, isAdmin: true })), "BAD_REQUEST") // aún pendiente
    await admin.admin.approveUser({ userId: u.id })
    await admin.admin.setAdmin({ userId: u.id, isAdmin: true })
    assert.equal(await code(admin.admin.rejectUser({ userId: u.id })), "BAD_REQUEST")
    const second = await callerFor(u)
    assert.equal((await second.admin.summary()).teams >= 1, true)
    await admin.admin.setAdmin({ userId: u.id, isAdmin: false })
    assert.equal(await code((await callerFor(u)).admin.summary()), "FORBIDDEN")
  })

  it("la búsqueda es literal (los comodines de LIKE no filtran de más)", async () => {
    assert.equal((await admin.admin.users({ search: "%" })).total, 0)
    assert.ok((await admin.admin.users({ search: "FILIAL" })).total === 0)
    assert.ok((await admin.admin.users({ search: "Atleta Uno" })).total === 1)
  })

  it("un usuario no puede darse el rol de administrador al registrarse", async () => {
    const res = await fetch(`${server.baseUrl}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: server.baseUrl },
      body: JSON.stringify({ email: "listo@test.local", name: "Listo", password: "contrasena-de-prueba-123", isAdmin: true, accessStatus: "approved" }),
    })
    const u = (await res.json()) as { user?: { id: string } }
    const [row] = (await admin.admin.users({ search: "listo@" })).users
    assert.equal(u.user?.id, row?.id)
    assert.deepEqual([row?.isAdmin, row?.accessStatus], [false, "pending"])
  })
})
