"use client"

// Usuarios: todas las cuentas con su acceso y sus filiales. Buscar, filtrar, aprobar o suspender, dar o quitar el
// rol de administrador y ubicar a la persona en filiales (con rol de coach o atleta en cada una).

import { Button, Card, MenuButton, Pill, Reveal, Sheet, Skeleton, Table, toast, useConfirm, type MenuEntry } from "@/components/coach-ui"
import { useSession } from "@/lib/auth"
import { trpc } from "@/lib/trpc/client"
import { useEffect, useState } from "react"
import { errMsg, initials, ROLE_LABEL, StatusTag } from "./admin-ui"
import { ApproveModal, useRefreshAdmin } from "./solicitudes-tab"

type Status = "all" | "approved" | "pending" | "rejected"
const FILTERS: { key: Status; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "approved", label: "Con acceso" },
  { key: "pending", label: "Por revisar" },
  { key: "rejected", label: "Rechazados" },
]
const PAGE = 25

export function UsuariosTab() {
  const { data: session } = useSession()
  const [status, setStatus] = useState<Status>("all")
  const [search, setSearch] = useState("")
  const [debounced, setDebounced] = useState("")
  const [page, setPage] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [approving, setApproving] = useState<{ id: string; name: string; email: string; createdAt: Date | string } | null>(null)
  const { confirm, node } = useConfirm()
  const refresh = useRefreshAdmin()
  const reject = trpc.admin.rejectUser.useMutation()
  const setAdmin = trpc.admin.setAdmin.useMutation()

  useEffect(() => {
    const id = setTimeout(() => { setDebounced(search.trim()); setPage(0) }, 250)
    return () => clearTimeout(id)
  }, [search])

  const q = trpc.admin.users.useQuery(
    { status, ...(debounced && { search: debounced }), limit: PAGE, offset: page * PAGE },
    { placeholderData: (prev) => prev },
  )
  const me = session?.user.id

  async function askReject(u: { id: string; name: string; accessStatus: string }) {
    const suspend = u.accessStatus === "approved"
    const ok = await confirm({
      title: suspend ? `¿Suspender a «${u.name}»?` : `¿Rechazar a «${u.name}»?`,
      body: suspend
        ? "Se cierra su sesión y ya no podrá entrar. Conserva sus datos y sus equipos; puedes devolverle el acceso cuando quieras."
        : "No podrá entrar a la aplicación. Queda registrada como rechazada y puedes reabrirla después.",
      confirmLabel: suspend ? "Suspender acceso" : "Rechazar",
    })
    if (!ok) return
    try {
      await reject.mutateAsync({ userId: u.id })
      await refresh()
      toast(suspend ? `${u.name} fue suspendido` : `${u.name} fue rechazado`)
    } catch (e) {
      toast(errMsg(e, "No se pudo cambiar el acceso"), { tone: "error" })
    }
  }
  async function toggleAdmin(u: { id: string; name: string; isAdmin: boolean }) {
    const ok = await confirm({
      title: u.isAdmin ? `¿Quitar a «${u.name}» como administrador?` : `¿Nombrar administrador a «${u.name}»?`,
      body: u.isAdmin
        ? "Dejará de ver el panel de administración. Sus equipos y su rol de coach o atleta no cambian."
        : "Podrá aprobar cuentas, ver a todos los usuarios y gestionar todos los equipos y sus ubicaciones.",
      confirmLabel: u.isAdmin ? "Quitar administrador" : "Nombrar administrador",
      tone: u.isAdmin ? "danger" : "primary",
    })
    if (!ok) return
    try {
      await setAdmin.mutateAsync({ userId: u.id, isAdmin: !u.isAdmin })
      await refresh()
      toast(u.isAdmin ? `${u.name} ya no es administrador` : `${u.name} ahora es administrador`)
    } catch (e) {
      toast(errMsg(e, "No se pudo cambiar el rol"), { tone: "error" })
    }
  }

  const rows = q.data?.users ?? []
  const total = q.data?.total ?? 0
  const selected = rows.find((u) => u.id === selectedId) ?? null

  return (
    <Reveal>
      <div className="ad-bar">
        <input className="ad-input ad-search" type="search" placeholder="Buscar por nombre o correo" aria-label="Buscar usuarios" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="ci-chips" role="group" aria-label="Filtrar por acceso">
          {FILTERS.map((f) => (
            <Pill key={f.key} variant={status === f.key ? "active" : "neutral"} onClick={() => { setStatus(f.key); setPage(0) }}>{f.label}</Pill>
          ))}
        </div>
      </div>

      {q.isLoading ? (
        <div className="ad-skel" aria-busy="true" aria-label="Cargando usuarios">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={52} />)}</div>
      ) : q.isError || !q.data ? (
        <Card className="ad-empty">
          <p className="ci-muted">No pudimos cargar los usuarios.</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>Reintentar</Button>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="ad-empty"><p className="ci-muted">{debounced || status !== "all" ? "Ningún usuario coincide con el filtro." : "Aún no hay usuarios."}</p></Card>
      ) : (
        <>
          <Table label="Usuarios" className="ad-wrap">
            <thead>
              <tr><th scope="col">Persona</th><th scope="col" className="ad-hide-sm">Filiales</th><th scope="col"><span className="cu-sr">Acciones</span></th></tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const isMe = u.id === me
                const items: MenuEntry[] = [
                  { label: "Filiales y roles", onSelect: () => setSelectedId(u.id) },
                  u.accessStatus !== "approved" && { label: "Aprobar acceso", onSelect: () => setApproving(u) },
                  u.accessStatus === "approved" && !isMe && { label: u.isAdmin ? "Quitar administrador" : "Nombrar administrador", onSelect: () => void toggleAdmin(u) },
                  "sep",
                  u.accessStatus !== "rejected" && !isMe && !u.isAdmin && { label: u.accessStatus === "approved" ? "Suspender acceso" : "Rechazar", danger: true, onSelect: () => void askReject(u) },
                ]
                return (
                  <tr key={u.id}>
                    <td>
                      <span className="ci-who">
                        <span className="ci-avatar" aria-hidden>{initials(u.name)}</span>
                        <span className="ci-who-text">
                          <span className="ci-clip">
                            {u.name}{isMe && <span className="ci-muted"> (tú)</span>} {u.isAdmin && <span className="ad-tag ad-tag-admin">Admin</span>} <StatusTag status={u.accessStatus} />
                          </span>
                          <span className="ci-muted ci-clip">{u.email}</span>
                          <TeamTags teams={u.teams} className="ad-show-sm" />
                        </span>
                      </span>
                    </td>
                    <td className="ad-hide-sm"><TeamTags teams={u.teams} className="ad-teams" /></td>
                    <td className="ad-end"><MenuButton label={`Acciones de ${u.name}`} items={items} /></td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
          <div className="ad-pager">
            <span>{page * PAGE + 1}–{page * PAGE + rows.length} de {total}</span>
            <span className="ad-inline">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
              <Button variant="secondary" disabled={(page + 1) * PAGE >= total} onClick={() => setPage((p) => p + 1)}>Siguiente</Button>
            </span>
          </div>
        </>
      )}

      {selected && <UserTeamsSheet user={selected} onClose={() => setSelectedId(null)} />}
      {approving && <ApproveModal user={approving} onClose={() => setApproving(null)} />}
      {node}
    </Reveal>
  )
}

