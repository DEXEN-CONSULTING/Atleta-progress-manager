"use client"

// Ajustes del equipo · shell (T2.1): maestro-detalle (V43). Lista de secciones con tarjeta de estado
// a la izquierda y detalle a la derecha. Carga y Zonas son placeholders (T2.2/T2.3).

import { Card, Pill, StatusMark } from "@/components/coach-ui"
import { trpc } from "@/lib/trpc/client"
import { useState } from "react"
import { SECTIONS, type SectionKey, type StatusSummary, loadStatus, zonesStatus } from "./status"

export function AjustesView({ teamId }: { teamId: string }) {
  const [sel, setSel] = useState<SectionKey>("carga")
  const q = trpc.loadModel.get.useQuery({ teamId })
  const model = q.data?.model

  const status = (key: SectionKey): StatusSummary | null => {
    if (key === "miembros") return null
    if (q.isLoading) return { configured: false, text: "Cargando…" }
    if (q.isError) return { configured: false, text: "No se pudo leer el estado" }
    return key === "carga" ? loadStatus(model) : zonesStatus(model)
  }

  return (
    <div className="cu-ajustes">
      <nav className="cu-ajustes-list" aria-label="Secciones de ajustes">
        {SECTIONS.map((s) => {
          const st = status(s.key)
          return (
            <button
              key={s.key}
              type="button"
              className="cu-ajustes-item"
              aria-current={sel === s.key ? "true" : undefined}
              onClick={() => setSel(s.key)}
            >
              <span className="cu-ajustes-item-title">{s.label}</span>
              {st ? (
                <span className="cu-ajustes-item-status">
                  <StatusMark status={st.configured ? "done" : "pending"} size={16} label={st.configured ? "Configurado" : "Sin configurar"} />
                  {st.text}
                </span>
              ) : (
                <span className="cu-ajustes-item-status">Miembros e invitaciones</span>
              )}
            </button>
          )
        })}
      </nav>

      <Card className="cu-ajustes-detail" aria-label={SECTIONS.find((s) => s.key === sel)?.label}>
        {sel === "carga" && (
          <Soon title="Carga (ECOs)" text="Aquí definirás el puntaje por zona y el factor por disciplina. Mientras no haya tabla, la carga se muestra en sRPE." />
        )}
        {sel === "zonas" && (
          <Soon title="Zonas" text="Aquí cambiarás el número de zonas del equipo, con vista previa del impacto en tus atletas." />
        )}
        {sel === "miembros" && (
          <>
            <h2 className="cu-ajustes-h">Miembros</h2>
            <p className="cu-ajustes-p">Miembros e invitaciones se gestionan en la pantalla de Equipo.</p>
            <div>
              <Pill href={`/teams/${teamId}/equipo`} variant="cta">Ir a Miembros</Pill>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}

function Soon({ title, text }: { title: string; text: string }) {
  return (
    <>
      <h2 className="cu-ajustes-h">{title}</h2>
      <p className="cu-ajustes-p">{text}</p>
      <p className="cu-ajustes-soon">Próximamente</p>
    </>
  )
}
