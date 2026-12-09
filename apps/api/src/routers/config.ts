import { enabledSports } from "../lib/sports"
import { protectedProcedure, router } from "../trpc"

export const configRouter = router({
  // Configuración del entorno que la web y la app móvil necesitan: hoy, los deportes habilitados (ENABLED_SPORTS)
  get: protectedProcedure.query(() => ({ sports: enabledSports() })),
})