function TeamTags({ teams, className }: { teams: { teamId: string; teamName: string; role: "coach" | "athlete" }[]; className: string }) {
  if (teams.length === 0) return <span className={`ci-muted ${className}`}>Sin filial</span>
  return (
    <span className={className}>
      {teams.map((t) => <span key={t.teamId} className="ad-tag">{t.teamName} · {ROLE_LABEL[t.role]}</span>)}
    </span>
  )
}

type UserRow = {
  id: string
  name: string
  email: string
  accessStatus: "approved" | "pending" | "rejected"
  teams: { teamId: string; teamName: string; role: "coach" | "athlete" }[]
}

/** Filiales de una persona: cambiar su rol en cada una, quitarla o agregarla a otra. */
function UserTeamsSheet({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const teams = trpc.admin.teams.useQuery()
  const setMembership = trpc.admin.setMembership.useMutation()
  const removeMembership = trpc.admin.removeMembership.useMutation()
  const refresh = useRefreshAdmin()
  const { confirm, node } = useConfirm()
  const [teamId, setTeamId] = useState("")
  const [role, setRole] = useState<"athlete" | "coach">("athlete")
  const available = (teams.data ?? []).filter((t) => !user.teams.some((m) => m.teamId === t.id))
  const approved = user.accessStatus === "approved"

  async function change(teamId: string, role: "athlete" | "coach", done: string) {
    try {
      await setMembership.mutateAsync({ userId: user.id, teamId, role })
      await refresh()
      toast(done)
    } catch (e) {
      toast(errMsg(e, "No se pudo guardar el cambio"), { tone: "error" })
    }
  }
  async function remove(m: UserRow["teams"][number]) {
    const ok = await confirm({
      title: `¿Quitar a «${user.name}» de «${m.teamName}»?`,
      body: "Perderá el acceso a esa filial. Sus datos en ella se conservan por si vuelve a entrar.",
      confirmLabel: "Quitar de la filial",
    })
    if (!ok) return
    try {
      await removeMembership.mutateAsync({ userId: user.id, teamId: m.teamId })
      await refresh()
      toast(`${user.name} salió de ${m.teamName}`)
    } catch (e) {
      toast(errMsg(e, "No se pudo quitar de la filial"), { tone: "error" })
    }
  }

  return (
    <Sheet title={`Filiales de ${user.name}`} subtitle={user.email} onClose={onClose}>
      {!approved && <p className="ad-note">Aprueba la cuenta antes de asignarla a una filial.</p>}
      <div className="ad-sec">
        <h3>Filiales actuales</h3>
        {user.teams.length === 0 ? (
          <p className="ci-muted">Todavía no pertenece a ninguna filial.</p>
        ) : (
          <ul className="ad-list">
            {user.teams.map((m) => (
              <li key={m.teamId}>
                <span className="ci-clip"><b>{m.teamName}</b></span>
                <span className="ad-inline">
                  <select className="ad-select" aria-label={`Rol en ${m.teamName}`} value={m.role} disabled={setMembership.isPending}
                    onChange={(e) => void change(m.teamId, e.target.value as "athlete" | "coach", `Rol actualizado en ${m.teamName}`)}>
                    <option value="athlete">Atleta</option>
                    <option value="coach">Coach</option>
                  </select>
                  <Button variant="ghost" className="ad-warn" onClick={() => void remove(m)}>Quitar</Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {approved && (
        <div className="ad-sec">
          <h3>Agregar a una filial</h3>
          {available.length === 0 ? (
            <p className="ci-muted">{(teams.data ?? []).length === 0 ? "Aún no hay filiales: créalas en Equipos." : "Ya está en todas las filiales."}</p>
          ) : (
            <div className="ad-inline">
              <select className="ad-select" aria-label="Filial" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                <option value="">Elige una filial</option>
                {available.map((t) => <option key={t.id} value={t.id}>{t.name}{t.city ? ` · ${t.city}` : ""}</option>)}
              </select>
              <select className="ad-select" aria-label="Rol" value={role} onChange={(e) => setRole(e.target.value as "athlete" | "coach")}>
                <option value="athlete">Atleta</option>
                <option value="coach">Coach</option>
              </select>
              <Button disabled={!teamId || setMembership.isPending} onClick={() => { void change(teamId, role, "Agregado a la filial"); setTeamId("") }}>Agregar</Button>
            </div>
          )}
        </div>
      )}
      {node}
    </Sheet>
  )
}
