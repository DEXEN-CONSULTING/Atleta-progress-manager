// Expediente · Zonas, método AIYM (D60): lógica pura del formulario (anclas Z2/Z4/Z6, datos máximos, criterios de
// Z7–Z8 y Z9–Z10) y de la vista previa. Sin React; probada con node:test.
import { formatClock } from "@atleta/endurance"
import { parseEditValue } from "./zonas-logic"

export type AiymDisc = "swim" | "bike" | "run"
export type Z78 = "" | "vam" | "reserve" | "mark1min"
export type Z910 = "" | "reserve" | "max" | "mark5s"

export type AiymForm = {
  hr: { z2: string; z4: string; z6: string }
  main: { z2: string; z4: string; z6: string }
  max: string
  oneMin: string
  fiveSec: string
  hrMax: string
  z7z8: Z78
  z9z10: Z910
}

export const emptyAiymForm = (): AiymForm => ({
  hr: { z2: "", z4: "", z6: "" },
  main: { z2: "", z4: "", z6: "" },
  max: "",
  oneMin: "",
  fiveSec: "",
  hrMax: "",
  z7z8: "",
  z9z10: "",
})

export const Z78_OPTIONS: { value: Z78; label: string; needs: string }[] = [
  { value: "", label: "Sin Z7–Z8", needs: "" },
  { value: "vam", label: "% VAM / PAM (sobre Z6)", needs: "" },
  { value: "reserve", label: "% de la reserva (máxima − Z6)", needs: "max" },
  { value: "mark1min", label: "% marca o potencia de 1 min", needs: "oneMin" },
]
export const Z910_OPTIONS: { value: Z910; label: string; needs: string }[] = [
  { value: "", label: "Sin Z9–Z10", needs: "" },
  { value: "reserve", label: "% de la reserva (máxima − Z6)", needs: "max" },
  { value: "max", label: "% velocidad o potencia máxima", needs: "max" },
  { value: "mark5s", label: "% marca o potencia de 5 s", needs: "fiveSec" },
]

/** Unidad del valor principal: ciclismo en W; carrera y natación en ritmo (m:ss o segundos). */
export const mainUnit = (d: AiymDisc): string => (d === "bike" ? "W" : d === "swim" ? "/100 m" : "/km")

/** Número (potencia, FC) o ritmo ("4:30" o "270"); null si vacío o inválido. */
export function parseAiymValue(raw: string, pace: boolean): number | null {
  const v = parseEditValue(raw, pace)
  return v !== null && v > 0 ? v : null
}

type Anchors = { z2: number; z4: number; z6: number }

function anchors(label: string, a: AiymForm["hr"], pace: boolean): { value?: Anchors; error?: string } {
  const raw = [a.z2, a.z4, a.z6]
  if (raw.every((r) => r.trim() === "")) return {}
  const parsed = raw.map((r) => parseAiymValue(r, pace))
  if (parsed.some((p) => p === null)) return { error: `${label}: completa Z2, Z4 y Z6 con valores válidos${pace ? " (m:ss o segundos)" : ""}` }
  return { value: { z2: parsed[0]!, z4: parsed[1]!, z6: parsed[2]! } }
}

export type AiymBuilt = { input: Record<string, unknown> | null; error: string | null }

/** Del formulario a la entrada de `zones.aiymPropose` / `aiymSave` (sin teamId ni athleteId). */
export function buildAiymInput(d: AiymDisc, f: AiymForm): AiymBuilt {
  const pace = d !== "bike"
  const hr = anchors("FC", f.hr, false)
  const main = anchors(d === "bike" ? "Potencia" : "Ritmo", f.main, pace)
  if (hr.error || main.error) return { input: null, error: hr.error ?? main.error ?? null }
  if (!hr.value && !main.value) return { input: null, error: `Captura Z2, Z4 y Z6 de FC o de ${d === "bike" ? "potencia" : "ritmo"}` }
  const input: Record<string, unknown> = { discipline: d }
  if (hr.value) input.hr = hr.value
  if (main.value) input.main = main.value
  for (const [k, label] of [["max", "máxima"], ["oneMin", "de 1 min"], ["fiveSec", "de 5 s"]] as const) {
    if (f[k].trim() === "") continue
    const v = parseAiymValue(f[k], pace)
    if (v === null) return { input: null, error: `Valor ${label} inválido` }
    input[k] = v
  }
  if (f.hrMax.trim() !== "") {
    const v = parseAiymValue(f.hrMax, false)
    if (v === null || !Number.isInteger(v)) return { input: null, error: "FC máxima inválida" }
    input.hrMax = v
  }
  const criteria: Record<string, string> = {}
  if (f.z7z8) criteria.z7z8 = f.z7z8
  if (f.z9z10) criteria.z9z10 = f.z9z10
  if (Object.keys(criteria).length > 0) input.criteria = criteria
  return { input, error: null }
}

/** Datos que piden los criterios elegidos y aún no están capturados (la API igual genera hasta donde pueda). */
export function missingForCriteria(f: AiymForm): string[] {
  const out: string[] = []
  const need = (key: string, label: string) => {
    if (key && (f[key as "max" | "oneMin" | "fiveSec"] ?? "").trim() === "" && !out.includes(label)) out.push(label)
  }
  const labels: Record<string, string> = { max: "velocidad o potencia máxima", oneMin: "marca o potencia de 1 min", fiveSec: "marca o potencia de 5 s" }
  const a = Z78_OPTIONS.find((o) => o.value === f.z7z8)?.needs ?? ""
  const b = Z910_OPTIONS.find((o) => o.value === f.z9z10)?.needs ?? ""
  need(a, labels[a] ?? "")
  need(b, labels[b] ?? "")
  return out
}

export type AiymZoneOut = { zone: number; label?: string; hrMin?: number; hrMax?: number; paceMin?: number; paceMax?: number; powerMin?: number; powerMax?: number; rpeMin?: number; rpeMax?: number }
export type AiymPreviewRow = { zone: number; label: string; hr: string; main: string; rpe: string }

const span = (lo: number | undefined, hi: number | undefined, f: (n: number) => string): string => (lo === undefined || hi === undefined ? "—" : lo === hi ? f(lo) : `${f(lo)}–${f(hi)}`)

/** Filas de la tabla de vista previa (FC, valor principal y RPE por zona). */
export function previewRows(d: AiymDisc, zones: AiymZoneOut[]): AiymPreviewRow[] {
  return zones.map((z) => ({
    zone: z.zone,
    label: z.label ?? "",
    hr: span(z.hrMin, z.hrMax, (n) => String(Math.round(n))),
    main: d === "bike" ? span(z.powerMin, z.powerMax, (n) => String(Math.round(n))).replace(/^(?!—)(.*)$/, "$1 W") : span(z.paceMin, z.paceMax, formatClock),
    rpe: span(z.rpeMin, z.rpeMax, String),
  }))
}
