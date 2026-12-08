"use client"

// Ficha de ejercicio del coach (Biblioteca › Ejercicios): hoja lateral compartida (`Sheet`) con el diseño claro del portal.
// Solo lectura; con `onToggleSave` muestra el botón de guardar. La versión oscura (`exercise-detail-sheet`) queda para el atleta.

import { Sheet } from "@/components/coach-ui/sheet"
import type { ExerciseDetail } from "@/components/exercise-detail-sheet"
import { YouTubePlayer } from "@/components/youtube-player"
import { deriveBodyZone, ZONE_CONFIG } from "@/lib/body-zones"
import { BookmarkIcon, FlameIcon, ZapIcon } from "lucide-react"
import "./exercise-detail.css"

const DIFFICULTY = { beginner: "Principiante", intermediate: "Intermedio", advanced: "Avanzado" } as const
const PATTERNS: Record<string, string> = {
  push: "Empuje", pull: "Jalón", squat: "Sentadilla", hinge: "Bisagra",
  carry: "Cargada", rotation: "Rotación", isometric: "Isométrico", mobility: "Movilidad", core: "Core",
}

export function CoachExerciseDetail({ exercise: ex, onClose, isSaved, onToggleSave, isMutating = false }: {
  exercise: ExerciseDetail
  onClose: () => void
  isSaved?: boolean
  onToggleSave?: () => void
  isMutating?: boolean
}) {
  const zone = deriveBodyZone(ex.muscles)
  const zoneLabel = zone ? ZONE_CONFIG[zone].label : null
  const primary = ex.muscles.filter((m) => m.role === "primary")
  const secondary = ex.muscles.filter((m) => m.role === "secondary")
  return (
    <Sheet
      title={ex.name}
      subtitle={ex.authorName ? `Creado por ${ex.authorName}` : undefined}
      onClose={onClose}
      width={480}
      footer={onToggleSave !== undefined && isSaved !== undefined ? (
        <button type="button" className={`cu-btn cu-btn-secondary exd-save${isSaved ? " is-on" : ""}`} onClick={onToggleSave} disabled={isMutating} aria-pressed={isSaved}>
          <BookmarkIcon aria-hidden />{isSaved ? "Quitar de guardados" : "Guardar"}
        </button>
      ) : undefined}
    >
      <div className="exd">
        {ex.youtubeVideoId && (
          <div className="wu-light exd-video">
            <YouTubePlayer videoId={ex.youtubeVideoId} title={ex.name} orientation={ex.videoOrientation ?? "horizontal"} />
          </div>
        )}
        <div className="exd-tags">
          {zoneLabel && <span className="cu-chip cu-chip-flat">{zoneLabel}</span>}
          {ex.difficulty && <span className="cu-chip cu-chip-flat">{DIFFICULTY[ex.difficulty]}</span>}
          {ex.movementPatterns.map((p) => <span key={p} className="cu-chip cu-chip-flat">{PATTERNS[p] ?? p}</span>)}
          {ex.suitableFor === "warmup" && <span className="cu-chip cu-chip-flat"><FlameIcon aria-hidden />Calentamiento</span>}
          {ex.suitableFor === "evaluation" && <span className="cu-chip cu-chip-flat"><ZapIcon aria-hidden />Evaluación</span>}
        </div>
        {ex.description && <p className="exd-desc">{ex.description}</p>}
        {primary.length > 0 && (
          <section className="exd-sec">
            <h3>Músculos primarios</h3>
            <div className="exd-tags">{primary.map((m) => <span key={m.muscleId} className="cu-chip cu-chip-good">{m.muscleName}</span>)}</div>
          </section>
        )}
        {secondary.length > 0 && (
          <section className="exd-sec">
            <h3>Secundarios y estabilizadores</h3>
            <div className="exd-tags">{secondary.map((m) => <span key={m.muscleId} className="cu-chip cu-chip-flat">{m.muscleName}</span>)}</div>
          </section>
        )}
        {ex.equipment.length > 0 && (
          <section className="exd-sec">
            <h3>Equipamiento</h3>
            <div className="exd-tags">{ex.equipment.map((e) => <span key={e.equipmentId} className="cu-chip cu-chip-flat">{e.equipmentName}</span>)}</div>
          </section>
        )}
        {ex.contraindications && (
          <section className="exd-sec">
            <h3>Contraindicaciones</h3>
            <p className="exd-warn">{ex.contraindications}</p>
          </section>
        )}
      </div>
    </Sheet>
  )
}
