// Herramientas MCP de zonas e historial de un atleta (flag `endurance`, P4c, D49): get_athlete_zones,
// set_athlete_zones y get_athlete_history. Envuelven zones.* e insights.athleteWeek con el caller del usuario (mismos
// permisos: coach del equipo o el propio atleta lee; solo el coach escribe). Ver docs/mcp.md, "Zonas e historial".

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { ZONE_DISCIPLINES } from "../../services/athlete-zones-schema"
import { MAX_ZONE_LABEL_CHARS } from "../../services/athlete-zones-schema"
import { boundedDateSchema, PLAN_DATE_RANGE } from "../../services/training-plan-input"
import { addDays, mondayOf } from "../../services/plan-calendar"
import { todayUtc } from "../../services/session-assign"
import { resolveTeamId } from "../context"
import { McpToolError } from "../errors"
import { registerAtletaTool } from "../tool"
import type { McpToolContext } from "../types"

/** Semanas máximas de get_athlete_history (una consulta de insights.athleteWeek por semana). */
export const MAX_HISTORY_WEEKS = 8
export const DEFAULT_HISTORY_WEEKS = 4

const FEATURE = "endurance" as const
const teamIdInput = z.string().uuid().optional().describe("Equipo; omítelo si solo tienes uno (ver whoami)")
const disciplineInput = z.enum(ZONE_DISCIPLINES)
const dateInput = z.string().date().describe("YYYY-MM-DD")

// Schema PUBLICADO de las zonas: compacto (D45). La validación completa (rangos, orden, topes de ritmo por disciplina)
// la hace zones.set; los errores salen como INVALID_INPUT con su ruta.
const zonesCompact = z
  .array(z.object({ zone: z.number().int() }).passthrough())
  .min(1)
  .max(10)
  .describe(
    `Zonas 1..n (n ≤ 10), en orden y sin huecos. Cada una: { zone, label? (≤ ${MAX_ZONE_LABEL_CHARS}), hrMin/hrMax (lpm), paceMin/paceMax (segundos por km; en natación por 100 m; paceMin = el más rápido), powerMin/powerMax (W), rpeMin/rpeMax (1–10) } con al menos un rango.`,
  )

const REFERENCE_HELP = "{ hrMax?, hrThreshold? (lpm), ftp? (W), thresholdPaceSecondsPerKm?, cssSecondsPer100m? }"
// Referencia publicada sin sus rangos (D45); zones.set y zones.template la validan completa (zoneReferenceSchema)
const referenceCompact = z.object({}).passthrough().describe(REFERENCE_HELP)

type ZoneVersion = { discipline: string; effectiveFrom: string; zones: unknown; reference: unknown }

const toCurrent = (z: ZoneVersion) => ({ discipline: z.discipline, effectiveFrom: z.effectiveFrom, reference: z.reference ?? null, zones: z.zones })

