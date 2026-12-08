"use client"

// Ajustes · Zonas: método de zonas del equipo (generic | aiym, D60). Con AIYM, el Expediente · Zonas pide Z2, Z4 y Z6.

import { Pill } from "@/components/coach-ui"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { useTeamZoneMethod, type TeamZoneMethod } from "@/lib/team-zone-method"

const OPTIONS: { value: TeamZoneMethod; label: string }[] = [
  { value: "generic", label: "Genérico" },
  { value: "aiym", label: "AIYM" },
]

export function MetodoZonas({ teamId }: { teamId: string }) {
  const utils = trpc.useUtils()
  const { method } = useTeamZoneMethod(teamId)
  const canEnable = useFeature("endurance")
  const set = trpc.teams.setZoneMethod.useMutation({ onSuccess: () => utils.teams.list.invalidate() })

  return (
    <section className="cu-zonas-box" aria-label="Método de zonas">
      <h3 className="cu-zonas-h3">Método de zonas de los atletas</h3>
      <p className="cu-ajustes-p">
        Genérico calcula las zonas con una plantilla estándar. AIYM las arma desde las zonas 2, 4 y 6 del atleta (±3 %) y un criterio para las zonas 7 a 10.
        Cambiarlo no modifica las zonas ya guardadas.
      </p>
      <div className="cu-zonas-row" role="group" aria-label="Método de zonas">
        <span className="cu-zonas-label">Método</span>
        {OPTIONS.map((o) => (
          <Pill
            key={o.value}
            variant={method === o.value ? "active" : "neutral"}
            disabled={!method || set.isPending || !canEnable}
            onClick={() => {
              if (!method || method === o.value || set.isPending) return
              set.mutate({ teamId, method: o.value })
            }}
          >
            {o.label}
          </Pill>
        ))}
      </div>
      {!canEnable && <p className="cu-zonas-hint">Este método aún no está disponible para tu cuenta.</p>}
      {set.isError && (
        <p className="cu-zonas-err" role="alert">
          {set.error.message}
        </p>
      )}
    </section>
  )
}
