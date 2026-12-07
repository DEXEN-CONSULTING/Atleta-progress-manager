"use client"

// Vista de detalle de un enlace de rutina compartida: el mismo lugar donde el
// entrenador comparte, revisa asistencia y desactiva. Se llega aquí desde el
// Historial (enlaces activos) o justo después de generarlo al asignar.

import { Button } from "@/components/coach-ui"
import { CopyButton, Stat } from "@/components/share-routine"
import { Dialog } from "@/components/workout-ui/dialog"
import { BackLink, useSmartBack } from "@/components/workout-ui/smart-back"
import { WorkoutPage } from "@/components/workout-ui/workout-page"
import { trpc } from "@/lib/trpc/client"
import { Share2Icon, UserIcon } from "lucide-react"
import { Suspense, useState } from "react"

const sc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const STATUS: Record<string, { label: string; s: string }> = {
  active:    { label: "Entrenando",  s: "active" },
  completed: { label: "Terminó",     s: "completed" },
  claimed:   { label: "Se registró", s: "scheduled" },
}

export function ShareLinkView(props: { teamId: string; routineId: string }) {
  return (
    <Suspense fallback={null}>
      <ShareLinkInner {...props} />
    </Suspense>
  )
}

function ShareLinkInner({ teamId, routineId }: { teamId: string; routineId: string }) {
  // Sin historial dentro de la app se vuelve al Historial (allí se listan los enlaces activos)
  const fallback = `/teams/${teamId}/rutinas`
  const { goBack } = useSmartBack(fallback)

  const { data: attendance, isLoading } = trpc.share.attendance.useQuery(
    { routineId },
    { refetchInterval: 8000 },
  )
  const revokeLink = trpc.share.revokeLink.useMutation({ onSuccess: () => goBack() })
  const [confirmRevoke, setConfirmRevoke] = useState(false)

  if (isLoading) {
    return (
      <WorkoutPage narrow>
        <BackLink fallback={fallback} />
        <div className="cu-skel" style={{ height: 40, width: "60%", borderRadius: 12 }} />
        <div className="cu-skel" style={{ height: 220, borderRadius: 20 }} />
        <div className="cu-skel" style={{ height: 140, borderRadius: 20 }} />
      </WorkoutPage>
    )
  }

  // El enlace se desactivó (por este entrenador u otro) mientras la página estaba abierta
  if (!attendance) {
    return (
      <WorkoutPage narrow>
        <BackLink fallback={fallback} />
        <div className="wu-card wu-empty">
          <strong>Este enlace ya no está activo</strong>
          <p>Genera uno nuevo al asignar el entrenamiento si quieres seguir compartiéndolo.</p>
        </div>
      </WorkoutPage>
    )
  }

  const url = `${window.location.origin}/r/${attendance.code}`
  const started = attendance.workouts.length
  const completed = attendance.workouts.filter((w) => w.status !== "active").length
  const claimed = attendance.workouts.filter((w) => w.claimedByName != null).length

  return (
    <WorkoutPage narrow>
      <BackLink fallback={fallback} />
      <header className="wu-head">
        <div className="wu-head-text">
          <p className="cu-eyebrow">
            Enlace activo desde {new Date(attendance.createdAt).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}
          </p>
          <h1 className="cu-title">{sc(attendance.routineName)}</h1>
        </div>
        <div className="wu-head-actions">
          <Button variant="ghost" onClick={() => setConfirmRevoke(true)}>Desactivar enlace</Button>
        </div>
      </header>

      {/* ── Compartir ── */}
      <section className="wu-card wu-stack">
        <h2 className="wu-h">Compartir</h2>

        <div className="wu-field">
          <span className="wu-label">Código</span>
          <div className="sl-row">
            <p className="sl-code">{attendance.code}</p>
            <CopyButton value={attendance.code} label="Copiar código" />
          </div>
          <p className="wu-hint">También pueden entrar a <strong>{window.location.host}/r</strong> y escribir el código.</p>
        </div>

        <div className="wu-field">
          <span className="wu-label">Enlace</span>
          <div className="sl-row">
            <p className="sl-url">{url}</p>
            <CopyButton value={url} label="Copiar enlace" />
          </div>
        </div>

        <a
          href={`https://wa.me/?text=${encodeURIComponent(`Te comparto este entrenamiento: ${url}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="cu-btn cu-btn-primary sl-share"
        >
          <Share2Icon /> Enviar por WhatsApp
        </a>

        <div className="sl-stats">
          <Stat label="Empezaron" value={started} />
          <Stat label="Terminaron" value={completed} />
          <Stat label="Se registraron" value={claimed} />
        </div>
      </section>

      {/* ── Asistencia ── */}
      <section className="wu-card wu-stack">
        <h2 className="wu-h">Asistencia</h2>
        {attendance.workouts.length === 0 ? (
          <p className="wu-hint">Nadie ha entrado todavía. Comparte el enlace o el código.</p>
        ) : (
          <ul className="sl-list">
            {attendance.workouts.map((w) => {
              const cfg = w.claimedByName ? STATUS.claimed : STATUS[w.status] ?? STATUS.active
              return (
                <li key={w.id} className="sl-item">
                  <span className="sl-avatar" aria-hidden><UserIcon /></span>
                  <div className="sl-item-text">
                    <p className="sl-name">{w.claimedByName ?? "Invitado"}</p>
                    <p className="wu-hint">
                      {new Date(w.startedAt).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}
                      {" · "}{w.doneSets} de {w.totalSets} series
                    </p>
                  </div>
                  <span className="wu-status" data-s={cfg.s}>{cfg.label}</span>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <Dialog
        open={confirmRevoke}
        onClose={() => setConfirmRevoke(false)}
        title="¿Desactivar el enlace?"
        tone="danger"
        actions={
          <>
            <button type="button" className="cu-btn cu-btn-secondary" onClick={() => setConfirmRevoke(false)}>Cancelar</button>
            <button type="button" className="cu-btn cu-btn-danger" onClick={() => revokeLink.mutate({ routineId })} disabled={revokeLink.isPending}>
              {revokeLink.isPending ? "Desactivando…" : "Desactivar"}
            </button>
          </>
        }
      >
        <p>El enlace dejará de funcionar para quien no lo haya abierto todavía. Los entrenamientos ya hechos se conservan.</p>
        {revokeLink.isError && <p role="alert" style={{ color: "var(--cu-bad)" }}>No se pudo desactivar. Intenta de nuevo.</p>}
      </Dialog>
    </WorkoutPage>
  )
}
