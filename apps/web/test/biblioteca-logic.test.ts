import assert from "node:assert/strict"
import { muscleSummary } from "../src/app/(app)/teams/[teamId]/coach/biblioteca/catalogo-logic"
import { describe, it } from "node:test"
import {
  activeFilterCount, attrFilterCount, attrFilterInput, countByLevel, curveDays, curveMinutes, curvePoints, durationBucket, emptyFilters, emptyAttrFilters, filterItems, formatMinutes, formatWeeks,
  libraryParams, parseLibraryParams, planToItem, pointsToPath, routineToItem, toggle,
} from "../src/app/(app)/teams/[teamId]/coach/biblioteca/logic"

const meso = (o: Partial<Parameters<typeof planToItem>[0]> = {}) =>
  planToItem({ planId: "p1", name: "Base de natación", weeks: 6, kind: "meso", phase: "base", disciplines: ["swim", "run"], publishedAt: null, updatedAt: "2026-01-01", ...o })

describe("biblioteca logic", () => {
  it("normaliza planes y rutinas", () => {
    assert.equal(meso().level, "meso")
    assert.equal(meso({ kind: "week" }).level, "week")
    assert.equal(meso({ publishedAt: "2026-02-01" }).published, true)
    const s = routineToItem({ id: "r", name: "Rodaje", discipline: "run", updatedAt: new Date("2026-01-01"), estimate: { durationSeconds: 2700 } })
    assert.deepEqual([s.level, s.minutes, s.weeks, s.updatedAt], ["session", 45, null, "2026-01-01T00:00:00.000Z"])
    assert.equal(routineToItem({ id: "r", name: "F", discipline: "strength", updatedAt: "x" }).minutes, null)
  })

  it("buckets de duración", () => {
    assert.deepEqual([1, 2, 4, 5, 8, 9, 16].map(durationBucket), ["1", "2-4", "2-4", "5-8", "5-8", "9+", "9+"])
  })

  it("filtra por nivel, ámbito, disciplina, fase, duración y búsqueda sin acentos", () => {
    const items = [
      meso(),
      meso({ planId: "p2", name: "Construcción bici", weeks: 10, phase: "build", disciplines: ["bike"], publishedAt: "x" }),
      meso({ planId: "p3", name: "Semana tipo", weeks: 1, kind: "week", disciplines: ["run"] }),
      routineToItem({ id: "r", name: "Rodaje", discipline: "run", updatedAt: "x" }),
    ]
    const f = emptyFilters("meso")
    assert.deepEqual(filterItems(items, f).map((i) => i.id), ["p1", "p2"])
    assert.deepEqual(filterItems(items, { ...f, scope: "team" }).map((i) => i.id), ["p2"])
    assert.deepEqual(filterItems(items, { ...f, scope: "mine" }).map((i) => i.id), ["p1"])
    // Disciplina exacta en planes: p1 es natación + carrera, así que "solo carrera" no lo incluye
    assert.deepEqual(filterItems(items, { ...f, disciplines: ["run"] }).map((i) => i.id), [])
    assert.deepEqual(filterItems(items, { ...f, disciplines: ["swim", "run"] }).map((i) => i.id), ["p1"])
    assert.deepEqual(filterItems(items, { ...f, disciplines: ["run", "swim"] }).map((i) => i.id), ["p1"])
    assert.deepEqual(filterItems(items, { ...f, disciplines: ["swim"] }).map((i) => i.id), [])
    assert.deepEqual(filterItems(items, { ...f, disciplines: ["swim", "run", "bike"] }).map((i) => i.id), [])
    assert.deepEqual(filterItems(items, { ...f, phases: ["build"] }).map((i) => i.id), ["p2"])
    assert.deepEqual(filterItems(items, { ...f, durations: ["9+"] }).map((i) => i.id), ["p2"])
    assert.deepEqual(filterItems(items, { ...f, query: "CONSTRUCCION" }).map((i) => i.id), ["p2"])
    assert.deepEqual(filterItems(items, { ...f, level: "session", durations: ["1"] }), [])
    assert.deepEqual(filterItems(items, emptyFilters("session")).map((i) => i.id), ["r"])
    assert.deepEqual(countByLevel(items), { session: 1, week: 1, meso: 2 })
  })

  it("toggle y conteo de filtros activos", () => {
    assert.deepEqual(toggle(["a"], "b"), ["a", "b"])
    assert.deepEqual(toggle(["a", "b"], "a"), ["b"])
    assert.equal(activeFilterCount({ ...emptyFilters(), scope: "team", disciplines: ["run", "bike"], query: " " }), 3)
  })

  it("curva: minutos por semana ordenados y puntos escalados", () => {
    const m = curveMinutes([
      { week: 2, disciplines: [{ minutes: 120, sessions: 3 }, { sessions: 1 }] },
      { week: 1, disciplines: [{ minutes: 60, sessions: 2 }] },
    ])
    assert.deepEqual(m, [60, 120])
    assert.deepEqual(curveMinutes(undefined), [])
    const pts = curvePoints([60, 120], 100, 50, 0)
    assert.deepEqual(pts, [{ x: 0, y: 25 }, { x: 100, y: 0 }])
    assert.equal(pointsToPath(pts), "M0.0 25.0 L100.0 0.0")
    assert.deepEqual(curvePoints([0], 100, 50, 0), [{ x: 50, y: 50 }])
    assert.deepEqual(curvePoints([], 10, 10), [])
    assert.deepEqual(curveDays([{ week: 1, days: [0, 30, 0, 0, 0, 0, 45], disciplines: [] }]), [0, 30, 0, 0, 0, 0, 45])
    assert.equal(curveDays([{ week: 1, disciplines: [] }, { week: 2, days: [1, 1, 1, 1, 1, 1, 1], disciplines: [] }]), null)
    assert.equal(curveDays([{ week: 1, days: [1, 2], disciplines: [] }]), null)
    assert.equal(curveDays(undefined), null)
  })

  it("formatos", () => {
    assert.equal(formatMinutes(320), "5 h 20 min")
    assert.equal(formatMinutes(120), "2 h")
    assert.equal(formatMinutes(45), "45 min")
    assert.equal(formatMinutes(0), "—")
    assert.equal(formatMinutes(null), "—")
    assert.equal(formatWeeks(1), "1 semana")
    assert.equal(formatWeeks(6), "6 semanas")
    assert.equal(formatWeeks(null), "—")
  })
})

