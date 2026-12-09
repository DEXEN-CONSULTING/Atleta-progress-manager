// Seed demo MULTIDEPORTE para el dashboard del coach. Solo se ejecuta con SEED_DEMO_MULTISPORT=true
// (ver run-migrations.ts). Idempotente y barato:
//  - Capa estática (cuentas, equipos, rutinas, planes, modelo de carga): IDs deterministas (uuid v5) + ON CONFLICT DO NOTHING.
//  - Capa fechada (sesiones, asignaciones, zonas, temporadas, eventos, tests): se genera RELATIVA A HOY. Si la
//    sesión más nueva del equipo ya no cubre ≥ 4 semanas hacia adelante (el horizonte sembrado es +8 semanas) o no hay
//    ninguna completada desde ayer (historial congelado), se borra y regenera SOLO lo que pertenece
//    al equipo demo (por su id determinista). Si sigue vigente, el seed termina sin tocar nada.
// Puede apoyarse en el catálogo de ejercicios de 04_exercises.sql; si está vacío, omite la fuerza.
import { createHash } from "node:crypto"
import { and, asc, eq, isNull, max } from "drizzle-orm"
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js"
import {
  account,
  athleteSession,
  athleteTest,
  athleteZoneSet,
  exercise,
  routine,
  season,
  seasonEvent,
  seasonPhase,
  sessionExercise,
  sessionSetTarget,
  team,
  teamEvent,
  teamGroup,
  teamGroupMember,
  teamLoadModel,
  teamMember,
  trainingPlan,
  trainingPlanAssignment,
  trainingPlanWeek,
  trainingPlanWorkout,
  trainingSession,
  user,
} from "../schema"
import type {
  AthleteZoneJson,
  AthleteZoneReference,
  EnduranceContent,
  EnduranceNode,
  EnduranceRepeat,
  EnduranceStep,
  RoutineContent,
  RoutineExerciseContent,
} from "../schema"

// ─── Constantes ───────────────────────────────────────────────────────────────

const NS = "6f1c2b7e-9d3a-5c41-8e0b-4a7d21c5f903"
// Mismo hash de credencial que tester@gmail.com en 03_accounts.sql (contraseña 12345678)
const PASSWORD_HASH =
  "3c3f2ffdce52b5af0ab948bb853c4494:0cd1251b1c175ec7ba54c58429c9724cab33baea2b2aa6c6db72d514c83f3b655a52e7d9c512288e9f0574fc614169c56186d908ce81576c193fa45841c015e1"

export const DEMO_CLUB_TEAM_NAME = "Demo Club Triatlón"
export const DEMO_COACH_EMAIL = "coach.club@atleta.com"
export const DEMO_EMPTY_COACH_EMAIL = "coach.nuevo@atleta.com"

