// Herramientas MCP de temporada (flag `seasons`, T5.1): list_seasons, create_season, create_event, schedule_test
// y record_test_result. Envuelven los routers seasons.*, events.* y tests.* con el caller del usuario
// (mismos permisos y reglas: escribe el coach; el atleta lee lo suyo). Ver docs/mcp.md, "Temporadas".

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { conflictingA, EVENT_MODALITIES, EVENT_PRIORITIES, MAX_NAME_CHARS, MAX_NOTES_CHARS, MAX_PHASES, PHASE_KINDS, TEST_KINDS } from "../../services/season-rules"
import { ZONE_DISCIPLINES } from "../../services/athlete-zones-schema"
import { resolveTeamId } from "../context"
import { McpToolError, describeToolError } from "../errors"
import { registerAtletaTool } from "../tool"
import type { McpToolContext } from "../types"

const FEATURE = "seasons" as const

/** Competencias que se pueden asignar en una llamada de create_event. */
export const MAX_EVENT_ASSIGNMENTS = 20

const teamIdInput = z.string().uuid().optional().describe("Equipo (whoami)")
const dateInput = z.string().date()
const idInput = (what: string) => z.string().uuid().describe(what)

const phaseInput = z.object({ kind: z.enum(PHASE_KINDS), startDate: dateInput, endDate: dateInput }).strict()
const priorityInput = z.enum(EVENT_PRIORITIES)

// Resultado de un test: compacto (D45); tests.schedule y tests.recordResult lo validan completo (zoneReferenceSchema)
const REFERENCE_HELP = "{ ftp?, thresholdPaceSecondsPerKm?, cssSecondsPer100m?, hrMax?, hrThreshold? }"
const resultInput = z.object({}).passthrough().describe(`Resultado ${REFERENCE_HELP}`)

type Row = Record<string, unknown>
const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : d)

const seasonSummary = (s: { id: string; athleteId: string; name: string; startDate: string; endDate: string; status: string; updatedAt: Date }) => ({
  seasonId: s.id,
  athleteId: s.athleteId,
  name: s.name,
  startDate: s.startDate,
  endDate: s.endDate,
  status: s.status,
  updatedAt: iso(s.updatedAt),
})

const testView = (t: { id: string; athleteId: string; seasonId: string | null; discipline: string; kind: string; testDate: string; status: string; result: unknown; zoneSetId: string | null; notes: string | null }) => ({
  testId: t.id,
  athleteId: t.athleteId,
  seasonId: t.seasonId,
  discipline: t.discipline,
  kind: t.kind,
  testDate: t.testDate,
  status: t.status,
  result: t.result ?? null,
  zonesConfirmed: t.zoneSetId !== null,
  notes: t.notes,
})

type SeasonEvent = { eventId: string; priority: string; name: string; eventDate: string; modality: string; distanceLabel: string | null; location: string | null; notes: string | null }
const seasonEventView = (e: SeasonEvent) => ({
  eventId: e.eventId,
  priority: e.priority,
  name: e.name,
  eventDate: e.eventDate,
  modality: e.modality,
  distanceLabel: e.distanceLabel,
  location: e.location,
  notes: e.notes,
})

type Detail = Awaited<ReturnType<McpToolContext["caller"]["seasons"]["get"]>>
const seasonDetail = (d: Detail) => ({
  ...seasonSummary(d),
  phases: d.phases.map((p) => ({ phaseId: p.id, kind: p.kind, startDate: p.startDate, endDate: p.endDate })),
  events: d.events.map(seasonEventView),
  tests: d.tests.map(testView),
})

const eventView = (e: { id: string; name: string; eventDate: string; modality: string; distanceLabel: string | null; location: string | null; notes: string | null }) => ({
  eventId: e.id,
  name: e.name,
  eventDate: e.eventDate,
  modality: e.modality,
  distanceLabel: e.distanceLabel,
  location: e.location,
  notes: e.notes,
})

