import type { inferRouterOutputs } from "@trpc/server"
import { createCallerFactory, router } from "../trpc"
import { adminRouter } from "./admin"
import { dashboardRouter } from "./dashboard"
import { endurancePiecesRouter } from "./endurancePieces"
import { eventsRouter } from "./events"
import { exercisesRouter } from "./exercises"
import { configRouter } from "./config"
import { globalEventsRouter } from "./globalEvents"
import { insightsRouter } from "./insights"
import { loadModelRouter } from "./loadModel"
import { mcpRouter } from "./mcp"
import { notificationsRouter } from "./notifications"
import { onboardingRouter } from "./onboarding"
import { plansRouter } from "./plans"
import { preferencesRouter } from "./preferences"
import { rmsRouter } from "./rms"
import { routinesRouter } from "./routines"
import { seasonsRouter } from "./seasons"
import { seasonTemplatesRouter } from "./seasonTemplates"
import { sessionsRouter } from "./sessions"
import { shareRouter } from "./share"
import { teamsRouter } from "./teams"
import { testsRouter } from "./tests"
import { zonesRouter } from "./zones"

export const appRouter = router({
  admin: adminRouter,
  teams: teamsRouter,
  exercises: exercisesRouter,
  config: configRouter,
  routines: routinesRouter,
  sessions: sessionsRouter,
  rms: rmsRouter,
  preferences: preferencesRouter,
  onboarding: onboardingRouter,
  share: shareRouter,
  mcp: mcpRouter,
  notifications: notificationsRouter,
  plans: plansRouter,
  zones: zonesRouter,
  loadModel: loadModelRouter,
  insights: insightsRouter,
  dashboard: dashboardRouter,
  seasons: seasonsRouter,
  seasonTemplates: seasonTemplatesRouter,
  events: eventsRouter,
  globalEvents: globalEventsRouter,
  tests: testsRouter,
  endurancePieces: endurancePiecesRouter,
})

export type AppRouter = typeof appRouter
/** Salidas de los procedimientos (la web las usa para tipar props sin repetir formas). */
export type RouterOutputs = inferRouterOutputs<AppRouter>

// Caller del servidor: las herramientas MCP llaman a los procedimientos con un contexto
// sintético del usuario (ver mcp/context.ts), así pasan por los mismos asserts que la web.
export const createCaller = createCallerFactory(appRouter)
