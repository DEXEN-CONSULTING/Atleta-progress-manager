import type { RouterOutputs } from "@atleta/api/types"

type Out = RouterOutputs["globalEvents"]
/** Lo que muestra una tarjeta (sin descripción ni imagen grande). */
export type EventSummary = Out["list"][number]
export type EventDetail = Out["get"]
