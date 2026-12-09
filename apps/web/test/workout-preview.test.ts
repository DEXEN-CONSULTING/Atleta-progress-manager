// Vista previa y editor a pantalla completa (docs/diseno/editor-entrenamientos.md §2.0): rutas, estado del catálogo,
// detalle de solo lectura y pasos del tutorial. Lógica pura, sin DOM.
import assert from "node:assert/strict"
import { beforeEach, describe, it } from "node:test"
import type { EnduranceStep, RoutineExerciseContent } from "@atleta/db/schema"
import {
  CATALOG_KEY, getCatalogSnapshot, parseCatalogState, readCatalogState, resetCatalogStore, toggledCatalogState, writeCatalogState,
} from "../src/components/workout-editor/catalog-state"
import { flowIsOpen, flowToggle, setLoadText, setTargetText, stepDetailRows, strengthDetail, toggledSet } from "../src/components/workout-editor/readonly-logic"
import { resolveStep, STEPS, type TourCtx } from "../src/lib/onboarding-steps"
import { isTypingTarget, isWorkoutEditorPath, legacySessionRedirect, routineEditHref, routinePreviewHref } from "../src/lib/workout-routes"

const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, m }
}

describe("rutas del entrenamiento", () => {
  it("la raíz es la vista previa y /editar el editor", () => {
    assert.equal(routinePreviewHref("t1", "r1"), "/teams/t1/plantillas/r1")
    assert.equal(routineEditHref("t1", "r1"), "/teams/t1/plantillas/r1/editar")
    assert.equal(routineEditHref("t1", "r1", "s1"), "/teams/t1/plantillas/r1/editar?sesion=s1")
    assert.equal(routineEditHref("t1", "r1", null), "/teams/t1/plantillas/r1/editar")
  })
  it("la ruta vieja con ?sesion= redirige al editor asignado; sin sesión no redirige", () => {
    assert.equal(legacySessionRedirect("t1", "r1", "s1"), "/teams/t1/plantillas/r1/editar?sesion=s1")
    assert.equal(legacySessionRedirect("t1", "r1", null), null)
    assert.equal(legacySessionRedirect("t1", "r1", ""), null)
  })
  it("solo /editar quita el riel del portal", () => {
    assert.equal(isWorkoutEditorPath("/teams/t1/plantillas/r1/editar"), true)
    assert.equal(isWorkoutEditorPath("/teams/t1/plantillas/r1/editar/"), true)
    assert.equal(isWorkoutEditorPath("/teams/t1/plantillas/r1"), false)
    assert.equal(isWorkoutEditorPath("/teams/t1/plantillas/nueva"), false)
    assert.equal(isWorkoutEditorPath("/teams/t1/coach/biblioteca"), false)
  })
  it("la tecla E se ignora en campos de texto", () => {
    assert.equal(isTypingTarget({ tagName: "INPUT" }), true)
    assert.equal(isTypingTarget({ tagName: "textarea" }), true)
    assert.equal(isTypingTarget({ tagName: "DIV", isContentEditable: true }), true)
    assert.equal(isTypingTarget({ tagName: "BUTTON" }), false)
    assert.equal(isTypingTarget(null), false)
  })
})

describe("estado del catálogo (localStorage)", () => {
  beforeEach(() => resetCatalogStore())
  it("por defecto está abierto y los valores raros no lo rompen", () => {
    assert.equal(parseCatalogState(null), "open")
    assert.equal(parseCatalogState("otra cosa"), "open")
    assert.equal(parseCatalogState("closed"), "closed")
    assert.equal(parseCatalogState("open"), "open")
    assert.equal(readCatalogState(memory()), "open")
  })
  it("escribe y lee el estado con la clave atleta:editor-catalog", () => {
    const s = memory()
    writeCatalogState("closed", s)
    assert.equal(s.m.get(CATALOG_KEY), "closed")
    assert.equal(CATALOG_KEY, "atleta:editor-catalog")
    assert.equal(readCatalogState(s), "closed")
    writeCatalogState("open", s)
    assert.equal(readCatalogState(s), "open")
  })
  it("un almacenamiento que falla no lanza", () => {
    const broken = { getItem: () => { throw new Error("x") }, setItem: () => { throw new Error("x") } }
    assert.equal(readCatalogState(broken), "open")
    assert.doesNotThrow(() => writeCatalogState("closed", broken))
  })
  it("alterna entre abierto y plegado", () => {
    assert.equal(toggledCatalogState("open"), "closed")
    assert.equal(toggledCatalogState("closed"), "open")
  })
  it("sin window el snapshot es el valor por defecto", () => {
    assert.equal(getCatalogSnapshot(), "open")
  })
})

