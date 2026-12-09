"use client"

// Equipos (filiales): lista con ubicación y ocupación, alta y edición de nombre, ubicación y límites.

import { Button, Card, MenuButton, Reveal, Sheet, Skeleton, Table, toast } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { MapPinIcon } from "lucide-react"
import { useState } from "react"
import { errMsg, ROLE_LABEL } from "./admin-ui"
import { useRefreshAdmin } from "./solicitudes-tab"

type TeamRow = { id: string; name: string; city: string | null; address: string | null; maxAthletes: number; maxCoaches: number; coaches: number; athletes: number }

export function EquiposTab() {
  const q = trpc.admin.teams.useQuery()
  const [editing, setEditing] = useState<TeamRow | "new" | null>(null)

  if (q.isLoading) {
    return <div className="ad-skel" aria-busy="true" aria-label="Cargando equipos">{[0, 1, 2].map((i) => <Skeleton key={i} height={56} />)}</div>
  }
  if (q.isError || !q.data) {
    return (
      <Card className="ad-empty">
        <p className="ci-muted">No pudimos cargar los equipos.</p>
        <Button variant="secondary" onClick={() => void q.refetch()}>Reintentar</Button>
      </Card>
    )
  }
  const teams = q.data as TeamRow[]
  const current = editing && editing !== "new" ? (teams.find((t) => t.id === editing.id) ?? editing) : editing

  return (
    <Reveal>
      <div className="ad-head">
        <p className="ad-sub">{teams.length} {teams.length === 1 ? "filial" : "filiales"}. Cada una tiene sus propios coaches, atletas, entrenamientos y calendario.</p>
        <Button onClick={() => setEditing("new")}>Nueva filial</Button>
      </div>
      {teams.length === 0 ? (
        <Card className="ad-empty">
          <p><b>Aún no hay filiales.</b></p>
          <p className="ci-muted">Crea la primera para empezar a ubicar coaches y atletas.</p>
        </Card>
      ) : (
        <Table label="Equipos" className="ad-wrap">
          <thead>
            <tr><th scope="col">Filial</th><th scope="col" className="ad-hide-sm">Ubicación</th><th scope="col" className="ad-hide-sm">Coaches</th><th scope="col" className="ad-hide-sm">Atletas</th><th scope="col"><span className="cu-sr">Acciones</span></th></tr>
          </thead>
          <tbody>
            {teams.map((t) => (
              <tr key={t.id}>
                <td>
                  <b>{t.name}</b>
                  <span className="ci-muted ad-show-sm">{t.city ?? "Sin ubicación"} · {t.coaches}/{t.maxCoaches} coaches · {t.athletes}/{t.maxAthletes} atletas</span>
                </td>
                <td className="ad-hide-sm">
                  {t.city || t.address ? (
                    <span className="ci-who-text">
                      <span className="ci-clip">{t.city ?? "—"}</span>
                      {t.address && <span className="ci-muted ci-clip">{t.address}</span>}
                    </span>
                  ) : <span className="ci-muted">Sin ubicación</span>}
                </td>
                <td className="ad-hide-sm">{t.coaches}/{t.maxCoaches}</td>
                <td className="ad-hide-sm">{t.athletes}/{t.maxAthletes}</td>
                <td className="ad-end"><MenuButton label={`Acciones de ${t.name}`} items={[{ label: "Editar y ver miembros", onSelect: () => setEditing(t) }]} /></td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {current && <TeamSheet team={current === "new" ? null : current} onClose={() => setEditing(null)} />}
    </Reveal>
  )
}

function TeamSheet({ team, onClose }: { team: TeamRow | null; onClose: () => void }) {
  const refresh = useRefreshAdmin()
  const create = trpc.admin.createTeam.useMutation()
  const update = trpc.admin.updateTeam.useMutation()
  const members = trpc.admin.teamMembers.useQuery({ teamId: team?.id ?? "" }, { enabled: !!team })
  const [name, setName] = useState(team?.name ?? "")
  const [city, setCity] = useState(team?.city ?? "")
  const [address, setAddress] = useState(team?.address ?? "")
  const [maxCoaches, setMaxCoaches] = useState(String(team?.maxCoaches ?? 3))
  const [maxAthletes, setMaxAthletes] = useState(String(team?.maxAthletes ?? 30))
  const busy = create.isPending || update.isPending
  const limitsOk = Number.isInteger(Number(maxCoaches)) && Number(maxCoaches) >= 1 && Number.isInteger(Number(maxAthletes)) && Number(maxAthletes) >= 1
  const valid = name.trim().length > 0 && limitsOk

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    const fields = { name: name.trim(), city: city.trim(), address: address.trim(), maxCoaches: Number(maxCoaches), maxAthletes: Number(maxAthletes) }
    try {
      if (team) await update.mutateAsync({ teamId: team.id, ...fields })
      else await create.mutateAsync(fields)
      await refresh()
      toast(team ? "Filial actualizada" : `Filial «${fields.name}» creada`)
      onClose()
    } catch (err) {
      toast(errMsg(err, "No se pudo guardar la filial"), { tone: "error" })
    }
  }

  return (
    <Sheet
      title={team ? `Editar ${team.name}` : "Nueva filial"}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button onClick={(e) => void submit(e as unknown as React.FormEvent)} disabled={!valid || busy}>{busy ? "Guardando…" : team ? "Guardar cambios" : "Crear filial"}</Button>
        </>
      }
    >
      <form className="ad-form" onSubmit={(e) => void submit(e)}>
        <label className="ad-field"><span>Nombre</span><input className="ad-input" value={name} maxLength={80} required onChange={(e) => setName(e.target.value)} /></label>
        <label className="ad-field"><span>Ciudad</span><input className="ad-input" value={city} maxLength={80} placeholder="Monterrey, N.L." onChange={(e) => setCity(e.target.value)} /></label>
        <label className="ad-field"><span>Dirección</span><input className="ad-input" value={address} maxLength={200} placeholder="Calle, número, colonia" onChange={(e) => setAddress(e.target.value)} /></label>
        <div className="ad-row2">
          <label className="ad-field"><span>Máx. coaches</span><input className="ad-input" type="number" min={1} step={1} value={maxCoaches} onChange={(e) => setMaxCoaches(e.target.value)} /></label>
          <label className="ad-field"><span>Máx. atletas</span><input className="ad-input" type="number" min={1} step={1} value={maxAthletes} onChange={(e) => setMaxAthletes(e.target.value)} /></label>
        </div>
        <button type="submit" hidden />
      </form>
      {team && (
        <div className="ad-sec">
          <h3><MapPinIcon aria-hidden width={14} height={14} style={{ verticalAlign: "-2px" }} /> Miembros ({members.data?.length ?? "…"})</h3>
          {members.isLoading ? <Skeleton height={40} /> : (members.data ?? []).length === 0 ? (
            <p className="ci-muted">Esta filial aún no tiene miembros. Ubica personas desde Usuarios.</p>
          ) : (
            <ul className="ad-list">
              {(members.data ?? []).map((m) => (
                <li key={m.userId}>
                  <span className="ci-who-text"><span className="ci-clip">{m.name}</span><span className="ci-muted ci-clip">{m.email}</span></span>
                  <span className="ad-tag">{ROLE_LABEL[m.role]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  )
}
