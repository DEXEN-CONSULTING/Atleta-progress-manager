import type { RoutineContent } from "@atleta/db/schema"

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
export const TEAM = id(1)
export const SQUAT = id(101)
export const PRESS = id(102)
export const ROW = id(103)
export const DIPS = id(104)
export const NEW_EX = id(105)
export const BAD_EX = id(106)
export const ITEM_SQUAT = id(11)
export const ITEM_PRESS = id(12)
export const ITEM_ROW = id(13)
export const ITEM_DIPS = id(14)

export const NAMES: Record<string, string> = { [SQUAT]: "Sentadilla", [PRESS]: "Press banca", [ROW]: "Remo", [DIPS]: "Fondos en paralelas", [NEW_EX]: "Prensa de pierna", [BAD_EX]: "Fondos en paralelas asistidos" }

const rpe = (reps: number, v: number) => ({ setNumber: 1, setType: "reps" as const, targetReps: reps, loadType: "rpe" as const, loadValue: v })

export const content = (): RoutineContent => ({
  v: 1,
  items: [
    { type: "exercise", id: ITEM_SQUAT, exerciseId: SQUAT, order: 0, goal: "strength", restSeconds: 120, sets: [rpe(5, 7), { ...rpe(5, 7), setNumber: 2 }, { ...rpe(5, 7), setNumber: 3 }] },
    { type: "exercise", id: ITEM_PRESS, exerciseId: PRESS, order: 1, restSeconds: 90, sets: [rpe(8, 7), { ...rpe(8, 7), setNumber: 2 }] },
    { type: "exercise", id: ITEM_ROW, exerciseId: ROW, order: 2, restSeconds: 60, sets: [rpe(10, 6.5), { ...rpe(10, 6.5), setNumber: 2 }] },
    { type: "exercise", id: ITEM_DIPS, exerciseId: DIPS, order: 3, sets: [{ setNumber: 1, setType: "reps", targetReps: 10 }] },
  ],
})
