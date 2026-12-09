// Acceso por aprobación del administrador (flag global ADMIN_ACCESS) y administradores iniciales (ADMIN_EMAILS).
//
//   ADMIN_ACCESS=true          toda cuenta nueva (correo, Google…) nace `pending` hasta que un administrador la
//                              apruebe en /admin. Sin la variable todas nacen `approved` (app pública).
//   ADMIN_EMAILS=a@x.com,b@y   correos que son administradores: nacen aprobados y, si la cuenta ya existía, se
//                              promueven al iniciar sesión. Es la forma de crear al primer administrador.
//
// Las variables se leen en cada llamada (no al importar) para poder probarlas.

export type AccessStatus = "approved" | "pending" | "rejected"

export function adminAccessEnabled(): boolean {
  return process.env.ADMIN_ACCESS === "true"
}

function parseEmails(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean),
  )
}

export function isBootstrapAdmin(email: string): boolean {
  return parseEmails(process.env.ADMIN_EMAILS).has(email.trim().toLowerCase())
}

/** Rol global y estado de acceso con los que nace una cuenta nueva. */
export function initialAccess(email: string): { isAdmin: boolean; accessStatus: AccessStatus } {
  if (isBootstrapAdmin(email)) return { isAdmin: true, accessStatus: "approved" }
  return { isAdmin: false, accessStatus: adminAccessEnabled() ? "pending" : "approved" }
}

/** `undefined`/`null` (sesión sintética del MCP, cuentas anteriores) cuentan como aprobadas. */
export function isAccessBlocked(status: string | null | undefined): boolean {
  return !!status && status !== "approved"
}

export const ACCESS_BLOCKED_MESSAGE: Record<Exclude<AccessStatus, "approved">, string> = {
  pending: "Tu cuenta está en revisión. Un administrador te dará acceso pronto.",
  rejected: "Tu solicitud de acceso no fue aprobada. Contacta al administrador.",
}