import { coverGradient, defaultPlanLevel, filterRoutines, paginate, parseTab } from "../src/app/(app)/teams/[teamId]/coach/biblioteca/logic"

describe("biblioteca: pestañas y paginación", () => {
  it("parsea la pestaña y cae en Entrenamientos", () => {
    assert.deepEqual(["planes", "explorar", "x", null, undefined].map(parseTab), ["planes", "ejercicios", "entrenamientos", "entrenamientos", "entrenamientos"])
  })
  it("pagina de a 24", () => {
    const xs = Array.from({ length: 50 }, (_, i) => i)
    assert.deepEqual([paginate(xs, 1).shown.length, paginate(xs, 1).hasMore, paginate(xs, 3).shown.length, paginate(xs, 3).hasMore], [24, true, 50, false])
  })
  it("nivel por defecto de Planes nunca queda vacío", () => {
    assert.equal(defaultPlanLevel({ session: 5, week: 2, meso: 0 }), "week")
    assert.equal(defaultPlanLevel({ session: 0, week: 0, meso: 0 }), "meso")
  })
  it("filtra entrenamientos", () => {
    const rows = [{ name: "Rodaje Z2", discipline: "run", kind: "main", publishedAt: null }, { name: "Fuerza", discipline: "strength", kind: "warmup", publishedAt: "x" }]
    const f = { query: "", scope: "all" as const, disciplines: [], kinds: [] }
    assert.equal(filterRoutines(rows, f).length, 2)
    assert.equal(filterRoutines(rows, { ...f, disciplines: ["run"] })[0]!.name, "Rodaje Z2")
    assert.equal(filterRoutines(rows, { ...f, scope: "team" })[0]!.name, "Fuerza")
    assert.equal(filterRoutines(rows, { ...f, kinds: ["warmup"] }).length, 1)
    assert.equal(filterRoutines(rows, { ...f, query: "rodáje" }).length, 1)
  })
  it("degradado por disciplina", () => {
    assert.match(coverGradient("bike"), /--cu-bike/)
    assert.match(coverGradient(null), /--cu-strength/)
  })
})

describe("muscleSummary", () => {
  it("lista las zonas relevantes y omite las marginales", () => {
    assert.equal(muscleSummary({ shares: [{ zone: "lower", share: 0.6 }, { zone: "core", share: 0.3 }, { zone: "upper", share: 0.1 }] }), "Pierna · Core")
    assert.equal(muscleSummary({ shares: [] }), "")
    assert.equal(muscleSummary(null), "")
  })
})

describe("estado de la Biblioteca en la URL", () => {
  it("ida y vuelta de filtros, nivel y origen", () => {
    const q = libraryParams("planes", { filters: { ...emptyFilters("meso"), query: "base", disciplines: ["swim"], phases: ["base"] }, kinds: [], source: "catalog", level: "week" })
    assert.equal(q.get("tab"), "planes")
    const st = parseLibraryParams((k) => q.get(k))
    assert.deepEqual([st.filters.query, st.filters.disciplines, st.filters.phases, st.level], ["base", ["swim"], ["base"], "week"])
  })
  it("ignora valores inválidos y ejercicios solo guarda el origen", () => {
    const st = parseLibraryParams((k) => ({ d: "x,run", nivel: "session", ver: "zzz" } as Record<string, string>)[k] ?? null)
    assert.deepEqual([st.filters.disciplines, st.level, st.source], [["run"], null, "catalog"])
    const q = libraryParams("ejercicios", { filters: emptyFilters(), kinds: [], source: "saved", level: null })
    assert.equal(q.toString(), "tab=ejercicios&ver=saved")
  })
  it("filtros por atributos (D59): entrada de la API, URL ida y vuelta e inválidos", () => {
    assert.deepEqual(attrFilterInput(emptyAttrFilters()), {})
    const a = { ...emptyAttrFilters(), sport: "triathlon" as const, distance: "SPR", levelSwim: "N1" as const, content: "Z2" as const }
    assert.deepEqual(attrFilterInput(a), { sports: ["triathlon"], distances: ["SPR"], levelsSwim: ["N1"], contentTags: ["Z2"] })
    assert.equal(attrFilterCount(a), 4)
    const q = libraryParams("planes", { filters: emptyFilters("meso"), kinds: [], source: "catalog", level: null, attrs: a })
    assert.deepEqual(parseLibraryParams((k) => q.get(k)).attrs, a)
    const bad = parseLibraryParams((k) => ({ dep: "futbol", dist: "7K", nn: "ZZ", cont: "Z11", nc: "A1" } as Record<string, string>)[k] ?? null)
    assert.deepEqual(bad.attrs, { ...emptyAttrFilters(), levelRun: "A1" })
    assert.equal(libraryParams("planes", { filters: emptyFilters("meso"), kinds: [], source: "catalog", level: null }).toString(), "tab=planes")
  })
})
