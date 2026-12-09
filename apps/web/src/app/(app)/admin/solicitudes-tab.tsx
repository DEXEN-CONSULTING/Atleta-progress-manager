"use client"

// Solicitudes: cuentas nuevas por revisar. Aprobar (opcionalmente ya dentro de una filial y con rol) o rechazar.

import { Button, Card, Modal, Reveal, Skeleton, toast, useConfirm } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { useState } from "react"
import { errMsg, initials, timeAgo } from "./admin-ui"

type Pending = { id: string; name: string; email: string; createdAt: Date | string }

export function useRefreshAdmin() {
  const utils = trpc.useUtils()
  return () => Promise.all([utils.admin.users.invalidate(), utils.admin.pendingCount.invalidate(), utils.admin.summary.invalidate(), utils.admin.teams.invalidate()])
}

export function SolicitudesTab() {
  const q = trpc.admin.users.useQuery({ status: "pending", limit: 100 }, { refetchInterval: 30_000 })
  const reject = trpc.admin.rejectUser.useMutation()
  const refresh = useRefreshAdmin()
  const { confirm, node } = useConfirm()
  const [approving, setApproving] = useState<Pending | null>(null)

  async function askReject(u: Pending) {
    const ok = await confirm({
      title: `¿Rechazar la solicitud de «${u.name}»?`,
      body: "No podrá entrar a la aplicación. Queda registrada como rechazada y puedes reabrirla después desde Usuarios.",
      confirmLabel: "Rechazar solicitud",
    })
    if (!ok) return
    try {
      await reject.mutateAsync({ userId: u.id })
      await refresh()
      toast(`Solicitud de ${u.name} rechazada`)
    } catch (e) {
      toast(errMsg(e, "No se pudo rechazar la solicitud"), { tone: "error" })
    }
  }

  if (q.isLoading) {
    return <div className="ad-skel" aria-busy="true" aria-label="Cargando solicitudes">{[0, 1, 2].map((i) => <Skeleton key={i} height={56} />)}</div>
  }
  if (q.isError || !q.data) {
    return (
      <Card className="ad-empty">
        <p className="ci-muted">No pudimos cargar las solicitudes.</p>
        <Button variant="secondary" onClick={() => void q.refetch()}>Reintentar</Button>
      </Card>
    )
  }
  const pending = q.data.users
  if (pending.length === 0) {
    return (
      <Card className="ad-empty">
        <p><b>No hay solicitudes por revisar.</b></p>
        <p className="ci-muted">Cuando alguien cree una cuenta aparecerá aquí y en el aviso del menú.</p>
      </Card>
    )
  }
  return (
    <Reveal>
      <ul className="ad-reqs" aria-label="Solicitudes pendientes">
        {pending.map((u) => (
          <li key={u.id} className="ad-req">
            <span className="ci-who">
              <span className="ci-avatar" aria-hidden>{initials(u.name)}</span>
              <span className="ci-who-text">
                <span className="ci-clip">{u.name}</span>
                <span className="ci-muted ci-clip">{u.email}</span>
                <span className="ci-muted">Solicitó {timeAgo(u.createdAt)}</span>
              </span>
            </span>
            <span className="ad-req-actions">
              <Button variant="ghost" className="ad-warn" onClick={() => void askReject(u)} disabled={reject.isPending}>Rechazar</Button>
              <Button onClick={() => setApproving(u)}>Aprobar</Button>
            </span>
          </li>
        ))}
      </ul>
      {approving && <ApproveModal user={approving} onClose={() => setApproving(null)} />}
      {node}
    </Reveal>
  )
}

/** Aprueba una cuenta; opcionalmente la deja ya dentro de una filial con su rol. */
export function ApproveModal({ user, onClose }: { user: Pending; onClose: () => void }) {
  const teams = trpc.admin.teams.useQuery()
  const approve = trpc.admin.approveUser.useMutation()
  const refresh = useRefreshAdmin()
  const [teamId, setTeamId] = useState("")
  const [role, setRole] = useState<"athlete" | "coach">("athlete")

  async function submit() {
    try {
      await approve.mutateAsync({ userId: user.id, ...(teamId && { teamId, role }) })
      await refresh()
      toast(`${user.name} ya tiene acceso`)
      onClose()
    } catch (e) {
      toast(errMsg(e, "No se pudo aprobar la cuenta"), { tone: "error" })
    }
  }

  return (
    <Modal
      title={`Aprobar a ${user.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => void submit()} disabled={approve.isPending}>{approve.isPending ? "Aprobando…" : "Aprobar acceso"}</Button>
        </>
      }
    >
      <div className="ad-form">
        <p className="ci-muted">{user.email}</p>
        <label className="ad-field">
          <span>Filial</span>
          <select className="ad-select" value={teamId} onChange={(e) => setTeamId(e.target.value)} disabled={teams.isLoading}>
            <option value="">Sin filial por ahora</option>
            {(teams.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}{t.city ? ` · ${t.city}` : ""}</option>)}
          </select>
        </label>
        {teamId && (
          <label className="ad-field">
            <span>Rol en la filial</span>
            <select className="ad-select" value={role} onChange={(e) => setRole(e.target.value as "athlete" | "coach")}>
              <option value="athlete">Atleta</option>
              <option value="coach">Coach</option>
            </select>
          </label>
        )}
        {!teamId && <p className="ad-note">Sin filial, al entrar la persona recibe un equipo propio («Mi equipo»). Puedes ubicarla después desde Usuarios.</p>}
      </div>
    </Modal>
  )
}