export function registerSeasonTools(server: McpServer, ctx: McpToolContext): void {
  registerAtletaTool(server, ctx, {
    name: "list_seasons",
    title: "Ver temporadas",
    description:
      "Temporadas del equipo, una por atleta, la más reciente primero. " +
      "Con `seasonId`: su detalle (fases, competencias A/B/C, tests con testId).",
    scope: "atleta:read",
    feature: FEATURE,
    input: {
      teamId: teamIdInput,
      seasonId: z.string().uuid().optional(),
      athleteId: z.string().min(1).optional(),
      status: z.enum(["draft", "active", "archived"]).optional(),
    },
    async run(args, c) {
      const teamId = await resolveTeamId(c, args.teamId, "member")
      if (args.seasonId) {
        if (args.athleteId || args.status) throw new McpToolError("INVALID_INPUT", "Con seasonId no uses athleteId ni status.")
        return { teamId, season: seasonDetail(await c.caller.seasons.get({ teamId, seasonId: args.seasonId })) }
      }
      const rows = await c.caller.seasons.list({ teamId, athleteId: args.athleteId, status: args.status })
      return { teamId, seasons: rows.map(seasonSummary) }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "create_season",
    title: "Crear temporada",
    description:
      `Crea la temporada de un atleta (coach), draft por defecto, con fases opcionales (hasta ${MAX_PHASES}, sin traslape; reglas en atleta://guia/periodizacion-temporada). ` +
      "Confirma antes de crear.",
    scope: "atleta:write",
    feature: FEATURE,
    input: {
      teamId: teamIdInput,
      athleteId: z.string().min(1),
      name: z.string().trim().min(1).max(MAX_NAME_CHARS),
      startDate: dateInput,
      endDate: dateInput,
      status: z.enum(["draft", "active"]).optional(),
      phases: z.array(phaseInput).max(MAX_PHASES).optional(),
    },
    async run(args, c) {
      const teamId = await resolveTeamId(c, args.teamId, "coach")
      const { teamId: _t, ...rest } = args
      return { teamId, season: seasonDetail(await c.caller.seasons.create({ teamId, ...rest, phases: args.phases ?? [] } as Parameters<typeof c.caller.seasons.create>[0])) }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "create_event",
    title: "Crear competencia y asignarla",
    description:
      `Crea una competencia (coach) y con \`assign\` la asigna a temporadas con prioridad A/B/C (hasta ${MAX_EVENT_ASSIGNMENTS}); la prioridad es de cada atleta. ` +
      "Una sola A por temporada. Con `eventId` asigna una existente. Confirma antes de crear.",
    scope: "atleta:write",
    feature: FEATURE,
    input: {
      teamId: teamIdInput,
      eventId: z.string().uuid().optional(),
      name: z.string().trim().min(1).max(MAX_NAME_CHARS).optional(),
      eventDate: dateInput.optional(),
      modality: z.enum(EVENT_MODALITIES).optional(),
      distanceLabel: z.string().trim().min(1).max(60).optional(),
      location: z.string().trim().min(1).max(160).optional(),
      notes: z.string().trim().max(MAX_NOTES_CHARS).optional(),
      assign: z
        .array(z.object({ seasonId: idInput("Temporada"), priority: priorityInput }).strict())
        .max(MAX_EVENT_ASSIGNMENTS)
        .optional()
        ,
    },
    async run(args, c) {
      const { eventId, name, eventDate, modality } = args
      if (eventId) {
        if (name !== undefined || eventDate !== undefined || modality !== undefined || args.distanceLabel !== undefined || args.location !== undefined || args.notes !== undefined) {
          throw new McpToolError("INVALID_INPUT", "Con eventId no envíes los datos de la competencia (name, eventDate, modality…): solo se asigna.")
        }
        if (!args.assign?.length) throw new McpToolError("INVALID_INPUT", "Con eventId indica assign: las temporadas y prioridades a asignar.")
      } else if (name === undefined || eventDate === undefined || modality === undefined) {
        throw new McpToolError("INVALID_INPUT", "Indica name, eventDate y modality (o un eventId existente con assign).")
      }
      const assign = args.assign ?? []
      if (new Set(assign.map((a) => a.seasonId)).size !== assign.length) throw new McpToolError("INVALID_INPUT", "assign repite una temporada.")

      const teamId = await resolveTeamId(c, args.teamId, "coach")

      // Antes de crear nada: las temporadas existen en el equipo y ninguna A choca con otra (la regla vive en conflictingA)
      for (const a of assign) {
        const detail = await c.caller.seasons.get({ teamId, seasonId: a.seasonId })
        const clash = conflictingA(detail.events.map((e) => ({ eventId: e.eventId, priority: e.priority })), eventId ?? "", a.priority)
        if (clash) {
          throw new McpToolError("CONFLICT", `La temporada "${detail.name}" (${a.seasonId}) ya tiene una competencia A (${clash}). Cambia su prioridad antes de asignar otra A.`, { seasonId: a.seasonId, existingAEventId: clash })
        }
      }

      const event = eventId
        ? await c.caller.events.list({ teamId }).then((all) => {
            const found = all.find((e) => e.id === eventId)
            if (!found) throw new McpToolError("NOT_FOUND", "Competencia no encontrada. Revisa el eventId.")
            return found
          })
        : await c.caller.events.create({ teamId, name: name!, eventDate: eventDate!, modality: modality!, distanceLabel: args.distanceLabel, location: args.location, notes: args.notes })

      const assigned: { seasonId: string; priority: string }[] = []
      for (const a of assign) {
        try {
          await c.caller.events.assign({ teamId, eventId: event.id, seasonId: a.seasonId, priority: a.priority })
          assigned.push(a)
        } catch (err) {
          // La competencia (si era nueva) y las asignaciones previas ya quedaron: se dice cuáles para reintentar con eventId
          const e = describeToolError(err)
          throw new McpToolError(e.code === "INTERNAL" ? "INTERNAL" : e.code, `${e.message} La competencia ${event.id} ${eventId ? "ya existía" : "ya se creó"}; asignaciones hechas: ${assigned.length}. Reintenta lo que falta con create_event y eventId.`, { eventId: event.id, assigned, failedSeasonId: a.seasonId })
        }
      }
      return { teamId, event: eventView(event), created: eventId === undefined, assigned }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "schedule_test",
    title: "Programar un test",
    description:
      "Programa un test (coach), opcionalmente en una temporada del mismo atleta; queda planned (el resultado después con record_test_result). Confirma antes de crear.",
    scope: "atleta:write",
    feature: FEATURE,
    input: {
      teamId: teamIdInput,
      athleteId: z.string().min(1),
      discipline: z.enum(ZONE_DISCIPLINES),
      kind: z.enum(TEST_KINDS),
      testDate: dateInput,
      seasonId: z.string().uuid().optional(),
      notes: z.string().trim().max(MAX_NOTES_CHARS).optional(),
    },
    async run(args, c) {
      const teamId = await resolveTeamId(c, args.teamId, "coach")
      const { teamId: _t, ...rest } = args
      const row = await c.caller.tests.schedule({ teamId, ...rest } as Parameters<typeof c.caller.tests.schedule>[0])
      return { teamId, test: testView(row) }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "record_test_result",
    title: "Registrar resultado de un test",
    description:
      "Registra el resultado de un test (coach) y lo pasa a hecho; no cambia las zonas (set_athlete_zones, tras confirmar).",
    scope: "atleta:write",
    feature: FEATURE,
    annotations: { destructiveHint: false, idempotentHint: true },
    input: {
      teamId: teamIdInput,
      testId: z.string().uuid(),
      result: resultInput,
      testDate: dateInput.optional(),
    },
    async run(args, c) {
      const teamId = await resolveTeamId(c, args.teamId, "coach")
      const { teamId: _t, ...rest } = args
      const row = await c.caller.tests.recordResult({ teamId, ...rest } as Parameters<typeof c.caller.tests.recordResult>[0])
      return { teamId, test: testView(row) }
    },
  })
}
