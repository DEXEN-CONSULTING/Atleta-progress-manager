import type { Status } from "@/components/coach-ui/status-mark"
import type { CalStatus } from "./logic"

/** Estado del calendario → marca del sistema de diseño. */
export const markOf = (s: CalStatus): Status => (s === "completed" ? "done" : s)
