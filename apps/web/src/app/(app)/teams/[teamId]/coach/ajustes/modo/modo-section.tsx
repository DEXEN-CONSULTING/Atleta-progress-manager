"use client"

// Ajustes · Modo del equipo: Clásico (solo fuerza) o Multideporte (natación, ciclismo y carrera).

import { Pill } from "@/components/coach-ui"
import { useTeamSportMode, type TeamSportMode } from "@/lib/team-mode"
import { trpc } from "@/lib/trpc/client"

export function ModoSection({ teamId }: { teamId: string }) {
  const utils = trpc.useUtils()
  const { mode, canEnable } = useTeamSportMode(teamId)
  const set = trpc.teams.setSportMode.useMutation({
    onSuccess: () => utils.teams.list.invalidate(),
  })

  const options: { value: TeamSportMode; label: string }[] = [
    { value: "classic", label: "Clásico" },
    { value: "multisport", label: "Multideporte" },
  ]

  return (
    <>
      <h2 className="cu-ajustes-h">Modo del equipo</h2>
      <p className="cu-ajustes-p">
        Clásico es solo fuerza. Multideporte suma natación, ciclismo y carrera, con zonas y tests de resistencia.
      </p>
      <div className="cu-zonas-row" role="group" aria-label="Modo del equipo">
        <span className="cu-zonas-label">Modo</span>
        {options.map((o) => (
          <Pill
            key={o.value}
            variant={mode === o.value ? "active" : "neutral"}
            disabled={!mode || set.isPending || (o.value === "multisport" && !canEnable && mode !== "multisport")}
            onClick={() => {
              if (!mode || mode === o.value || set.isPending) return
              if (o.value === "multisport" && !canEnable) return
              set.mutate({ teamId, mode: o.value })
            }}
          >
            {o.label}
          </Pill>
        ))}
      </div>
      {!canEnable && mode !== "multisport" && (
        <p className="cu-zonas-hint">El modo multideporte aún no está disponible para tu cuenta.</p>
      )}
      {set.isError && (
        <p className="cu-zonas-err" role="alert">
          {set.error.message}
        </p>
      )}
    </>
  )
}
