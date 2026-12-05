"use client"

// Miembros (coach) en el diseño nuevo: Coaches, Atletas, Invitaciones y Grupos. Mismas consultas y acciones
// que la vista clásica de Equipo (roles, quitar, auto-entrenamiento, enlace de invitación, grupos, eliminar equipo).

import { Button, Card, Pill, Reveal, Skeleton, Table } from "@/components/coach-ui"
import { useSession } from "@/lib/auth"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { CheckIcon, ClipboardIcon, MoreHorizontalIcon, RefreshCwIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { NewTeamForm } from "../../../new-team-form"
import { initials } from "../coach/inicio/inicio-logic"
import "../coach/inicio/inicio.css"
import "../atletas/atletas.css"
import "./miembros.css"

type Role = "coach" | "athlete"
type Member = { id: string; userId: string; role: string; selfAthlete: boolean; userName: string; userEmail: string }

export function MiembrosView({ teamId }: { teamId: string }) {
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const { data: session } = useSession()
  const hasGroups = useFeature("groups")
  const [deleteDialog, setDeleteDialog] = useState<null | "confirm" | "warn">(null)
  const [editing, setEditing] = useState(false)
  const [pendingRoles, setPendingRoles] = useState<Record<string, Role>>({})
  const [saving, setSaving] = useState(false)

  const teamsQ = trpc.teams.list.useQuery()
  const membersQ = trpc.teams.members.useQuery({ teamId })
  const refetchMembers = membersQ.refetch
  const updateRole = trpc.teams.updateMemberRole.useMutation({ onSuccess: () => { void refetchMembers() } })
  const removeMember = trpc.teams.removeMember.useMutation({ onSuccess: () => { void refetchMembers() } })
  const toggleSelfTraining = trpc.teams.toggleSelfTraining.useMutation({ onSuccess: () => { void refetchMembers() } })
  const deleteTeam = trpc.teams.deleteTeam.useMutation({ onSuccess: () => router.push("/dashboard") })

  if (teamsQ.isLoading || membersQ.isLoading) {
    return (
      <div aria-busy="true" aria-label="Cargando miembros" className="mi-skel">
        <Skeleton width={260} height={28} />
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={52} />)}
      </div>
    )
  }
  if (membersQ.isError || !membersQ.data) {
    return (
      <Card className="at-empty">
        <p className="ci-muted">No pudimos cargar a los miembros del equipo.</p>
        <Button variant="secondary" onClick={() => { void membersQ.refetch(); void teamsQ.refetch() }}>Reintentar</Button>
      </Card>
    )
  }

  const members = membersQ.data as Member[]
  const teams = teamsQ.data ?? []
  const currentTeam = teams.find((t) => t.team.id === teamId)
  const isCoach = currentTeam?.role === "coach"
  const currentUserId = session?.user.id ?? null
  const selfMember = members.find((m) => m.userId === currentUserId)
  const maxAthletes = currentTeam?.team.maxAthletes ?? 1
  const maxCoaches = currentTeam?.team.maxCoaches ?? 1
  const athletes = members.filter((m) => m.role === "athlete" || m.selfAthlete)
  const coaches = members.filter((m) => m.role === "coach")
  const overLimit = athletes.length > maxAthletes || coaches.length > maxCoaches
  const atCapacity = athletes.length >= maxAthletes
  const canInvite = isCoach && !atCapacity && !overLimit
  const otherMembersCount = members.length - 1
  const byName = (a: Member, b: Member) => a.userName.localeCompare(b.userName, "es")

  const startEditing = () => {
    const initial: Record<string, Role> = {}
    members.forEach((m) => { initial[m.userId] = m.role as Role })
    setPendingRoles(initial)
    setEditing(true)
  }
  const saveChanges = async () => {
    setSaving(true)
    const changed = members.filter((m) => pendingRoles[m.userId] && pendingRoles[m.userId] !== m.role)
    await Promise.all(changed.map((m) => updateRole.mutateAsync({ teamId, userId: m.userId, role: pendingRoles[m.userId]! })))
    setSaving(false)
    setEditing(false)
  }
  const rowProps = (m: Member) => ({
    member: m,
    isSelf: m.userId === currentUserId,
    editing,
    pendingRole: pendingRoles[m.userId] ?? (m.role as Role),
    onRoleChange: (role: Role) => setPendingRoles((prev) => ({ ...prev, [m.userId]: role })),
    onRemove: () => { if (confirm(`¿Eliminar a ${m.userName} del equipo?`)) removeMember.mutate({ teamId, userId: m.userId }) },
  })

  return (
    <>
      <Reveal index={0}>
        <div className="mi-head">
          <span className="mi-count">
            {athletes.length}/{maxAthletes} {maxAthletes === 1 ? "atleta" : "atletas"} · {coaches.length}/{maxCoaches} {maxCoaches === 1 ? "coach" : "coaches"}
          </span>
          {isCoach && (editing ? (
            <div className="mi-actions">
              <Button variant="secondary" onClick={() => { setPendingRoles({}); setEditing(false) }}>Cancelar</Button>
              <Button onClick={saveChanges} disabled={saving}>{saving ? "Guardando…" : "Guardar roles"}</Button>
            </div>
          ) : (
            <div className="mi-actions">
              <Button variant="secondary" onClick={startEditing}>Editar roles</Button>
              <OverflowMenu label="Más acciones" items={[{ label: teams.length > 1 ? "Nuevo equipo" : "Crear otro equipo", onSelect: () => setCreating(true) }]} />
            </div>
          ))}
        </div>
        <TeamSwitcher teams={teams} activeTeamId={teamId} creating={creating} onCancelCreate={() => setCreating(false)} />
        {isCoach && overLimit && (
          <p className="mi-warn" role="status">
            <b>Este equipo supera el límite de tu plan actual.</b> No puedes invitar más miembros hasta ajustar el tamaño del equipo.{" "}
            <a href="mailto:soporte@atletacmw.com">Contacta a soporte</a> para ampliar tu plan.
          </p>
        )}
      </Reveal>

      <Reveal index={1} as="section" className="mi-sec">
        <h2 className="mi-h">Coaches</h2>
        <MembersTable label="Coaches del equipo" members={[...coaches].sort(byName)} empty="Sin coaches todavía." rowProps={rowProps} />
        {isCoach && selfMember && (
          <label className="mi-self">
            <span>
              <b>Auto-entrenamiento</b>
              <span className="ci-muted ci-block">
                Aparecerás como atleta en tus propios entrenamientos sin cambiar tu rol de coach. Ocupa una plaza de atleta.
                {!selfMember.selfAthlete && atCapacity && " No hay plazas disponibles."}
              </span>
            </span>
            <input
              type="checkbox" role="switch" className="mi-switch" checked={selfMember.selfAthlete}
              disabled={toggleSelfTraining.isPending || (!selfMember.selfAthlete && atCapacity)}
              onChange={(e) => toggleSelfTraining.mutate({ teamId, enabled: e.target.checked })}
            />
          </label>
        )}
      </Reveal>

      <Reveal index={2} as="section" className="mi-sec">
        <h2 className="mi-h">Atletas</h2>
        <MembersTable label="Atletas del equipo" members={[...athletes].sort(byName)} empty="Aún no hay atletas. Invítalos con el enlace de abajo." rowProps={rowProps} />
      </Reveal>

      {isCoach && (
        <Reveal index={3} as="section" className="mi-sec">
          <h2 className="mi-h">Invitaciones</h2>
          <InvitePanel teamId={teamId} canInvite={canInvite} />
        </Reveal>
      )}

      {hasGroups && (
        <Reveal index={4} as="section" className="mi-sec">
          <GruposSection teamId={teamId} isCoach={!!isCoach} />
        </Reveal>
      )}

      {isCoach && (
        <Reveal index={5} as="section" className="mi-sec mi-danger">
          <h2 className="mi-h">Zona de peligro</h2>
          <p className="ci-muted">Eliminar el equipo borra sus datos y los miembros pierden el acceso.</p>
          <div><Button variant="secondary" className="mi-del" onClick={() => setDeleteDialog(otherMembersCount > 0 ? "warn" : "confirm")}>Eliminar equipo</Button></div>
        </Reveal>
      )}

      {deleteDialog && (
        <div className="mi-back" role="dialog" aria-modal="true" aria-label="Eliminar equipo">
          <div className="mi-dlg">
            <h2 className="mi-h">Eliminar equipo</h2>
            <p className="ci-muted">
              {deleteDialog === "warn"
                ? `Este equipo tiene ${otherMembersCount} ${otherMembersCount === 1 ? "miembro adicional" : "miembros adicionales"}. Al eliminarlo se perderán todos los datos del equipo y sus miembros perderán el acceso.`
                : "¿Seguro que quieres eliminar este equipo? Esta acción no se puede deshacer."}
            </p>
            <div className="mi-actions">
              <Button variant="secondary" onClick={() => setDeleteDialog(null)} disabled={deleteTeam.isPending}>Cancelar</Button>
              <Button className="mi-del-go" onClick={() => deleteTeam.mutate({ teamId })} disabled={deleteTeam.isPending}>{deleteTeam.isPending ? "Eliminando…" : "Eliminar"}</Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

type RowProps = { member: Member; isSelf: boolean; editing: boolean; pendingRole: Role; onRoleChange: (r: Role) => void; onRemove: () => void }

function MembersTable({ label, members, empty, rowProps }: { label: string; members: Member[]; empty: string; rowProps: (m: Member) => RowProps }) {
  if (members.length === 0) return <Card className="mi-empty"><p className="ci-muted">{empty}</p></Card>
  return (
    <Table label={label} className="mi-wrap">
      <thead>
        <tr><th scope="col">Nombre</th><th scope="col">Rol</th><th scope="col"><span className="cu-sr">Acciones</span></th></tr>
      </thead>
      <tbody>{members.map((m) => <MemberRow key={m.id} {...rowProps(m)} />)}</tbody>
    </Table>
  )
}

function MemberRow({ member, isSelf, editing, pendingRole, onRoleChange, onRemove }: RowProps) {
  const showsSelfTrainingHint = !editing && isSelf && member.role === "coach" && member.selfAthlete
  return (
    <tr>
      <td>
        <span className="ci-who">
          <span className="ci-avatar" aria-hidden>{initials(member.userName)}</span>
          <span className="ci-who-text">
            <span className="ci-clip">{member.userName}{isSelf && <span className="ci-muted"> (tú)</span>}</span>
            <span className="ci-muted ci-clip">{member.userEmail}</span>
          </span>
        </span>
      </td>
      <td>
        {editing && !isSelf ? (
          <select className="mi-select" aria-label={`Rol de ${member.userName}`} value={pendingRole} onChange={(e) => onRoleChange(e.target.value as Role)}>
            <option value="athlete">Atleta</option>
            <option value="coach">Coach</option>
          </select>
        ) : (
          <span className="mi-role">{member.role === "coach" ? "Coach" : "Atleta"}{showsSelfTrainingHint && <span className="ci-muted"> · también entrena</span>}</span>
        )}
      </td>
      <td className="mi-end">
        {editing && (isSelf ? <span className="ci-muted">Tu rol se edita aparte</span> : <Button variant="ghost" className="mi-del" onClick={onRemove}>Eliminar</Button>)}
      </td>
    </tr>
  )
}

// ─── Invitaciones ─────────────────────────────────────────────────────────────

function InvitePanel({ teamId, canInvite }: { teamId: string; canInvite: boolean }) {
  const [copied, setCopied] = useState(false)
  const { data: existing, isLoading: loadingExisting } = trpc.teams.getInviteLink.useQuery({ teamId })
  const generate = trpc.teams.generateInviteLink.useMutation()
  const utils = trpc.useUtils()
  const activeToken = generate.data?.token ?? existing?.token ?? null
  const activeExpiry = generate.data?.expiresAt ?? existing?.expiresAt ?? null
  const inviteUrl = activeToken ? `${window.location.origin}/join/${activeToken}` : null

  async function handleCopy() {
    if (!inviteUrl) return
    await navigator.clipboard.writeText(inviteUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  async function handleRegenerate() {
    await generate.mutateAsync({ teamId })
    await utils.teams.getInviteLink.invalidate({ teamId })
    setCopied(false)
  }

  return (
    <Card className="mi-card">
      {!canInvite ? (
        <p className="ci-muted">El equipo está lleno: no se pueden generar invitaciones hasta liberar plazas o ampliar el plan.</p>
      ) : loadingExisting && !inviteUrl ? (
        <Skeleton height={38} />
      ) : inviteUrl ? (
        <>
          <div className="mi-invite">
            <input readOnly value={inviteUrl} aria-label="Enlace de invitación" onFocus={(e) => e.currentTarget.select()} />
            <Button variant="secondary" onClick={handleCopy}>{copied ? <CheckIcon aria-hidden /> : <ClipboardIcon aria-hidden />}{copied ? "Copiado" : "Copiar"}</Button>
          </div>
          <div className="mi-invite-foot">
            <span className="ci-muted">Un solo uso · expira el {activeExpiry ? new Date(activeExpiry).toLocaleDateString("es", { day: "numeric", month: "long" }) : "—"}</span>
            <Button variant="ghost" onClick={handleRegenerate} disabled={generate.isPending}><RefreshCwIcon aria-hidden />Regenerar</Button>
          </div>
        </>
      ) : (
        <div className="mi-invite-foot">
          <span className="ci-muted">El enlace es de un solo uso: el atleta se une al equipo directamente.</span>
          <Button onClick={() => generate.mutate({ teamId })} disabled={generate.isPending}>{generate.isPending ? "Generando…" : "Generar enlace"}</Button>
        </div>
      )}
    </Card>
  )
}

// ─── Grupos ───────────────────────────────────────────────────────────────────

function GruposSection({ teamId, isCoach }: { teamId: string; isCoach: boolean }) {
  const [creating, setCreating] = useState(false)
  const [newGroupName, setNewGroupName] = useState("")
  const [expanded, setExpanded] = useState<string | null>(null)

  const { data: groups, refetch, isLoading } = trpc.groups.list.useQuery({ teamId })
  const { data: members } = trpc.teams.members.useQuery({ teamId })
  const createGroup = trpc.groups.create.useMutation({ onSuccess: () => { void refetch(); setCreating(false); setNewGroupName("") } })
  const deleteGroup = trpc.groups.delete.useMutation({ onSuccess: () => { void refetch() } })
  const addMember = trpc.groups.addMember.useMutation({ onSuccess: () => { void refetch() } })
  const removeMember = trpc.groups.removeMember.useMutation({ onSuccess: () => { void refetch() } })
  const athletes = members?.filter((m) => m.role === "athlete" || m.selfAthlete) ?? []

  return (
    <>
      <div className="mi-sec-head">
        <h2 className="mi-h">Grupos</h2>
        {isCoach && !creating && <Button variant="secondary" onClick={() => setCreating(true)}>Nuevo grupo</Button>}
      </div>
      {creating && (
        <form className="mi-invite" onSubmit={(e) => { e.preventDefault(); if (newGroupName.trim()) createGroup.mutate({ teamId, name: newGroupName.trim() }) }}>
          <input value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} placeholder="Nombre del grupo" aria-label="Nombre del grupo" autoFocus />
          <Button disabled={createGroup.isPending} onClick={() => { if (newGroupName.trim()) createGroup.mutate({ teamId, name: newGroupName.trim() }) }}>Crear</Button>
          <Button variant="secondary" onClick={() => setCreating(false)}>Cancelar</Button>
        </form>
      )}
      {isLoading ? <Skeleton height={52} /> : (groups?.length ?? 0) === 0 ? (
        <Card className="mi-empty"><p className="ci-muted">Sin grupos todavía.{isCoach ? " Crea uno para asignar entrenamientos a varios atletas a la vez." : ""}</p></Card>
      ) : (
        <Table label="Grupos del equipo" className="mi-wrap">
          <thead><tr><th scope="col">Grupo</th><th scope="col">Atletas</th><th scope="col"><span className="cu-sr">Acciones</span></th></tr></thead>
          {groups!.map((g) => {
            const open = expanded === g.id
            const inGroup = new Set(g.members.map((m) => m.athleteId))
            const available = athletes.filter((a) => !inGroup.has(a.userId))
            return (
              <tbody key={g.id}>
                <tr className="ci-clickable" onClick={() => setExpanded(open ? null : g.id)}>
                  <td><button type="button" className="mi-toggle" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setExpanded(open ? null : g.id) }}>{open ? "▾" : "▸"} {g.name}</button></td>
                  <td className="ci-muted">{g.members.length} {g.members.length === 1 ? "atleta" : "atletas"}</td>
                  <td className="mi-end">{isCoach && <Button variant="ghost" className="mi-del" onClick={(e) => { e.stopPropagation(); if (confirm(`¿Eliminar el grupo "${g.name}"?`)) deleteGroup.mutate({ groupId: g.id }) }}>Eliminar</Button>}</td>
                </tr>
                {open && (
                  <tr><td colSpan={3} className="mi-sub">
                    {g.members.length === 0 && <p className="ci-muted">Sin atletas en este grupo.</p>}
                    <ul className="mi-gm">
                      {g.members.map((m) => (
                        <li key={m.athleteId}>
                          <span className="ci-who"><span className="ci-avatar" aria-hidden>{initials(m.name)}</span><span className="ci-who-text"><span className="ci-clip">{m.name}</span><span className="ci-muted ci-clip">{m.email}</span></span></span>
                          {isCoach && <Button variant="ghost" onClick={() => removeMember.mutate({ groupId: g.id, athleteId: m.athleteId })}>Quitar</Button>}
                        </li>
                      ))}
                    </ul>
                    {isCoach && (available.length === 0 ? <p className="ci-muted">Todos los atletas están en el grupo.</p> : (
                      <select className="mi-select" aria-label="Agregar atleta al grupo" value="" onChange={(e) => { if (e.target.value) addMember.mutate({ groupId: g.id, athleteId: e.target.value }) }}>
                        <option value="">Agregar atleta…</option>
                        {available.map((a) => <option key={a.userId} value={a.userId}>{a.userName}</option>)}
                      </select>
                    ))}
                  </td></tr>
                )}
              </tbody>
            )
          })}
        </Table>
      )}
    </>
  )
}

// ─── Cambio de equipo ─────────────────────────────────────────────────────────

type TeamEntry = { team: { id: string; name: string }; role: string }

function TeamSwitcher({ teams, activeTeamId, creating, onCancelCreate }: { teams: TeamEntry[]; activeTeamId: string; creating: boolean; onCancelCreate: () => void }) {
  if (teams.length <= 1 && !creating) return null
  return (
    <div className="mi-teams">
      {teams.length > 1 && (
        <div className="ci-chips" role="group" aria-label="Equipos">
          {teams.map(({ team }) => (
            <Pill key={team.id} href={`/teams/${team.id}/equipo`} variant={team.id === activeTeamId ? "active" : "neutral"} aria-current={team.id === activeTeamId ? "page" : undefined}>{team.name}</Pill>
          ))}
        </div>
      )}
      {creating && <NewTeamForm onCancel={onCancelCreate} className="space-y-2 max-w-xs" />}
    </div>
  )
}

/** Menú "⋯" mínimo: botón + lista de acciones; cierra con clic fuera o Esc. */
function OverflowMenu({ label, items }: { label: string; items: { label: string; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey) }
  }, [open])
  return (
    <div className="cu-fs" ref={root}>
      <Button variant="secondary" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}><MoreHorizontalIcon aria-hidden /></Button>
      {open && (
        <ul className="cu-pop cu-fs-list" role="menu" style={{ left: "auto", right: 0 }}>
          {items.map((it) => (
            <li key={it.label} role="menuitem" tabIndex={0} onClick={() => { setOpen(false); it.onSelect() }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(false); it.onSelect() } }}>{it.label}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