describe("detalle de solo lectura", () => {
  const ex = (over: Partial<RoutineExerciseContent> = {}): RoutineExerciseContent => ({
    type: "exercise", id: "e1", exerciseId: "x", order: 0,
    sets: [{ setNumber: 1, setType: "reps", targetReps: 8, loadType: "rpe", loadValue: 8 }, { setNumber: 2, setType: "reps", targetReps: 8 }],
    ...over,
  } as RoutineExerciseContent)

  it("textos de serie: objetivo y carga", () => {
    assert.equal(setTargetText({ setNumber: 1, setType: "reps", targetReps: 12 }), "12")
    assert.equal(setTargetText({ setNumber: 1, setType: "reps" }), "libre")
    assert.equal(setTargetText({ setNumber: 1, setType: "time", targetDurationSeconds: 45 }), "45 s")
    assert.equal(setLoadText({ setNumber: 1, setType: "reps" }), "Peso corporal")
    assert.equal(setLoadText({ setNumber: 1, setType: "reps", loadType: "rpe", loadValue: 8 }), "RPE 8")
    assert.equal(setLoadText({ setNumber: 1, setType: "reps", loadType: "percent_rm", loadValue: 75 }), "75 % RM")
    assert.equal(setLoadText({ setNumber: 1, setType: "reps", loadType: "fixed_kg", loadValue: 60 }), "60 lb")
  })
  it("fuerza: series, descanso, tempo e indicaciones", () => {
    const d = strengthDetail(ex({ restSeconds: 90, tempo: "3-1-1-0", notes: " apoya la espalda ", perSide: true }))
    assert.equal(d.targetLabel, "Repeticiones")
    assert.equal(d.perSide, true)
    assert.deepEqual(d.sets.map((s) => [s.n, s.target, s.load]), [[1, "8", "RPE 8"], [2, "8", "Peso corporal"]])
    assert.equal(d.rest, "1 min 30 s")
    assert.equal(d.tempo, "3-1-1-0")
    assert.equal(d.notes, "apoya la espalda")
    const t = strengthDetail(ex({ sets: [{ setNumber: 1, setType: "time", targetDurationSeconds: 30 }] }))
    assert.equal(t.targetLabel, "Tiempo")
    assert.equal(t.showLoad, false)
    assert.equal(t.rest, null)
  })
  it("resistencia: medida, zona, descanso y material solo si existen", () => {
    const step: EnduranceStep = {
      type: "step", id: "s", phase: "main", measure: { kind: "distance", meters: 100 }, target: { zone: 4, paceSecondsPer100m: 105 },
      rest: { kind: "sendoff", seconds: 105 }, swim: { stroke: "free", equipment: ["fins", "paddles"] }, notes: "largo y relajado",
    }
    const rows = stepDetailRows(step, "swim")
    const by = Object.fromEntries(rows.map((r) => [r.label, r.value]))
    assert.equal(by["Se mide por"], "Distancia · 100 m")
    assert.equal(by["Zona"], "Z4")
    assert.equal(by["Ritmo"], "1:45/100 m")
    assert.equal(by["Salida"], "cada 1:45")
    assert.equal(by["Estilo"], "Libre")
    assert.equal(by["Material"], "Aletas, Paletas")
    assert.equal(by["Indicaciones"], "largo y relajado")
    assert.equal("Descanso" in by, false)
    const bare = stepDetailRows({ type: "step", id: "s", phase: "warmup", measure: { kind: "open" } }, "run")
    assert.deepEqual(bare.map((r) => r.label), ["Fase", "Se mide por"])
    const bike = stepDetailRows({ type: "step", id: "s", phase: "main", measure: { kind: "time", seconds: 600 }, target: { zone: 3, zoneTo: 4, progressive: true, powerPctFtp: 90, cadenceRpm: [90, 100] } }, "bike")
    const b = Object.fromEntries(bike.map((r) => [r.label, r.value]))
    assert.equal(b["Zona"], "Z3–Z4 (progresivo)")
    assert.equal(b["Potencia"], "90 % FTP")
    assert.equal(b["Cadencia"], "90–100 rpm")
  })
  it("varias tarjetas abiertas a la vez en la vista previa; una sola en el editor", () => {
    const ids = new Set(["a", "b"])
    assert.equal(flowIsOpen({ openId: null, openIds: ids }, "a"), true)
    assert.equal(flowIsOpen({ openId: "c", openIds: ids }, "c"), false)
    assert.equal(flowIsOpen({ openId: "c" }, "c"), true)
    assert.equal(flowIsOpen({ openId: "c" }, "a"), false)
    const t = toggledSet(ids, "b")
    assert.deepEqual([...t], ["a"])
    assert.deepEqual([...toggledSet(t, "z")].sort(), ["a", "z"])
    assert.equal(ids.has("b"), true, "no muta el conjunto original")
    let opened: string | null = "x"
    flowToggle({ openId: "x", setOpenId: (id) => { opened = id } }, "x")
    assert.equal(opened, null)
    flowToggle({ openId: "x", setOpenId: (id) => { opened = id } }, "y")
    assert.equal(opened, "y")
    let toggled = ""
    flowToggle({ openId: null, setOpenId: () => { throw new Error("no debe usarse") }, onToggle: (id) => { toggled = id } }, "k")
    assert.equal(toggled, "k")
  })
})

describe("tutorial del editor", () => {
  const base = "/teams/t1"
  const ctx = (over: Partial<TourCtx>): TourCtx => ({
    base, pathname: `${base}/plantillas`, routineIdParam: null, assignRoutineId: null, lastRoutineId: "r1", pendingSessionId: null,
    hasRoutine: true, hasExercises: false, assigned: false, completed: false, fresh: true, signals: {}, ...over,
  })
  it("el paso de ejercicios corresponde a /editar y lleva a /editar", () => {
    const c = ctx({ pathname: `${base}/plantillas/r1/editar` })
    assert.equal(STEPS.exercises.matches(c), true)
    assert.equal(STEPS.exercises.matches(ctx({ pathname: `${base}/plantillas/r1` })), false)
    assert.equal(STEPS.exercises.href(c), `${base}/plantillas/r1/editar`)
  })
  it("tras guardar y salir a la vista previa, el paso de guardar se da por hecho", () => {
    const c = ctx({ pathname: `${base}/plantillas/r1`, hasExercises: true })
    assert.equal(resolveStep("save", c), "assign-pick")
  })
  it("en la vista previa sin ejercicios guardados se vuelve a ejercicios", () => {
    const c = ctx({ pathname: `${base}/plantillas/r1`, hasExercises: false })
    assert.equal(resolveStep("save", c), "exercises")
  })
})
