// Aviso del calendario: delega en el toast compartido de coach-ui (un aviso a la vez, sobrevive a la navegación).

import { toast } from "@/components/coach-ui"

export const say = (text: string, error = false): void => toast(text, error ? { tone: "error" } : {})