/** UUID v5 determinista (sin dependencias). */
export function uuid5(name: string, ns: string = NS): string {
  const h = createHash("sha1").update(Buffer.from(ns.replace(/-/g, ""), "hex")).update(name).digest()
  h[6] = (h[6]! & 0x0f) | 0x50
  h[8] = (h[8]! & 0x3f) | 0x80
  const x = h.subarray(0, 16).toString("hex")
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`
}
const id = (key: string) => uuid5(key)

/** Número pseudoaleatorio estable en [0, 1) a partir de una clave. */
const rand = (key: string) => parseInt(createHash("sha1").update(key).digest("hex").slice(0, 8), 16) / 0x1_0000_0000

// ─── Fechas (YYYY-MM-DD, siempre UTC) ─────────────────────────────────────────

const toDate = (s: string) => new Date(`${s}T00:00:00Z`)
export const addDays = (s: string, n: number) => new Date(toDate(s).getTime() + n * 86_400_000).toISOString().slice(0, 10)
export const mondayOf = (s: string) => addDays(s, -((toDate(s).getUTCDay() + 6) % 7))

// ─── Atletas ──────────────────────────────────────────────────────────────────

type Profile = "tri" | "swim" | "run" | "bike" | "str"
type Disc = "swim" | "bike" | "run"
type AthleteDef = {
  n: number
  name: string
  profile: Profile
  css?: number // s por 100 m
  ftp?: number // W
  tp?: number // ritmo de umbral, s/km
  hr?: number // FC máx.
  /** Días desde que se calcularon las zonas por disciplina; null/ausente = sin zonas. */
  zones: Partial<Record<Disc, number | null>>
  firstWeek?: number
  lastWeek?: number
  noSeason?: boolean
  seasonDraft?: boolean
  noPlan?: boolean
}

/** Semanas hacia adelante con sesiones planificadas (pendientes, sin resultados). */
const FUTURE_WEEKS = 8

const ATHLETES: AthleteDef[] = [
  { n: 1, name: "Santiago Hernández Ruiz", profile: "tri", css: 98, ftp: 255, tp: 285, hr: 188, zones: { swim: 30, bike: 30, run: 45 } },
  { n: 2, name: "Valentina Cruz Mendoza", profile: "tri", css: 105, ftp: 205, tp: 300, hr: 190, zones: { swim: 70, bike: 70, run: 25 } },
  { n: 3, name: "Diego Ramírez Soto", profile: "tri", css: 92, ftp: 285, tp: 270, hr: 185, zones: { swim: 20, bike: 20, run: 20 } },
  { n: 4, name: "Camila Torres Vega", profile: "tri", css: 108, ftp: 190, tp: 315, hr: 192, zones: { swim: 40, bike: 90, run: 40 }, lastWeek: 0 },
  { n: 5, name: "Mateo Gutiérrez Luna", profile: "tri", css: 100, ftp: 240, tp: 295, hr: 186, zones: { swim: 35, bike: null, run: 35 } },
  { n: 6, name: "Ximena Castillo Ríos", profile: "swim", css: 88, zones: { swim: 28 } },
  { n: 7, name: "Emiliano Flores Paredes", profile: "swim", css: 96, zones: { swim: 75 } },
  { n: 8, name: "Renata Morales Ibarra", profile: "swim", css: 112, zones: { swim: 15 } },
  { n: 9, name: "Sebastián Ortega Navarro", profile: "run", tp: 255, hr: 183, zones: { run: null } },
  { n: 10, name: "Regina Salazar Pineda", profile: "run", tp: 310, hr: 191, zones: { run: 33 }, lastWeek: 0 },
  { n: 11, name: "Joaquín Domínguez Rojas", profile: "run", tp: 280, hr: 187, zones: { run: 100 }, seasonDraft: true },
  { n: 12, name: "Fernanda Aguilar Medina", profile: "bike", ftp: 220, hr: 184, zones: { bike: 22 } },
  { n: 13, name: "Rodrigo Villarreal Cano", profile: "bike", ftp: 270, hr: 189, zones: { bike: 10 }, firstWeek: -3, noSeason: true },
  { n: 14, name: "Daniela Espinoza Carrillo", profile: "str", zones: {}, noSeason: true },
  { n: 15, name: "Alejandro Guerrero Peña", profile: "str", zones: {}, noSeason: true, noPlan: true },
]
/** Grupos del equipo demo (para probar la función `groups`). Varios atletas están en más de un grupo; el último está vacío a propósito. */
const GROUPS: { key: string; name: string; athletes: number[] }[] = [
  { key: "elite", name: "Elite triatlón", athletes: [1, 2, 3] },
  { key: "ini", name: "Iniciación", athletes: [4, 5, 14, 15] },
  { key: "run10k", name: "Grupo carrera 10K", athletes: [1, 3, 9, 10, 11] },
  { key: "swim", name: "Natación máster", athletes: [2, 6, 7, 8] },
  { key: "bike", name: "Ciclismo de ruta", athletes: [12, 13, 3] },
  { key: "fuerza", name: "Fuerza y movilidad", athletes: [10, 14, 15] },
  { key: "vacio", name: "Nuevos ingresos 2027", athletes: [] },
]
const emailOf = (n: number) => `atleta${String(n).padStart(2, "0")}.club@atleta.com`

// ─── Zonas (misma plantilla que @atleta/endurance; no se importa para evitar un ciclo de paquetes) ────

const HR_B = [0.5, 0.68, 0.78, 0.85, 0.92, 0.98, 1.03, 1.07, 1.1]
const POWER_B = [0, 0.55, 0.75, 0.87, 0.95, 1.05, 1.2, 1.5, 2.0]
const RUN_B = [0.6, 0.72, 0.8, 0.87, 0.93, 0.98, 1.03, 1.08, 1.15]
const SWIM_B = [0.75, 0.82, 0.88, 0.93, 0.97, 1.0, 1.04, 1.08, 1.15]
const LABELS = ["Recuperación", "Fondo", "Aeróbica", "Tempo", "Umbral", "VO2 máx", "Anaeróbica", "Sprint"]

function intRange(b: number[], i: number, base: number): [number, number] {
  const lo = i === 0 ? Math.round(b[0]! * base) : Math.round(b[i]! * base) + 1
  return [lo, Math.max(lo, Math.round(b[i + 1]! * base))]
}
function paceRange(b: number[], i: number, thr: number): [number, number] {
  const slow = Math.round(thr / b[i]!)
  const fastEdge = Math.round(thr / b[i + 1]!)
  return [Math.min(i === b.length - 2 ? fastEdge : fastEdge + 1, slow), slow]
}
export function zonesFor(d: Disc, ref: AthleteZoneReference): AthleteZoneJson[] {
  const hrThr = ref.hrThreshold ?? (ref.hrMax ? ref.hrMax * 0.9 : undefined)
  return LABELS.map((label, i) => {
    const z: AthleteZoneJson = { zone: i + 1, label }
    if (d === "run" && ref.thresholdPaceSecondsPerKm) [z.paceMin, z.paceMax] = paceRange(RUN_B, i, ref.thresholdPaceSecondsPerKm)
    if (d === "swim" && ref.cssSecondsPer100m) [z.paceMin, z.paceMax] = paceRange(SWIM_B, i, ref.cssSecondsPer100m)
    if (d === "bike" && ref.ftp) [z.powerMin, z.powerMax] = intRange(POWER_B, i, ref.ftp)
    if (hrThr !== undefined && d !== "swim") {
      const [lo, hi] = intRange(HR_B, i, hrThr)
      z.hrMin = lo
      z.hrMax = i === 7 && ref.hrMax && ref.hrMax > lo ? Math.round(ref.hrMax) : hi
    }
    return z
  })
}
function referenceFor(a: AthleteDef, d: Disc, ageDays: number): AthleteZoneReference {
  // Un poco peor cuanto más viejas son las zonas (el atleta mejoró desde entonces)
  const k = 1 + Math.min(ageDays, 120) / 4000
  if (d === "swim") return { cssSecondsPer100m: Math.round(a.css! * k) }
  if (d === "bike") return { ftp: Math.round(a.ftp! / k), hrMax: a.hr }
  return { thresholdPaceSecondsPerKm: Math.round(a.tp! * k), hrMax: a.hr }
}

// ─── Rutinas de resistencia (contenido v2) ────────────────────────────────────

type RoutineDef = {
  key: string
  name: string
  discipline: "strength" | Disc
  kind: "warmup" | "main" | "recovery"
  content: EnduranceContent | RoutineContent
  minutes: number
  published: boolean
  intensity: -1 | 0 | 1
}

function builder(rk: string) {
  let n = 0
  const step = (phase: EnduranceStep["phase"], measure: EnduranceStep["measure"], extra: Partial<EnduranceStep> = {}): EnduranceStep => ({
    type: "step",
    id: id(`step:${rk}:${n++}`),
    phase,
    measure,
    ...extra,
  })
  const rep = (times: number, steps: EnduranceNode[], extra: Partial<EnduranceRepeat> = {}): EnduranceRepeat => ({
    type: "repeat",
    id: id(`rep:${rk}:${n++}`),
    times,
    steps,
    ...extra,
  })
  return { step, rep }
}
const m = (meters: number) => ({ kind: "distance", meters }) as const
const t = (seconds: number) => ({ kind: "time", seconds }) as const

function enduranceRoutines(): RoutineDef[] {
  const out: RoutineDef[] = []
  const add = (key: string, name: string, d: Disc, minutes: number, intensity: -1 | 0 | 1, published: boolean, env: EnduranceContent["environment"], build: (b: ReturnType<typeof builder>) => EnduranceNode[], notes?: string) => {
    const b = builder(key)
    out.push({ key, name, discipline: d, kind: "main", minutes, published, intensity, content: { v: 2, format: "endurance", discipline: d, environment: env, ...(notes ? { notes } : {}), steps: build(b) } })
  }

  add("S1", "Natación técnica con drills", "swim", 35, -1, true, "pool_25", ({ step, rep }) => [
    step("warmup", m(400), { target: { zone: 1, zoneTo: 2 }, swim: { stroke: "free" }, label: "Calentamiento suave" }),
    rep(4, [step("drills", m(50), { target: { zone: 2 }, swim: { stroke: "free", variant: "drill" }, rest: { kind: "rest", seconds: 15 } })], { label: "Drills de técnica" }),
    rep(8, [step("main", m(100), { target: { zone: 3 }, swim: { stroke: "free" }, rest: { kind: "sendoff", seconds: 105 } })], { label: "Series de técnica" }),
    step("cooldown", m(200), { target: { zone: 1 }, swim: { stroke: "choice" } }),
  ], "Enfócate en el agarre y la rotación de cadera.")
  add("S2", "Series de CSS 5x200 m", "swim", 38, 1, true, "pool_25", ({ step, rep }) => [
    step("warmup", m(400), { target: { zone: 1, zoneTo: 2 }, swim: { stroke: "free" } }),
    rep(4, [step("drills", m(50), { target: { zone: 2 }, swim: { stroke: "free", variant: "kick" }, rest: { kind: "rest", seconds: 15 } })]),
    rep(5, [step("main", m(200), { target: { zone: 5 }, swim: { stroke: "free" }, rest: { kind: "sendoff", seconds: 210 } })], { label: "Ritmo CSS", restAfterSeconds: 20 }),
    step("cooldown", m(200), { target: { zone: 1 }, swim: { stroke: "choice" } }),
  ])
  add("S3", "Fondo aeróbico con pull", "swim", 48, -1, false, "pool_50", ({ step }) => [
    step("warmup", m(300), { target: { zone: 1 }, swim: { stroke: "free" } }),
    step("main", m(1500), { target: { zone: 2 }, swim: { stroke: "free" }, label: "Continuo" }),
    step("main", m(400), { target: { zone: 2 }, swim: { stroke: "free", variant: "pull", equipment: ["pull_buoy", "paddles"] } }),
    step("cooldown", m(200), { target: { zone: 1 }, swim: { stroke: "choice" } }),
  ])
  add("B1", "Rodaje Z2 de 90 min", "bike", 90, -1, true, "outdoor", ({ step }) => [
    step("warmup", t(600), { target: { zone: 1 } }),
    step("main", t(4200), { target: { zone: 2, cadenceRpm: [85, 95] } }),
    step("cooldown", t(600), { target: { zone: 1 } }),
  ])
  add("B2", "Intervalos de umbral 4x8 min", "bike", 73, 1, true, "outdoor", ({ step, rep }) => [
    step("warmup", t(900), { target: { zone: 1, zoneTo: 3, progressive: true } }),
    rep(4, [step("main", t(480), { target: { zone: 5, powerPctFtp: 98 } }), step("recovery", t(240), { target: { zone: 1 } })], { label: "Umbral" }),
    step("cooldown", t(600), { target: { zone: 1 } }),
  ])
  add("B3", "Rodillo de cadencia 60 min", "bike", 60, 0, false, "indoor", ({ step, rep }) => [
    step("warmup", t(600), { target: { zone: 1 } }),
    rep(6, [step("main", t(180), { target: { zone: 3, cadenceRpm: [100, 110] } }), step("recovery", t(120), { target: { zone: 1 } })], { label: "Cadencia alta" }),
    step("main", t(600), { target: { zone: 2 } }),
    step("cooldown", t(600), { target: { zone: 1 } }),
  ])
  add("B4", "Fondo largo de 2 h 30", "bike", 150, 0, true, "outdoor", ({ step }) => [
    step("warmup", t(900), { target: { zone: 1 } }),
    step("main", t(7200), { target: { zone: 2 }, notes: "Hidrátate y come cada 30 min." }),
    step("cooldown", t(900), { target: { zone: 1 } }),
  ])
  add("R1", "Rodaje fácil de 45 min", "run", 45, -1, true, "outdoor", ({ step }) => [
    step("warmup", t(300), { target: { zone: 1 } }),
    step("main", t(2100), { target: { zone: 2 } }),
    step("cooldown", t(300), { target: { zone: 1 } }),
  ])
  add("R2", "Series 6x800 m en pista", "run", 63, 1, true, "track", ({ step, rep }) => [
    step("warmup", t(900), { target: { zone: 1, zoneTo: 2 } }),
    rep(6, [step("main", m(800), { target: { zone: 5 }, rest: { kind: "rest", seconds: 90 } })], { label: "Series" }),
    step("cooldown", t(600), { target: { zone: 1 } }),
  ])
  add("R3", "Tempo de 30 min", "run", 55, 1, false, "outdoor", ({ step }) => [
    step("warmup", t(900), { target: { zone: 2 } }),
    step("main", t(1800), { target: { zone: 4 } }),
    step("cooldown", t(600), { target: { zone: 1 } }),
  ])
  add("R4", "Fondo largo de 1 h 30", "run", 90, 0, false, "trail", ({ step }) => [
    step("warmup", t(600), { target: { zone: 1 } }),
    step("main", t(4200), { target: { zone: 2 } }),
    step("cooldown", t(600), { target: { zone: 1 } }),
  ])
  return out
}

// ─── Rutinas de fuerza (contenido v1) con ejercicios del catálogo ─────────────

type ExRow = { id: string; name: string; patterns: string[] }
type StrengthDef = { key: string; name: string; kind: "main" | "recovery"; minutes: number; published: boolean; intensity: -1 | 0 | 1; patterns: string[]; sets: number; reps: number; rpe: number; seconds?: boolean }

const STRENGTH: StrengthDef[] = [
  { key: "F1", name: "Fuerza general A (tren inferior)", kind: "main", minutes: 55, published: true, intensity: 0, patterns: ["squat", "hinge", "squat", "core", "hinge", "isometric"], sets: 3, reps: 10, rpe: 7 },
  { key: "F2", name: "Fuerza general B (tren superior)", kind: "main", minutes: 55, published: true, intensity: 0, patterns: ["push", "pull", "push", "pull", "core", "isometric"], sets: 3, reps: 10, rpe: 7 },
  { key: "F3", name: "Core y estabilidad", kind: "main", minutes: 30, published: false, intensity: -1, patterns: ["core", "isometric", "core", "rotation", "isometric"], sets: 3, reps: 12, rpe: 6 },
  { key: "F4", name: "Fuerza máxima de tren inferior", kind: "main", minutes: 60, published: true, intensity: 1, patterns: ["squat", "hinge", "squat", "hinge", "carry"], sets: 5, reps: 5, rpe: 8 },
  { key: "F5", name: "Movilidad y recuperación", kind: "recovery", minutes: 25, published: false, intensity: -1, patterns: ["mobility", "mobility", "mobility", "mobility", "core"], sets: 2, reps: 10, rpe: 4 },
  { key: "F6", name: "Fuerza para natación (hombro y espalda)", kind: "main", minutes: 50, published: false, intensity: 0, patterns: ["pull", "push", "pull", "rotation", "core", "isometric"], sets: 3, reps: 12, rpe: 7 },
]

function strengthContent(def: StrengthDef, catalog: ExRow[]): RoutineContent | null {
  const used = new Set<string>()
  const items: RoutineContent["items"] = []
  let k = 0
  for (const p of def.patterns) {
    const pool = catalog.filter((e) => e.patterns.includes(p) && !used.has(e.id))
    const pick = pool.length > 0 ? pool[Math.floor(rand(`${def.key}:${k}`) * pool.length)]! : catalog.find((e) => !used.has(e.id))
    if (!pick) continue
    used.add(pick.id)
    const ex: RoutineExerciseContent = {
      id: id(`ex:${def.key}:${k}`),
      exerciseId: pick.id,
      order: k,
      restSeconds: def.kind === "recovery" ? 20 : 75,
      goal: def.kind === "recovery" ? "recovery" : def.reps <= 5 ? "strength" : "hypertrophy",
      sets: Array.from({ length: def.sets }, (_, s) => ({ setNumber: s + 1, setType: "reps" as const, targetReps: def.reps, loadType: "rpe" as const, loadValue: def.rpe })),
    }
    items.push({ type: "exercise", ...ex })
    k++
  }
  return items.length >= 3 ? { v: 1, items } : null
}

// ─── Planes (mesociclos y semanas tipo) ───────────────────────────────────────

// Hueco por día/posición; cada plan asigna una rutina a cada clave.
const SLOTS: [wd: number, pos: number, key: string][] = [
  [1, 0, "swimA"], [1, 1, "strA"],
  [2, 0, "runA"], [2, 1, "core"],
  [3, 0, "bikeA"], [3, 1, "swimC"],
  [4, 0, "runB"], [4, 1, "bikeC"],
  [5, 0, "swimB"], [5, 1, "strB"],
  [6, 0, "bikeB"],
  [7, 0, "runC"], [7, 1, "mob"],
]
// Qué claves hace cada perfil (≈4–6 sesiones por semana)
const SCHEDULE: Record<Profile, string[]> = {
  tri: ["swimA", "runA", "bikeA", "swimB", "bikeB", "runC"],
  swim: ["swimA", "core", "swimC", "swimB", "strB"],
  run: ["strA", "runA", "runB", "strB", "runC"],
  bike: ["strA", "bikeA", "bikeC", "strB", "bikeB"],
  str: ["strA", "core", "strB", "mob"],
}
type PlanDef = { key: string; name: string; weeks: number; phase: "base" | "build" | "specific"; level: string; goal: string; published: boolean; map: Record<string, string> }
const PLANS: PlanDef[] = [
  { key: "base", name: "Base aeróbica triatlón (6 sem)", weeks: 6, phase: "base", level: "intermedio", goal: "Construir volumen aeróbico y técnica en las tres disciplinas", published: true,
    map: { swimA: "S1", swimB: "S3", swimC: "S3", bikeA: "B1", bikeB: "B4", bikeC: "B3", runA: "R1", runB: "R1", runC: "R4", strA: "F1", strB: "F2", core: "F3", mob: "F5" } },
  { key: "build", name: "Construcción de umbral (6 sem)", weeks: 6, phase: "build", level: "intermedio", goal: "Subir la intensidad en umbral manteniendo el volumen", published: true,
    map: { swimA: "S2", swimB: "S3", swimC: "S1", bikeA: "B2", bikeB: "B4", bikeC: "B3", runA: "R2", runB: "R3", runC: "R4", strA: "F4", strB: "F6", core: "F3", mob: "F5" } },
  { key: "specific", name: "Específica sprint (4 sem)", weeks: 4, phase: "specific", level: "avanzado", goal: "Simular la competencia: bloques ritmo carrera y ladrillos", published: false,
    map: { swimA: "S2", swimB: "S2", swimC: "S1", bikeA: "B2", bikeB: "B4", bikeC: "B1", runA: "R2", runB: "R3", runC: "R4", strA: "F1", strB: "F2", core: "F3", mob: "F5" } },
]
const WEEK_TEMPLATES = [
  { key: "w-tipo", name: "Semana tipo de volumen", level: "intermedio", published: true, map: PLANS[0]!.map, keys: ["swimA", "runA", "bikeA", "swimB", "bikeB", "runC", "strA"] },
  { key: "w-recup", name: "Semana de recuperación", level: "intermedio", published: false, map: PLANS[0]!.map, keys: ["swimC", "runA", "bikeC", "core", "mob"] },
]

// ─── Comentarios y sesiones ───────────────────────────────────────────────────

const COMMENTS = [
  "Me sentí muy bien, buenas piernas.",
  "Difícil mantener el ritmo en las últimas series.",
  "Algo de molestia en la rodilla derecha, bajé la intensidad.",
  "Dormí poco, me costó arrancar.",
  "Excelente sesión, logré todos los intervalos.",
  "Hacía mucho calor, tomé más líquidos.",
  "Me dolió la espalda baja, paré antes de terminar.",
  "Sesión tranquila, recuperando bien.",
  "Cambié la salida por rodillo por la lluvia.",
]
const RPES = [4, 5, 5, 5, 6, 6, 6, 6, 6, 7, 7, 7, 7, 7, 7, 8, 8, 8, 8, 9, 9, 10]

type SessionRow = typeof trainingSession.$inferInsert
type AthSessRow = typeof athleteSession.$inferInsert

function chunks<T>(rows: T[], size = 400): T[][] {
  const out: T[][] = []
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size))
  return out
}

// ─── Construcción del plan de datos (pura: testeable sin base de datos) ───────

export type DemoSeedData = ReturnType<typeof buildDemoData>

export function buildDemoData(today: string, catalog: ExRow[], now: Date = new Date()) {
  const coachId = id(`user:${DEMO_COACH_EMAIL}`)
  const teamId = id("team:club")
  const mon0 = mondayOf(today)
  const yesterday = addDays(today, -1)
  const userIdOf = (n: number) => id(`user:${emailOf(n)}`)

  // Rutinas
  const defs: RoutineDef[] = enduranceRoutines()
  for (const s of STRENGTH) {
    const content = catalog.length > 0 ? strengthContent(s, catalog) : null
    if (content) defs.push({ key: s.key, name: s.name, discipline: "strength", kind: s.kind, content, minutes: s.minutes, published: s.published, intensity: s.intensity })
  }
  const routineId = (key: string) => id(`routine:${key}`)
  const defByKey = new Map(defs.map((d) => [d.key, d]))
  const routineRows: (typeof routine.$inferInsert)[] = defs.map((d) => ({
    id: routineId(d.key),
    name: d.name,
    teamId,
    createdBy: coachId,
    category: "training",
    kind: d.kind,
    discipline: d.discipline,
    content: d.content as RoutineContent,
    visibility: d.published ? "team" : "personal",
    publishedAt: d.published ? now : null,
    publishedBy: d.published ? coachId : null,
  }))

  // Planes
  const planId = (k: string) => id(`plan:${k}`)
  const planRows: (typeof trainingPlan.$inferInsert)[] = []
  const weekRows: (typeof trainingPlanWeek.$inferInsert)[] = []
  const workoutRows: (typeof trainingPlanWorkout.$inferInsert)[] = []
  const workoutId = (plan: string, week: number, wd: number, pos: number) => id(`pw:${plan}:${week}:${wd}:${pos}`)
  const addPlan = (key: string, name: string, kind: "meso" | "week", weeks: number, level: string, phase: PlanDef["phase"] | null, goal: string, published: boolean, map: Record<string, string>, keys: string[]) => {
    planRows.push({ id: planId(key), teamId, createdBy: coachId, name, goal, weeksCount: weeks, status: "active", kind, level, phase, visibility: published ? "team" : "personal", publishedAt: published ? now : null, publishedBy: published ? coachId : null })
    for (let w = 1; w <= weeks; w++) {
      weekRows.push({ planId: planId(key), weekNumber: w, name: kind === "meso" ? `Semana ${w}` : null, focus: kind === "meso" && w % 4 === 0 ? "Descarga" : null })
      for (const [wd, pos, k] of SLOTS) {
        if (!keys.includes(k) || !defByKey.has(map[k]!)) continue
        workoutRows.push({ id: workoutId(key, w, wd, pos), planId: planId(key), weekNumber: w, weekday: wd, position: pos, routineId: routineId(map[k]!) })
      }
    }
  }
  const allKeys = SLOTS.map((s) => s[2])
  for (const p of PLANS) addPlan(p.key, p.name, "meso", p.weeks, p.level, p.phase, p.goal, p.published, p.map, allKeys)
  for (const w of WEEK_TEMPLATES) addPlan(w.key, w.name, "week", 1, w.level, null, "Plantilla de una semana", w.published, w.map, w.keys)

  // Asignaciones de plan (semanas relativas a la semana actual: -10..+9; sesiones hasta +8)
  const assignDefs = [
    { plan: PLANS[0]!, startWeek: -10 },
    { plan: PLANS[1]!, startWeek: -4 },
    { plan: PLANS[2]!, startWeek: 2 },
    { plan: PLANS[2]!, startWeek: 6 }, // segundo bloque específico: llena el calendario hasta +8 semanas
  ]
  const assignmentRows: (typeof trainingPlanAssignment.$inferInsert)[] = assignDefs.map((a) => ({
    id: id(`assign:${a.plan.key}:${mon0}:${a.startWeek}`),
    planId: planId(a.plan.key),
    teamId,
    assignedBy: coachId,
    startDate: addDays(mon0, a.startWeek * 7),
    status: "active",
    phase: a.plan.phase,
  }))
  const planAt = (w: number) => {
    for (let i = assignDefs.length - 1; i >= 0; i--) {
      const a = assignDefs[i]!
      if (w >= a.startWeek && w < a.startWeek + a.plan.weeks) return { a, idx: i, weekNumber: w - a.startWeek + 1 }
    }
    return null
  }

  // Sesiones
  const sessions: SessionRow[] = []
  const athSessions: AthSessRow[] = []
  const sessExercises: (typeof sessionExercise.$inferInsert)[] = []
  const setTargets: (typeof sessionSetTarget.$inferInsert)[] = []

  for (const a of ATHLETES) {
    if (a.noPlan) continue
    const uid = userIdOf(a.n)
    const keys = [...SCHEDULE[a.profile]]
    if (a.profile === "tri" && a.n % 2 === 1) keys.push("strA") // triatletas impares suman fuerza (≈7 sesiones)
    for (let w = a.firstWeek ?? -10; w <= (a.lastWeek ?? FUTURE_WEEKS); w++) {
      const at = planAt(w)
      if (!at) continue
      const todays = new Map<string, number>() // fecha → siguiente posición del día
      for (const [wd, pos, key] of SLOTS) {
        if (!keys.includes(key)) continue
        const rKey = at.a.plan.map[key]!
        const def = defByKey.get(rKey)
        if (!def) continue // p. ej. fuerza sin catálogo
        const date = addDays(mon0, w * 7 + wd - 1)
        const position = todays.get(date) ?? 0
        todays.set(date, position + 1)
        const sid = id(`ses:${uid}:${date}:${key}`)
        const ago = Math.round((toDate(today).getTime() - toDate(date).getTime()) / 86_400_000)
        let r = rand(`st:${uid}:${date}:${key}`)
        // Señales de atención: atletas que dejan de entrenar (7: últimas 3 semanas; 3: lesión, últimas 2)
        if (date < yesterday && ((a.n === 7 && ago <= 21 && rand(`att:${sid}`) < 0.6) || (a.n === 3 && ago <= 14 && rand(`att:${sid}`) < 0.75))) r = 0.8 + rand(`att2:${sid}`) * 0.2

        // Estado
        let ts: SessionRow["status"] = "scheduled"
        let as: AthSessRow["status"] = "scheduled"
        let startedAt: Date | null = null
        let completedAt: Date | null = null
        let rpe: number | null = null
        let comment: string | null = null
        const complete = () => {
          ts = "completed"
          as = "completed"
          const minutes = Math.round(def.minutes * (0.92 + rand(`du:${sid}`) * 0.18))
          if (date === today) {
            completedAt = new Date(now.getTime() - 10 * 60_000)
            startedAt = new Date(completedAt.getTime() - minutes * 60_000)
          } else {
            startedAt = new Date(`${date}T${position === 0 ? "12:30" : "23:00"}:00Z`)
            completedAt = new Date(startedAt.getTime() + minutes * 60_000)
          }
          rpe = def.kind === "recovery" ? 4 : Math.min(10, Math.max(4, RPES[Math.floor(rand(`rpe:${sid}`) * RPES.length)]! + def.intensity))
          const recent = date >= yesterday
          if (rand(`cm:${sid}`) < (recent ? 0.7 : 0.1)) comment = COMMENTS[Math.floor(rand(`cmi:${sid}`) * COMMENTS.length)]!
          // Esfuerzo atípico: 2 muy exigida (RPE 9-10), 12 con carga creciente y molestia, 8 siempre muy suave
          if (a.n === 2 && ago <= 14 && def.kind !== "recovery") {
            rpe = rand(`hi:${sid}`) < 0.5 ? 9 : 10
            if (rand(`hic:${sid}`) < 0.5) comment = "Muy cansada, no recupero entre sesiones."
          } else if (a.n === 12 && ago <= 10 && def.kind !== "recovery") {
            rpe = Math.min(10, (rpe ?? 6) + 2)
            if (rand(`hic:${sid}`) < 0.4) comment = "Molestia en la rodilla al pedalear."
          } else if (a.n === 8 && def.kind !== "recovery") {
            rpe = Math.max(3, (rpe ?? 6) - 2)
          }
        }
        const skippedNote = a.n === 3 && ago <= 14 ? "Lesión leve, descanso indicado." : null
        if (date < today) {
          if (date === yesterday ? r < 0.9 : r < 0.8) complete()
          else if (r < 0.88) {
            ts = "cancelled" // saltada
            as = "cancelled"
            comment = skippedNote
          } else {
            ts = "active" // vencida sin hacer
            as = "scheduled"
          }
        } else if (date === today) {
          if (position === 0 && r < 0.5) complete()
          else ts = "active"
        }

        sessions.push({
          id: sid,
          routineId: routineId(rKey),
          teamId,
          startedBy: coachId,
          startedAt: new Date(`${date}T06:00:00Z`),
          scheduledDate: date,
          kind: def.kind,
          discipline: def.discipline,
          position,
          scheduledTime: position === 0 ? "06:30:00" : "18:30:00",
          status: ts,
          content: def.content as RoutineContent,
          planAssignmentId: assignmentRows[at.idx]!.id!,
          planWorkoutId: workoutId(at.a.plan.key, at.weekNumber, wd, pos),
        })
        athSessions.push({ id: id(`as:${sid}`), sessionId: sid, athleteId: uid, status: as, startedAt, completedAt, rpe, comment })

        if (def.discipline === "strength") {
          const c = def.content as RoutineContent
          c.items.forEach((it, i) => {
            if (it.type !== "exercise") return
            const seId = id(`se:${sid}:${i}`)
            sessExercises.push({ id: seId, sessionId: sid, exerciseId: it.exerciseId, order: i })
            for (const s of it.sets) setTargets.push({ id: id(`st:${seId}:${s.setNumber}`), sessionExerciseId: seId, setNumber: s.setNumber, setType: s.setType, targetReps: s.targetReps ?? null })
          })
        }
      }
    }
  }

  // Zonas + tests + temporadas
  const zoneRows: (typeof athleteZoneSet.$inferInsert)[] = []
  const testRows: (typeof athleteTest.$inferInsert)[] = []
  const seasonRows: (typeof season.$inferInsert)[] = []
  const phaseRows: (typeof seasonPhase.$inferInsert)[] = []
  const seasonEventRows: (typeof seasonEvent.$inferInsert)[] = []

  // base = tiempo típico (s) de un atleta del club; solo las competencias pasadas llevan resultados (en `notes`,
  // porque el esquema no tiene tabla de resultados).
  type EventDef = { name: string; offset: number; modality: (typeof teamEvent.$inferInsert)["modality"]; distance: string; location: string; base: number }
  const EVENTS = {
    // Próximas
    sprint: { name: "Triatlón Sprint Valle de Bravo", offset: 70, modality: "triathlon", distance: "750 m / 20 km / 5 km", location: "Valle de Bravo, Edo. Méx.", base: 4500 },
    k10: { name: "10K Ciudad de México", offset: 35, modality: "run", distance: "10 km", location: "Ciudad de México", base: 2700 },
    half: { name: "Medio Maratón de Guadalajara", offset: 119, modality: "run", distance: "21.1 km", location: "Guadalajara, Jal.", base: 6000 },
    open: { name: "Travesía de aguas abiertas Chapala", offset: 56, modality: "swim", distance: "1.5 km", location: "Chapala, Jal.", base: 1800 },
    fondo: { name: "Gran Fondo Puebla", offset: 91, modality: "bike", distance: "100 km", location: "Puebla, Pue.", base: 11400 },
    olyNext: { name: "Triatlón Olímpico Acapulco", offset: 105, modality: "triathlon", distance: "1.5 km / 40 km / 10 km", location: "Acapulco, Gro.", base: 8400 },
    aquaNext: { name: "Acuatlón Playa Ventura", offset: 28, modality: "aquathlon", distance: "750 m / 5 km", location: "Acapulco, Gro.", base: 2400 },
    duaNext: { name: "Duatlón Cross Valle de Bravo", offset: 21, modality: "duathlon", distance: "5 km / 20 km / 2.5 km", location: "Valle de Bravo, Edo. Méx.", base: 5100 },
    fondoNext: { name: "Gran Fondo Sierra Gorda", offset: 42, modality: "bike", distance: "75 km", location: "Querétaro, Qro.", base: 8700 },
    r15Next: { name: "Carrera 15K Toluca", offset: 49, modality: "run", distance: "15 km", location: "Toluca, Edo. Méx.", base: 4500 },
    // Pasadas (con resultados)
    aquaPast: { name: "Acuatlón Cuemanco", offset: -98, modality: "aquathlon", distance: "750 m / 5 km", location: "Ciudad de México", base: 2500 },
    duaPast: { name: "Duatlón Sprint Querétaro", offset: -70, modality: "duathlon", distance: "5 km / 20 km / 2.5 km", location: "Querétaro, Qro.", base: 5300 },
    olyPast: { name: "Triatlón Olímpico Cancún", offset: -49, modality: "triathlon", distance: "1.5 km / 40 km / 10 km", location: "Cancún, Q. Roo", base: 8700 },
    sprintPast: { name: "Triatlón Sprint Ixtapa", offset: -42, modality: "triathlon", distance: "750 m / 20 km / 5 km", location: "Ixtapa, Gro.", base: 4700 },
    swimPast1: { name: "Travesía Lago de Pátzcuaro", offset: -91, modality: "swim", distance: "2 km", location: "Pátzcuaro, Mich.", base: 2400 },
    swimPast2: { name: "Travesía Isla de Mezcala", offset: -35, modality: "swim", distance: "3 km", location: "Chapala, Jal.", base: 3700 },
    k10Past: { name: "10K Nocturno Reforma", offset: -84, modality: "run", distance: "10 km", location: "Ciudad de México", base: 2800 },
    halfPast: { name: "Medio Maratón de Monterrey", offset: -42, modality: "run", distance: "21.1 km", location: "Monterrey, N.L.", base: 6200 },
    r15Past: { name: "Carrera 15K San Miguel", offset: -63, modality: "run", distance: "15 km", location: "San Miguel de Allende, Gto.", base: 4600 },
    fondoPast1: { name: "Vuelta Ciclista Michoacán", offset: -91, modality: "bike", distance: "120 km", location: "Morelia, Mich.", base: 15000 },
    fondoPast2: { name: "Gran Fondo Valle de Bravo", offset: -63, modality: "bike", distance: "80 km", location: "Valle de Bravo, Edo. Méx.", base: 9300 },
    crPast: { name: "Contrarreloj Tequisquiapan", offset: -28, modality: "bike", distance: "40 km", location: "Tequisquiapan, Qro.", base: 4300 },
  } satisfies Record<string, EventDef>
  type EventKey = keyof typeof EVENTS
  const sunday = (offset: number) => addDays(mondayOf(addDays(today, offset)), 6)
  const eventDate = (k: EventKey) => sunday(EVENTS[k].offset)
  // Competencias por perfil (la A es la meta de la temporada; las pasadas son B/C). Algunas varían por paridad del atleta.
  const SEASON_EVENTS: Record<Profile, [EventKey, "A" | "B" | "C"][]> = {
    tri: [["aquaPast", "C"], ["duaPast", "C"], ["olyPast", "B"], ["duaNext", "C"], ["k10", "B"], ["sprint", "A"], ["half", "C"]],
    swim: [["swimPast1", "B"], ["aquaPast", "C"], ["swimPast2", "C"], ["open", "A"], ["aquaNext", "C"]],
    run: [["k10Past", "C"], ["r15Past", "C"], ["halfPast", "B"], ["k10", "B"], ["r15Next", "C"], ["half", "A"]],
    bike: [["fondoPast1", "C"], ["fondoPast2", "B"], ["crPast", "C"], ["fondoNext", "B"], ["fondo", "A"]],
    str: [],
  }
  const eventsOf = (a: AthleteDef): [EventKey, "A" | "B" | "C"][] => {
    let evs = SEASON_EVENTS[a.profile]
    // Triatletas pares: sprint de Ixtapa en vez del olímpico de Cancún y olímpico de Acapulco como próxima B
    if (a.profile === "tri" && a.n % 2 === 0) evs = evs.map(([k, p]): [EventKey, "A" | "B" | "C"] => (k === "olyPast" ? ["sprintPast", "B"] : k === "duaNext" ? ["olyNext", "B"] : [k, p]))
    return evs
  }
  // Quién participa en cada competencia (para armar las notas con resultados de las pasadas)
  const attendees = new Map<EventKey, AthleteDef[]>()
  for (const a of ATHLETES) {
    if (a.noSeason || a.profile === "str") continue
    for (const [k] of eventsOf(a)) attendees.set(k, [...(attendees.get(k) ?? []), a])
  }
  const fmtTime = (sec: number) => `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`
  const resultNotes = (k: EventKey) => {
    if (EVENTS[k].offset >= 0) return null
    const field = 120 + Math.floor(rand(`field:${k}`) * 380)
    const lines = (attendees.get(k) ?? []).map((a) => {
      const time = Math.round(EVENTS[k].base * (0.86 + rand(`res:${k}:${a.n}`) * 0.34))
      const place = 1 + Math.floor(rand(`pl:${k}:${a.n}`) ** 1.6 * field)
      return `${a.name.split(" ").slice(0, 2).join(" ")} ${fmtTime(time)} (puesto ${place}/${field})`
    })
    return lines.length > 0 ? `Resultados del club: ${lines.join("; ")}.` : null
  }
  const eventRows: (typeof teamEvent.$inferInsert)[] = (Object.keys(EVENTS) as EventKey[]).map((k) => ({
    id: id(`event:${k}`), teamId, name: EVENTS[k].name, eventDate: eventDate(k), modality: EVENTS[k].modality, distanceLabel: EVENTS[k].distance, location: EVENTS[k].location, notes: resultNotes(k), createdBy: coachId,
  }))

  for (const a of ATHLETES) {
    const uid = userIdOf(a.n)
    for (const d of ["swim", "bike", "run"] as const) {
      const age = a.zones[d]
      if (age == null) continue
      const ref = referenceFor(a, d, age)
      const date = addDays(today, -age)
      const zsId = id(`zs:${uid}:${d}:${age}`)
      zoneRows.push({ id: zsId, teamId, athleteId: uid, discipline: d, zones: zonesFor(d, ref), reference: ref, effectiveFrom: date, createdBy: coachId })
      if (a.n === 1 && d === "run") {
        // Versión anterior: historial de zonas
        const oldRef = referenceFor(a, d, 120)
        zoneRows.push({ id: id(`zs:${uid}:${d}:120`), teamId, athleteId: uid, discipline: d, zones: zonesFor(d, oldRef), reference: oldRef, effectiveFrom: addDays(today, -120), createdBy: coachId })
      }
      if (!a.noSeason) {
        const kind = d === "swim" ? "css" : d === "bike" ? "ftp" : "threshold_pace"
        testRows.push({ id: id(`test:${uid}:${d}:done`), teamId, athleteId: uid, seasonId: id(`season:${uid}`), discipline: d, kind, testDate: date, status: "done", result: ref, zoneSetId: zsId, createdBy: coachId, notes: "Test realizado y zonas actualizadas" })
        if (age > 56 || (a.n + d.length) % 4 === 0) {
          testRows.push({ id: id(`test:${uid}:${d}:next`), teamId, athleteId: uid, seasonId: id(`season:${uid}`), discipline: d, kind, testDate: addDays(today, age > 56 ? 7 + a.n % 5 : 18 + a.n), status: "planned", createdBy: coachId, notes: age > 56 ? "Retest: zonas con más de 8 semanas" : null })
        }
      }
    }
    if (a.noSeason || a.profile === "str") continue
    const evs = eventsOf(a)
    const aEv = evs.find((e) => e[1] === "A")![0]
    const aDate = eventDate(aEv)
    const lastEvent = evs.map(([k]) => eventDate(k)).sort().at(-1)!
    // Temporada completa: de -16 a +20 semanas (alcanza hasta la última competencia + 1 semana)
    const wk = (k: number) => addDays(mon0, k * 7)
    const start = wk(-16)
    const end = [addDays(lastEvent, 7), addDays(wk(20), 6)].sort().at(-1)!
    const sid = id(`season:${uid}`)
    seasonRows.push({ id: sid, teamId, athleteId: uid, name: "Temporada 2027", startDate: start, endDate: end, status: a.seasonDraft ? "draft" : "active", createdBy: coachId })
    const ph = (k: string, kind: (typeof seasonPhase.$inferInsert)["kind"], s: string, e: string) => {
      const e2 = e > end ? end : e
      if (s <= e2) phaseRows.push({ id: id(`phase:${sid}:${k}`), seasonId: sid, kind, startDate: s, endDate: e2 })
    }
    // Fases distintas por perfil: inicio de construcción y de bloque específico; transición inicial de 1 o 2 semanas
    const buildW = { tri: -4, swim: -5, run: -3, bike: -4, str: -4 }[a.profile]
    const specW = { tri: 2, swim: 2, run: 4, bike: 3, str: 2 }[a.profile]
    const transW = a.n % 2 === 1 ? 2 : 1
    ph("trans0", "transition", start, addDays(wk(-16 + transW), -1))
    ph("base", "base", wk(-16 + transW), addDays(wk(buildW), -1))
    ph("build", "build", wk(buildW), addDays(wk(specW), -1))
    ph("specific", "specific", wk(specW), addDays(aDate, -8))
    ph("comp", "competition", addDays(aDate, -7), addDays(aDate, 7))
    ph("trans", "transition", addDays(aDate, 8), addDays(aDate, 14))
    ph("base2", "base", addDays(aDate, 15), end) // inicio del siguiente ciclo
    for (const [k, prio] of evs) seasonEventRows.push({ seasonId: sid, eventId: id(`event:${k}`), priority: prio })
    // Tests extra sin disciplina de zonas faltante: un test planeado en la disciplina sin zonas
    if (a.n === 5) testRows.push({ id: id(`test:${uid}:bike:first`), teamId, athleteId: uid, seasonId: sid, discipline: "bike", kind: "ftp", testDate: addDays(today, 10), status: "planned", createdBy: coachId, notes: "Primer test de FTP: aún sin zonas de ciclismo" })
  }
  // Un test cancelado para variar estados
  const c = ATHLETES.find((x) => x.n === 3)!
  testRows.push({ id: id("test:cancelled:3"), teamId, athleteId: userIdOf(c.n), seasonId: id(`season:${userIdOf(c.n)}`), discipline: "run", kind: "hr_max", testDate: addDays(today, -12), status: "cancelled", createdBy: coachId, notes: "Cancelado por lesión leve" })

  return { coachId, teamId, routineRows, planRows, weekRows, workoutRows, assignmentRows, sessions, athSessions, sessExercises, setTargets, zoneRows, testRows, seasonRows, phaseRows, seasonEventRows, eventRows, defs, mon0, userIdOf }
}

// ─── Aplicación a la base ─────────────────────────────────────────────────────

type Db = PostgresJsDatabase<Record<string, unknown>>

export async function seedDemoMultisport(db: Db, now: Date = new Date()): Promise<void> {
  const today = now.toISOString().slice(0, 10)
  const teamId = id("team:club")

  // Salida temprana: equipo sembrado y datos fechados vigentes (cubren ≥ 4 semanas hacia adelante; el seed
  // anterior llegaba solo a +2 semanas, así que también se regenera para incorporar el contenido nuevo)
  const [existing] = await db.select({ id: team.id }).from(team).where(eq(team.id, teamId))
  const [newest] = await db.select({ d: max(trainingSession.scheduledDate) }).from(trainingSession).where(eq(trainingSession.teamId, teamId))
  // Además deben estar "al día": debe haber al menos una sesión completada ayer o después. Si no, el historial
  // quedó congelado en la fecha de la siembra (los días transcurridos no avanzaron) y se regenera.
  const [lastDone] = await db
    .select({ d: max(trainingSession.scheduledDate) })
    .from(athleteSession)
    .innerJoin(trainingSession, eq(athleteSession.sessionId, trainingSession.id))
    .where(and(eq(trainingSession.teamId, teamId), eq(athleteSession.status, "completed")))
  if (existing && newest?.d && newest.d >= addDays(today, 28) && lastDone?.d && lastDone.d >= addDays(today, -1)) {
    console.log("ℹ️  Seed demo multideporte: datos vigentes, nada que hacer")
    return
  }

  const catalog: ExRow[] = (
    await db
      .select({ id: exercise.id, name: exercise.name, patterns: exercise.movementPatterns })
      .from(exercise)
      .where(and(eq(exercise.isPublic, true), isNull(exercise.deletedAt)))
      .orderBy(asc(exercise.name))
  ).map((e) => ({ id: e.id, name: e.name, patterns: e.patterns as string[] }))
  if (catalog.length === 0) console.log("ℹ️  Seed demo multideporte: catálogo de ejercicios vacío; se omite la fuerza")

  const data = buildDemoData(today, catalog, now)
  const { coachId } = data
  const emptyCoachId = id(`user:${DEMO_EMPTY_COACH_EMAIL}`)
  const emptyTeamId = id("team:nuevo")

  await db.transaction(async (tx) => {
    // 1. Cuentas, equipos y membresías (estático)
    const users = [
      { id: coachId, name: "Mariana Ortiz", email: DEMO_COACH_EMAIL },
      { id: emptyCoachId, name: "Coach Nuevo", email: DEMO_EMPTY_COACH_EMAIL },
      ...ATHLETES.map((a) => ({ id: data.userIdOf(a.n), name: a.name, email: emailOf(a.n) })),
    ]
    await tx.insert(user).values(users.map((u) => ({ ...u, emailVerified: true, createdAt: now, updatedAt: now }))).onConflictDoNothing()
    // Si el correo ya existía con otro id, se usan los ids reales de la base
    const real = new Map((await tx.select({ id: user.id, email: user.email }).from(user)).map((u) => [u.email, u.id]))
    for (const u of users) if (real.get(u.email) !== u.id) throw new Error(`El correo ${u.email} ya existe con otro id; borra esa cuenta para sembrar la demo`)
    await tx
      .insert(account)
      .values(users.map((u) => ({ id: id(`account:${u.email}`), accountId: u.id, providerId: "credential", userId: u.id, password: PASSWORD_HASH, createdAt: now, updatedAt: now })))
      .onConflictDoNothing()
    await tx.insert(team).values([
      { id: data.teamId, name: DEMO_CLUB_TEAM_NAME, maxAthletes: 50, maxCoaches: 5, sportMode: "multisport" },
      { id: emptyTeamId, name: "Mi equipo", maxAthletes: 50, maxCoaches: 5, sportMode: "multisport" },
    ]).onConflictDoNothing()
    await tx.insert(teamMember).values([
      { id: id("tm:club:coach"), teamId: data.teamId, userId: coachId, role: "coach" },
      { id: id("tm:nuevo:coach"), teamId: emptyTeamId, userId: emptyCoachId, role: "coach" },
      ...ATHLETES.map((a) => ({ id: id(`tm:club:${a.n}`), teamId: data.teamId, userId: data.userIdOf(a.n), role: "athlete" as const })),
    ]).onConflictDoNothing()

    // 1b. Grupos de atletas (estático, ids deterministas; no se borran ni se regeneran con la capa fechada)
    await tx.insert(teamGroup).values(GROUPS.map((g) => ({ id: id(`group:club:${g.key}`), name: g.name, teamId: data.teamId, createdBy: coachId }))).onConflictDoNothing()
    await tx.insert(teamGroupMember).values(
      GROUPS.flatMap((g) => g.athletes.map((n) => ({ groupId: id(`group:club:${g.key}`), athleteId: data.userIdOf(n) }))),
    ).onConflictDoNothing()

    // 2. Modelo de carga (ECO, 8 zonas), rutinas y planes (estático).
    // Factores por deporte y puntajes Z1–Z3 confirmados en el panel de AIYM (carrera 1.0, natación 0.75, ciclismo 0.5;
    // Z1=1, Z2=2, Z3=3 por minuto). Z4 en adelante son PROVISIONALES (no decrecientes): pendiente la tabla de
    // Cejuela y Esteve-Lanao. Con onConflictDoNothing, una base ya sembrada conserva el modelo anterior.
    await tx.insert(teamLoadModel).values({
      id: id("loadmodel:club"), teamId: data.teamId, method: "eco", zoneCount: 8,
      zoneScores: [1, 2, 3, 4, 6, 8, 11, 15], disciplineFactors: { swim: 0.75, bike: 0.5, run: 1 },
      effectiveFrom: "2020-01-01", createdBy: coachId,
    }).onConflictDoNothing()
    for (const c of chunks(data.routineRows)) await tx.insert(routine).values(c).onConflictDoNothing()
    await tx.insert(trainingPlan).values(data.planRows).onConflictDoNothing()
    await tx.insert(trainingPlanWeek).values(data.weekRows).onConflictDoNothing()
    for (const c of chunks(data.workoutRows)) await tx.insert(trainingPlanWorkout).values(c).onConflictDoNothing()

    // 3. Capa fechada: borrar SOLO lo del equipo demo y regenerar relativo a hoy
    await tx.delete(trainingSession).where(eq(trainingSession.teamId, data.teamId)) // cascada: athlete_session, session_exercise…
    await tx.delete(trainingPlanAssignment).where(eq(trainingPlanAssignment.teamId, data.teamId))
    await tx.delete(athleteTest).where(eq(athleteTest.teamId, data.teamId))
    await tx.delete(season).where(eq(season.teamId, data.teamId)) // cascada: fases y season_event
    await tx.delete(teamEvent).where(eq(teamEvent.teamId, data.teamId))
    await tx.delete(athleteZoneSet).where(eq(athleteZoneSet.teamId, data.teamId))

    await tx.insert(athleteZoneSet).values(data.zoneRows).onConflictDoNothing()
    await tx.insert(teamEvent).values(data.eventRows).onConflictDoNothing()
    await tx.insert(season).values(data.seasonRows).onConflictDoNothing()
    await tx.insert(seasonPhase).values(data.phaseRows).onConflictDoNothing()
    await tx.insert(seasonEvent).values(data.seasonEventRows).onConflictDoNothing()
    await tx.insert(athleteTest).values(data.testRows).onConflictDoNothing()
    await tx.insert(trainingPlanAssignment).values(data.assignmentRows).onConflictDoNothing()
    for (const c of chunks(data.sessions)) await tx.insert(trainingSession).values(c).onConflictDoNothing()
    for (const c of chunks(data.athSessions)) await tx.insert(athleteSession).values(c).onConflictDoNothing()
    for (const c of chunks(data.sessExercises)) await tx.insert(sessionExercise).values(c).onConflictDoNothing()
    for (const c of chunks(data.setTargets)) await tx.insert(sessionSetTarget).values(c).onConflictDoNothing()
  })

  console.log(`✅ Seed demo multideporte: ${data.sessions.length} sesiones, ${data.routineRows.length} rutinas, ${ATHLETES.length} atletas`)
}
