import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"
import { adminAccessEnabled, initialAccess, isAccessBlocked, isBootstrapAdmin } from "../../src/lib/admin-access"

describe("admin-access", () => {
  afterEach(() => {
    delete process.env.ADMIN_ACCESS
    delete process.env.ADMIN_EMAILS
  })

  it("sin ADMIN_ACCESS las cuentas nacen aprobadas y sin rol de administrador", () => {
    assert.equal(adminAccessEnabled(), false)
    assert.deepEqual(initialAccess("a@x.com"), { isAdmin: false, accessStatus: "approved" })
  })

  it("con ADMIN_ACCESS=true las cuentas nuevas nacen pendientes", () => {
    process.env.ADMIN_ACCESS = "true"
    assert.deepEqual(initialAccess("a@x.com"), { isAdmin: false, accessStatus: "pending" })
  })

  it("solo el valor exacto `true` activa el flag", () => {
    for (const v of ["1", "TRUE", "yes", ""]) {
      process.env.ADMIN_ACCESS = v
      assert.equal(adminAccessEnabled(), false, v)
    }
  })

  it("ADMIN_EMAILS nace administrador y aprobado, sin importar mayúsculas ni espacios", () => {
    process.env.ADMIN_ACCESS = "true"
    process.env.ADMIN_EMAILS = " Jefe@Empresa.com , otro@x.com"
    assert.equal(isBootstrapAdmin("jefe@empresa.com"), true)
    assert.deepEqual(initialAccess("JEFE@empresa.com"), { isAdmin: true, accessStatus: "approved" })
    assert.deepEqual(initialAccess("nadie@x.com"), { isAdmin: false, accessStatus: "pending" })
  })

  it("sin ADMIN_EMAILS nadie es administrador inicial", () => {
    assert.equal(isBootstrapAdmin("a@x.com"), false)
    assert.equal(isBootstrapAdmin(""), false)
  })

  it("solo pending y rejected bloquean; undefined (MCP, cuentas viejas) pasa", () => {
    assert.equal(isAccessBlocked("pending"), true)
    assert.equal(isAccessBlocked("rejected"), true)
    assert.equal(isAccessBlocked("approved"), false)
    assert.equal(isAccessBlocked(undefined), false)
    assert.equal(isAccessBlocked(null), false)
  })
})
