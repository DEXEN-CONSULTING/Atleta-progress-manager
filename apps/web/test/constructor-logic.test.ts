import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { EnduranceEstimate, LoadModel } from "@atleta/endurance"
import {
  addWorkoutInput, chartGeometry, dayPoints, describeError, findWorkout, formatMinutes, isEmptyPlan, loadUnit, movingAverage, moveWorkoutInput,
  routineUses, sessionLoad, weekFocusInput, weekStats, workoutsOfDay, type PlanWeek, type PlanWorkout,
} from "../src/app/(app)/teams/[teamId]/coach/constructor/logic"

const est = (seconds: number, zone = 2, discipline: "run" | "bike" = "run"): EnduranceEstimate => ({
  discipline, durationSeconds: seconds, distanceMeters: 0, estimated: false, byZone: { [zone]: { seconds, meters: 0 } },
  unzoned: { seconds: 0, meters: 0 }, restSeconds: 0, openSteps: 0,
})
const w = (id: string, o: Partial<PlanWorkout> = {}): PlanWorkout => ({
  workoutId: id, position: 0, routineId: `r-${id}`, routineName: id, notes: null, discipline: "run", estimate: est(3600), ...o,
})
const schedule: PlanWeek[] = [
  { week: 1, name: null, focus: null, notes: null, days: [{ weekday: 2, workouts: [w("a"), w("b", { position: 1, discipline: "strength", estimate: null })] }, { weekday: 4, workouts: [w("c", { estimate: est(1800, 4) })] }] },
  { week: 2, name: null, focus: null, notes: null, days: [] },
]
const model: LoadModel = { method: "eco", zoneCount: 5, zoneScores: [1, 2, 3, 4, 5], disciplineFactors: { swim: 1, bike: 1, run: 1 }, effectiveFrom: "2026-01-01" }

describe("constructor logic · carga", () => {
  it("ECO con modelo; sin modelo o sRPE, minutos; fuerza sin carga", () => {
    assert.deepEqual(sessionLoad(w("a"), model), { kind: "eco", value: 120, estimated: false })
    assert.deepEqual(sessionLoad(w("a"), null), { kind: "minutes", value: 60, estimated: false })
    assert.deepEqual(sessionLoad(w("a"), { ...model, method: "srpe" }), { kind: "minutes", value: 60, estimated: false })
    assert.deepEqual(sessionLoad(w("b", { estimate: null }), model), { kind: "none" })
    assert.equal(loadUnit(model), "eco")
    assert.equal(loadUnit(null), "min")
  })

  it("puntos diarios: semanas × 7, valores por unidad", () => {
    const eco = dayPoints(schedule, 2, model)
    assert.equal(eco.length, 14)
    assert.equal(eco[1]!.value, 120) // martes S1
    assert.equal(eco[1]!.sessions, 2)
    assert.equal(eco[3]!.value, 30 * 4)
    const min = dayPoints(schedule, 2, null)
    assert.equal(min[1]!.value, 60)
    assert.equal(min[8]!.sessions, 0)
  })

  it("media móvil de 7 días", () => {
    assert.deepEqual(movingAverage([7, 0, 0, 0, 0, 0, 0, 7], 7).map((v) => Math.round(v * 100) / 100), [7, 3.5, 2.33, 1.75, 1.4, 1.17, 1, 1])
  })

  it("resumen semanal: sesiones, minutos, zonas, disciplinas", () => {
    const s = weekStats(schedule[0], 1, model)
    assert.equal(s.sessions, 3)
    assert.equal(s.withoutLoad, 1)
    assert.equal(s.minutes, 90)
    assert.equal(s.value, 240)
    assert.deepEqual(s.zoneMinutes, [{ zone: 2, minutes: 60 }, { zone: 4, minutes: 30 }])
    assert.deepEqual(s.byDiscipline.map((d) => d.discipline), ["run", "strength"])
    assert.equal(weekStats(undefined, 3, null).sessions, 0)
  })

  it("geometría de la curva", () => {
    const g = chartGeometry(dayPoints(schedule, 2, model), 140, 50)
    assert.equal(g.bars.length, 14)
    assert.equal(g.bars[0]!.h, 0)
    assert.ok(g.bars[1]!.h > 0)
    assert.equal(g.weekWidth, 70)
    assert.match(g.avgPath, /^M/)
  })

  it("formatea minutos", () => {
    assert.equal(formatMinutes(45), "45 min")
    assert.equal(formatMinutes(120), "2 h")
    assert.equal(formatMinutes(135), "2 h 15 min")
  })
})

describe("constructor logic · edición", () => {
  it("busca, ordena y cuenta usos", () => {
    assert.deepEqual(findWorkout(schedule, "c")?.weekday, 4)
    assert.equal(findWorkout(schedule, "zz"), null)
    assert.deepEqual(workoutsOfDay(schedule[0], 2).map((x) => x.workoutId), ["a", "b"])
    assert.equal(routineUses([{ ...schedule[0]!, days: [{ weekday: 1, workouts: [w("a", { routineId: "x" }), w("b", { routineId: "x" })] }] }], "x"), 2)
    assert.equal(isEmptyPlan(schedule), false)
    assert.equal(isEmptyPlan([schedule[1]!]), true)
  })

  it("mover = quitar + agregar; sin cambio o sin rutina no hace nada", () => {
    const f = findWorkout(schedule, "a")!
    assert.deepEqual(moveWorkoutInput(f, { week: 2, weekday: 5 }), { removeWorkoutIds: ["a"], addWorkouts: [{ week: 2, weekday: 5, routineId: "r-a" }] })
    assert.equal(moveWorkoutInput(f, { week: 1, weekday: 2 }), null)
    assert.equal(moveWorkoutInput({ ...f, workout: { ...f.workout, routineId: null } }, { week: 2, weekday: 1 }), null)
    const withNotes = { ...f, workout: { ...f.workout, notes: " suave " } }
    assert.equal(moveWorkoutInput(withNotes, { week: 1, weekday: 3 })!.addWorkouts[0]!.notes, "suave")
  })

  it("entradas de agregar y enfoque", () => {
    assert.deepEqual(addWorkoutInput(1, 3, "r"), { addWorkouts: [{ week: 1, weekday: 3, routineId: "r" }] })
    assert.deepEqual(weekFocusInput(2, "  "), { weekMeta: [{ week: 2, focus: null }] })
    assert.deepEqual(weekFocusInput(2, " Base "), { weekMeta: [{ week: 2, focus: "Base" }] })
  })

  it("errores legibles", () => {
    assert.equal(describeError({ data: { code: "CONFLICT" } }).code, "CONFLICT")
    assert.match(describeError({ data: { code: "CONFLICT" } }).message, /cambió/)
    assert.match(describeError(new Error("boom")).message, /boom/)
    assert.match(describeError(null).message, /No se pudo/)
  })
})
