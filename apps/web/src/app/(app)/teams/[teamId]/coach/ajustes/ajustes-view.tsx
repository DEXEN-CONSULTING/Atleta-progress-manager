"use client"

// Ajustes del equipo · shell (T2.1): maestro-detalle (V43). Lista de secciones con tarjeta de estado
// a la izquierda y detalle a la derecha. Carga es T2.2; Zonas es T2.3.

import { Card, Pill, StatusMark } from "@/components/coach-ui"
import { useFeature } from "@/lib/features"
import { useTeamSportMode } from "@/lib/team-mode"
import { trpc } from "@/lib/trpc/client"
import { useState } from "react"
import { CargaSection } from "./carga/carga-section"
import { PublicadasSection, usePublished } from "./publicadas/publicadas-section"
import { publishedStatus } from "./publicadas/logic"
import { McpSection } from "./mcp/mcp-section"
import { ModoSection } from "./modo/modo-section"
import { ZonasSection } from "./zonas/zonas-section"
import { SECTIONS, type SectionKey, type StatusSummary, loadStatus, zonesStatus } from "./status"

export function AjustesView({ teamId }: { teamId: string }) {
  const [sel, setSel] = useState<SectionKey>("carga")
  const q = trpc.loadModel.get.useQuery({ teamId })
  const model = q.data?.model
  const pub = usePublished(teamId)
  const mode = useTeamSportMode(teamId)
  const mcpEnabled = useFeature("mcp")
  const sections = SECTIONS.filter((s) => s.key !== "mcp" || mcpEnabled)

  const status = (key: SectionKey): StatusSummary | null => {
    if (key === "miembros") return null
    if (key === "mcp") return null
    if (key === "modo") return { configured: true, text: mode.mode === "multisport" ? "Multideporte" : mode.mode === "classic" ? "Clásico" : "Cargando…" }
    if (key === "publicadas") {
      if (pub.isLoading) return { configured: false, text: "Cargando…" }
      if (pub.isError) return { configured: false, text: "No se pudo leer el estado" }
      return publishedStatus(pub.items.length)
    }
    if (q.isLoading) return { configured: false, text: "Cargando…" }
    if (q.isError) return { configured: false, text: "No se pudo leer el estado" }
    return key === "carga" ? loadStatus(model) : zonesStatus(model)
  }

  return (
    <div className="cu-ajustes">
      <nav className="cu-ajustes-list" aria-label="Secciones de ajustes">
        {sections.map((s) => {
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
                <span className="cu-ajustes-item-status">{s.key === "mcp" ? "URL, apps conectadas y tokens" : "Miembros e invitaciones"}</span>
              )}
            </button>
          )
        })}
      </nav>

      <Card className="cu-ajustes-detail" aria-label={SECTIONS.find((s) => s.key === sel)?.label}>
        {sel === "carga" && <CargaSection teamId={teamId} />}
        {sel === "zonas" && <ZonasSection teamId={teamId} />}
        {sel === "modo" && <ModoSection teamId={teamId} />}
        {sel === "publicadas" && <PublicadasSection teamId={teamId} />}
        {sel === "mcp" && mcpEnabled && <McpSection />}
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
