import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  clearWeekInput, deleteWeekInput, fillWeekInput, formatHM, insertWeekInput, restoreInput, swapWeeksInput, weekTemplateInput,
  type PlanWeek, type PlanWorkout,
} from "../src/app/(app)/teams/[teamId]/coach/constructor/logic"

const w = (id: string, o: Partial<PlanWorkout> = {}): PlanWorkout => ({
  workoutId: id, position: 0, routineId: `r-${id}`, routineName: id, notes: null, discipline: "run", estimate: null, ...o,
})
const wk = (week: number, focus: string | null, days: PlanWeek["days"]): PlanWeek => ({ week, name: null, focus, notes: null, days })
// S1: martes a + b (b con notas); S2: vacía con enfoque; S3: jueves c
const schedule: PlanWeek[] = [
  wk(1, "Base", [{ weekday: 2, workouts: [w("b", { position: 1, notes: " Suave " }), w("a")] }]),
  wk(2, "Descarga", []),
  wk(3, null, [{ weekday: 4, workouts: [w("c")] }]),
]

describe("constructor · operaciones de semana", () => {
  it("eliminar la semana 1: las demás bajan, conservan notas y enfoque", () => {
    const r = deleteWeekInput(schedule, 3, 1)!
    assert.equal(r.weeks, 2)
    assert.deepEqual(r.replaceWorkouts, [{ week: 2, weekday: 4, routineId: "r-c" }])
    assert.deepEqual(r.weekMeta.map((m) => [m.week, m.focus]), [[1, "Descarga"], [2, null]])
    assert.equal(deleteWeekInput(schedule.slice(0, 1), 1, 1), null) // la única semana no se elimina
  })

  it("eliminar una semana intermedia mantiene orden por día y posición", () => {
    const r = deleteWeekInput(schedule, 3, 2)!
    assert.deepEqual(r.replaceWorkouts, [
      { week: 1, weekday: 2, routineId: "r-a" },
      { week: 1, weekday: 2, routineId: "r-b", notes: "Suave" },
      { week: 2, weekday: 4, routineId: "r-c" },
    ])
  })

  it("insertar: vacía al final no reescribe; duplicar en medio desplaza", () => {
    assert.deepEqual(insertWeekInput(schedule, 3, 4, null), { weeks: 4 })
    const end = insertWeekInput(schedule, 3, 4, schedule[2]!)!
    assert.deepEqual(end, { weeks: 4, addWorkouts: [{ week: 4, weekday: 4, routineId: "r-c" }], weekMeta: [{ week: 4, name: null, focus: null, notes: null }] })
    const mid = insertWeekInput(schedule, 3, 2, schedule[0]!) as { weeks: number; replaceWorkouts: { week: number; routineId: string }[]; weekMeta: { week: number; focus: string | null }[] }
    assert.equal(mid.weeks, 4)
    assert.deepEqual(mid.replaceWorkouts.map((x) => `${x.week}:${x.routineId}`), ["1:r-a", "1:r-b", "2:r-a", "2:r-b", "4:r-c"])
    assert.deepEqual(mid.weekMeta.map((m) => m.focus), ["Base", "Base", "Descarga", null])
    assert.equal(insertWeekInput(schedule, 16, 17, null), null)
  })

  it("mover semanas intercambia contenido y metadatos", () => {
    const r = swapWeeksInput(schedule, 3, 3, 2)!
    assert.deepEqual(r.replaceWorkouts.map((x) => `${x.week}:${x.routineId}`), ["1:r-a", "1:r-b", "2:r-c"])
    assert.deepEqual(r.weekMeta.map((m) => m.focus), ["Base", null, "Descarga"])
  })

  it("huecos sin rutina (sin acceso o borrada) impiden reescribir", () => {
    const hidden = [wk(1, null, [{ weekday: 1, workouts: [w("x", { routineId: null })] }]), wk(2, null, [])]
    assert.equal(deleteWeekInput(hidden, 2, 2), null)
    assert.equal(restoreInput({ schedule: hidden, weeks: 2 }), null)
  })

  it("vaciar, rellenar desde plantilla, deshacer y guardar como plantilla", () => {
    assert.deepEqual(clearWeekInput(schedule[0]), { removeWorkoutIds: ["b", "a"] })
    const tpl = wk(1, "Umbral", [{ weekday: 3, workouts: [w("t")] }])
    assert.deepEqual(fillWeekInput(2, schedule[1], tpl), { addWorkouts: [{ week: 2, weekday: 3, routineId: "r-t" }] }) // S2 ya tiene enfoque
    assert.equal(fillWeekInput(3, schedule[2], tpl)?.weekMeta?.[0]?.focus, "Umbral")
    const back = restoreInput({ schedule, weeks: 3 })!
    assert.equal(back.replaceWorkouts.length, 3)
    assert.equal(back.weekMeta.length, 3)
    const save = weekTemplateInput("team", "  Semana tipo ", schedule[0]!)!
    assert.equal(save.kind, "week")
    assert.equal(save.name, "Semana tipo")
    assert.deepEqual(save.workouts.map((x) => x.week), [1, 1])
  })

  it("formato compacto de horas", () => {
    assert.equal(formatHM(45), "45 min")
    assert.equal(formatHM(105), "1 h 45")
    assert.equal(formatHM(125), "2 h 05")
    assert.equal(formatHM(120), "2 h")
  })
})
