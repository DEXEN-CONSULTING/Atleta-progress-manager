"use client"

// Interruptor de modo del calendario: "Atleta" (zoom por niveles de un atleta) o "Equipo" (semana de todos).

export type CalMode = "atleta" | "equipo"

export function ModeSwitch({ mode, onChange }: { mode: CalMode; onChange: (m: CalMode) => void }) {
  return (
    <div className="zm-mode" role="group" aria-label="Vista del calendario">
      {(["atleta", "equipo"] as const).map((m) => (
        <button key={m} type="button" className="zm-mode-btn" aria-pressed={mode === m} onClick={() => mode !== m && onChange(m)}>{m === "atleta" ? "Atleta" : "Equipo"}</button>
      ))}
    </div>
  )
}
