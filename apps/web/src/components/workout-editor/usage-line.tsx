"use client"

// Aviso de uso bajo el encabezado (docs/diseno/editor-entrenamientos.md §2.1): a cuántos atletas está asignado el
// entrenamiento y en cuántos planes está. Cada parte en negritas abre un popover con los nombres. Solo modo plantilla.

import { PopoverButton } from "@/components/coach-ui/menu"
import { trpc } from "@/lib/trpc/client"
import { InfoIcon } from "lucide-react"
import Link from "next/link"
import { usageText } from "./usage-logic"

export function UsageLine({ teamId, routineId }: { teamId: string; routineId: string }) {
  const usageQ = trpc.routines.usage.useQuery({ id: routineId }, { retry: false })
  const plansQ = trpc.routines.planUsage.useQuery({ id: routineId }, { retry: false })
  const athletes = usageQ.data?.athletes ?? []
  const plans = plansQ.data?.plans ?? []
  const parts = usageText(athletes.length, plans.length)
  if (!parts) return null

  const athletesPop = (
    <ul className="we-names" aria-label="Atletas con este entrenamiento asignado">
      {athletes.map((a) => (
        <li key={a.athleteId}><Link href={`/teams/${teamId}/coach/atletas/${a.athleteId}`}>{a.name}</Link>{a.sessions > 1 ? ` · ${a.sessions} sesiones` : ""}</li>
      ))}
    </ul>
  )
  const plansPop = (
    <ul className="we-names" aria-label="Planes que usan este entrenamiento">
      {plans.map((p) => <li key={p.id}><Link href={`/teams/${teamId}/coach/constructor/${p.id}`}>{p.name}</Link></li>)}
    </ul>
  )

  return (
    <p className="we-usage">
      <InfoIcon aria-hidden />
      <span>
        {parts.lead}
        {parts.athletes && <PopoverButton label="Atletas con este entrenamiento" content={athletesPop}><b>{parts.athletes}</b></PopoverButton>}
        {parts.athletes && parts.plans && " y en "}
        {!parts.athletes && parts.plans && "En "}
        {parts.plans && <PopoverButton label="Planes que usan este entrenamiento" content={plansPop}><b>{parts.plans}</b></PopoverButton>}
        {". Lo ya asignado no cambia; los cambios se usarán en lo que asignes desde ahora."}
      </span>
    </p>
  )
}