export function registerZoneTools(server: McpServer, ctx: McpToolContext): void {
  registerAtletaTool(server, ctx, {
    name: "get_athlete_zones",
    title: "Ver zonas del atleta",
    description:
      "Zonas de entrenamiento de un atleta (natación, ciclismo, carrera): las vigentes por disciplina (hoy, o en `date`) con sus rangos y referencias (FTP, CSS, umbral…), y el historial resumido de versiones " +
      "(disciplina, vigente desde, número de zonas). `discipline` limita a una. Lo lee el coach del equipo o el propio atleta (athleteId de list_athletes o whoami).",
    scope: "atleta:read",
    feature: FEATURE,
    input: { teamId: teamIdInput, athleteId: z.string().min(1), discipline: disciplineInput.optional(), date: dateInput.optional().describe("Zonas vigentes en esa fecha (por defecto hoy UTC)") },
    async run(args, c) {
      const teamId = await resolveTeamId(c, args.teamId, "member")
      const { current, history } = await c.caller.zones.list({ teamId, athleteId: args.athleteId })
      const wanted = args.discipline ? [args.discipline] : ZONE_DISCIPLINES
      const date = args.date ?? todayUtc(c.now())
      const vigentes = args.date
        ? (await Promise.all(wanted.map((discipline) => c.caller.zones.get({ teamId, athleteId: args.athleteId, discipline, date })))).filter((z) => z !== null)
        : current.filter((z) => wanted.includes(z.discipline))
      return {
        teamId,
        athleteId: args.athleteId,
        date,
        current: vigentes.map(toCurrent),
        history: history
          .filter((h) => wanted.includes(h.discipline))
          .map((h) => ({ discipline: h.discipline, effectiveFrom: h.effectiveFrom, zoneCount: h.zoneCount })),
      }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "set_athlete_zones",
    title: "Guardar zonas del atleta",
    description:
      "Guarda una versión nueva de las zonas de un atleta en una disciplina (solo coach del equipo). Es append-only: cada cambio es una versión con su fecha de vigencia (effectiveFrom, por defecto hoy UTC) y el historial se conserva; guardar otra vez el MISMO día reemplaza esa versión. " +
      `Dos formas: \`zones\` (tú las defines) o \`fromTemplate: { zoneCount: 5|7|8|10, reference }\` (plantilla por defecto calculada con la referencia ${REFERENCE_HELP}; no inventes porcentajes). ` +
      "Equipos con método AIYM: `aiym` (`dryRun` solo calcula). " +
      "`reference` guarda además esos valores (el FTP convierte % FTP a vatios al mostrar). Confirma con el usuario atleta, disciplina, fecha de vigencia y zonas antes de guardar.",
    scope: "atleta:write",
    feature: FEATURE,
    annotations: { destructiveHint: false, idempotentHint: true },
    input: {
      teamId: teamIdInput,
      athleteId: z.string().min(1),
      discipline: disciplineInput,
      zones: zonesCompact.optional(),
      reference: referenceCompact.optional(),
      effectiveFrom: dateInput.optional().describe("Vigente desde (por defecto hoy UTC)"),
      fromTemplate: z
        .object({ zoneCount: z.union([z.literal(5), z.literal(7), z.literal(8), z.literal(10)]), reference: z.object({}).passthrough().describe("Igual que reference") })
        .optional()
        .describe("Plantilla por defecto: excluyente con zones"),
      aiym: z
        .object({})
        .passthrough()
        .optional()
        .describe(
          "Equipos con método AIYM (excluyente con zones y fromTemplate): { hr?, main?: {z2,z4,z6}, max?, oneMin?, fiveSec?, hrMax?, criteria?: {z7z8?, z9z10?} }; detalle en atleta://guia/resistencia",
        ),
      dryRun: z.boolean().optional().describe("Con aiym: solo calcula"),
    },
    async run(args, c) {
      if ([args.zones, args.fromTemplate, args.aiym].filter((v) => v !== undefined).length !== 1) {
        throw new McpToolError("INVALID_INPUT", "Indica exactamente uno de zones, fromTemplate o aiym.")
      }
      if (args.dryRun && !args.aiym) throw new McpToolError("INVALID_INPUT", "dryRun solo aplica con aiym.")
      if (args.fromTemplate && args.reference) {
        throw new McpToolError("INVALID_INPUT", "Con fromTemplate la referencia va dentro de fromTemplate.reference (no uses reference).")
      }
      const teamId = await resolveTeamId(c, args.teamId, "coach")
      const base = { teamId, athleteId: args.athleteId, discipline: args.discipline, effectiveFrom: args.effectiveFrom }
      if (args.aiym) {
        const aiymInput = { teamId, discipline: args.discipline, ...(args.aiym as object) } as Parameters<typeof c.caller.zones.aiymPropose>[0]
        if (args.dryRun) {
          const p = await c.caller.zones.aiymPropose(aiymInput)
          return { teamId, athleteId: args.athleteId, discipline: args.discipline, saved: false, zoneCount: p.zoneCount, zones: p.zones, warnings: p.warnings }
        }
        const saved = await c.caller.zones.aiymSave({ ...aiymInput, athleteId: args.athleteId, effectiveFrom: args.effectiveFrom })
        return { teamId, athleteId: args.athleteId, saved: true, ...toCurrent(saved), zoneCount: saved.zones.length, aiym: true, warnings: saved.warnings }
      }
      const saved = args.fromTemplate
        ? await c.caller.zones.set({
            ...base,
            zones: await c.caller.zones.template({ discipline: args.discipline, reference: args.fromTemplate.reference as never, zoneCount: args.fromTemplate.zoneCount }),
            reference: args.fromTemplate.reference as never,
          })
        : await c.caller.zones.set({ ...base, zones: args.zones as Parameters<typeof c.caller.zones.set>[0]["zones"], reference: args.reference as Parameters<typeof c.caller.zones.set>[0]["reference"] })
      return { teamId, athleteId: args.athleteId, ...toCurrent(saved), zoneCount: saved.zones.length, fromTemplate: args.fromTemplate !== undefined }
    },
  })

  registerAtletaTool(server, ctx, {
    name: "get_athlete_history",
    title: "Historial del atleta",
    description:
      `Historial reciente de un atleta por semanas (lunes–domingo), de la más antigua a la más reciente: por semana y disciplina, sesiones (planificadas, completadas, saltadas, vencidas), cumplimiento %, minutos y metros programados y completados, minutos por zona, RPE medio, sRPE y los comentarios del atleta. ` +
      `Las zonas usadas son las vigentes en la fecha de cada sesión. weeks 1..${MAX_HISTORY_WEEKS} (por defecto ${DEFAULT_HISTORY_WEEKS}); la última semana es la que contiene endDate (por defecto hoy UTC). Lo lee el coach del equipo o el propio atleta. Úsalo antes de ajustar un plan.`,
    scope: "atleta:read",
    feature: FEATURE,
    input: {
      teamId: teamIdInput,
      athleteId: z.string().min(1),
      weeks: z.number().int().min(1).max(MAX_HISTORY_WEEKS).optional().describe(`Semanas a revisar (por defecto ${DEFAULT_HISTORY_WEEKS})`),
      endDate: boundedDateSchema.optional().describe(`La última semana es la que contiene esta fecha, ${PLAN_DATE_RANGE[0]} a ${PLAN_DATE_RANGE[1]} (por defecto hoy UTC)`),
    },
    async run(args, c) {
      const teamId = await resolveTeamId(c, args.teamId, "member")
      const weeks = args.weeks ?? DEFAULT_HISTORY_WEEKS
      const last = mondayOf(args.endDate ?? todayUtc(c.now()))
      const starts = Array.from({ length: weeks }, (_, i) => addDays(last, -7 * (weeks - 1 - i)))
      const results = await Promise.all(starts.map((from) => c.caller.insights.athleteWeek({ teamId, athleteId: args.athleteId, from, to: addDays(from, 6) })))
      return {
        teamId,
        athleteId: args.athleteId,
        today: results[0]?.today ?? todayUtc(c.now()),
        weeks: results.map((w) => ({
          from: w.from,
          to: w.to,
          sessions: w.totals.sessions,
          compliancePct: w.totals.compliancePct,
          disciplines: w.disciplines
            .filter((d) => d.sessions.planned > 0)
            .map((d) => ({
              discipline: d.discipline,
              sessions: d.sessions,
              compliancePct: d.compliancePct,
              ...(d.minutes && { minutes: d.minutes }),
              ...(d.meters && { meters: d.meters }),
              ...(d.byZone && d.byZone.length > 0 && { byZone: d.byZone.map((z) => ({ zone: z.zone, plannedMinutes: z.plannedMinutes, completedMinutes: z.completedMinutes })) }),
              rpe: d.rpe,
              srpe: d.srpe.total,
              ...(d.discipline !== "strength" && { estimated: d.estimated }),
            })),
          comments: w.comments.map((m) => ({ date: m.date, name: m.name, discipline: m.discipline, rpe: m.rpe, ecs: m.ecs, comment: m.comment })),
        })),
      }
    },
  })
}
