import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  barGeometry, formatDelta, formatHero, linePoints, linearScale, lollipopGeometry, niceMax, roundTo, zoneColorVar, zoneFractions, zoneInkIsLight,
} from "../src/components/coach-ui/logic"

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

describe("coach-ui logic", () => {
  it("formatea deltas con signo y flecha", () => {
    assert.deepEqual(formatDelta(4, { unit: "pp" }), { direction: "up", text: "+4 pp", arrow: "▲", label: "Sube 4 pp" })
    assert.equal(formatDelta(-2.4)?.text, "−2")
    assert.equal(formatDelta(-2.4)?.arrow, "▼")
    assert.equal(formatDelta(1.25, { decimals: 1 })?.text, "+1.3")
  })

  it("un delta que redondea a cero es estable y no deja -0", () => {
    assert.equal(formatDelta(0.2)?.direction, "flat")
    assert.equal(formatDelta(-0.2)?.text, "0")
    assert.equal(roundTo(-0.2), 0)
    assert.ok(Object.is(roundTo(-0.2), 0))
    assert.equal(formatDelta(NaN), null)
  })

  it("el número héroe no inventa decimales", () => {
    assert.equal(formatHero(87.6), "88")
    assert.equal(formatHero(7.5, 1), "7.5")
    assert.equal(formatHero(null), "—")
    assert.equal(formatHero(Infinity), "—")
  })

  it("escala lineal y máximo redondo", () => {
    const s = linearScale(0, 10, 100, 0)
    assert.equal(s(0), 100)
    assert.equal(s(10), 0)
    assert.equal(linearScale(5, 5, 0, 10)(5), 5)
    assert.equal(niceMax(0), 1)
    assert.equal(niceMax(87), 100)
    assert.equal(niceMax(3.2), 5)
    assert.equal(niceMax(12), 20)
  })

  it("geometría de barras: el hecho queda dentro de la altura programada", () => {
    const { bars, max } = barGeometry([{ label: "S1", planned: 100, done: 60 }, { label: "S2", planned: 0, done: 0 }], 200, 100)
    assert.equal(max, 100)
    assert.equal(bars[0]!.plannedH, 100)
    assert.equal(bars[0]!.doneH, 60)
    assert.equal(bars[1]!.doneH, 0)
    assert.ok(bars[1]!.x > bars[0]!.x)
  })

  it("línea: los nulos parten el trazo", () => {
    const { segments } = linePoints([1, 2, null, 4], 90, 10)
    assert.equal(segments.length, 2)
    assert.equal(segments[0]!.length, 2)
    assert.equal(linePoints([3, 3], 10, 10).max, 4)
  })

  it("lollipops: centros dentro del ancho", () => {
    const g = lollipopGeometry([{ label: "L", value: 50, done: true, discipline: "run" }, { label: "M", value: 0, done: false, discipline: "bike" }], 100, 60, 6)
    assert.equal(g.items[0]!.cx, 25)
    assert.equal(g.items[1]!.cy, 54)
  })

  it("reparto de zonas: parejo, a escala y siempre suma 1", () => {
    assert.deepEqual(zoneFractions(5), [0.2, 0.2, 0.2, 0.2, 0.2])
    const f = zoneFractions(3, [{ min: 0, max: 50 }, { min: 50, max: 100 }, { min: 100, max: 200 }])
    assert.deepEqual(f, [0.25, 0.25, 0.5])
    const g = zoneFractions(3, [{ min: 0, max: 10 }, {}, { min: 10, max: 30 }])
    assert.ok(Math.abs(sum(g) - 1) < 1e-9)
    assert.ok(g[1]! > 0)
    assert.deepEqual(zoneFractions(2, [{}, {}]), [0.5, 0.5])
    assert.deepEqual(zoneFractions(2, [{ min: 1, max: 2 }]), [0.5, 0.5])
    assert.deepEqual(zoneFractions(0), [])
  })

  it("colores de zona por número de zonas", () => {
    assert.equal(zoneColorVar(8, 8), "var(--cu-z8)")
    assert.equal(zoneColorVar(10, 9), "var(--cu-z9)")
    assert.equal(zoneColorVar(10, 10), "var(--cu-z10)")
    assert.equal(zoneInkIsLight(10, 10), true)
    assert.equal(zoneColorVar(5, 5), "var(--cu-z8)")
    assert.equal(zoneColorVar(7, 1), "var(--cu-z1)")
    assert.equal(zoneInkIsLight(8, 7), true)
    assert.equal(zoneInkIsLight(8, 3), false)
  })
})

import { countUpValue, gaugeFilled } from "../src/components/coach-ui/logic"
import { activeCoachNavKey, coachNavSections } from "../src/lib/coach-nav"

it("gaugeFilled acota y redondea a segmentos", () => {
  assert.equal(gaugeFilled(50, 30), 15)
  assert.equal(gaugeFilled(120, 30), 30)
  assert.equal(gaugeFilled(-5, 30), 0)
  assert.equal(gaugeFilled(null, 30), 0)
})

it("countUpValue llega al objetivo y es monótono", () => {
  assert.equal(countUpValue(80, 0), 0)
  assert.equal(countUpValue(80, 1), 80)
  assert.ok(countUpValue(80, 0.3) > 80 * 0.3)
})

it("navegación del coach: secciones y activo por URL", () => {
  const keys = (m: boolean) => coachNavSections("t", m).flatMap((s) => s.items.map((i) => i.key))
  assert.deepEqual(keys(false), ["inicio", "calendario", "atletas", "biblioteca", "miembros", "ajustes"])
  assert.deepEqual(keys(true), keys(false))
  // "Eventos" solo con el flag, después de Biblioteca
  const withEvents = coachNavSections("t", false, true).flatMap((s) => s.items.map((i) => i.key))
  assert.deepEqual(withEvents, ["inicio", "calendario", "atletas", "biblioteca", "eventos", "miembros", "ajustes"])
  assert.equal(activeCoachNavKey("/teams/t/coach/eventos"), "eventos")
  assert.equal(activeCoachNavKey("/teams/t/coach"), "inicio")
  assert.equal(activeCoachNavKey("/teams/t/coach/calendario"), "calendario")
  assert.equal(activeCoachNavKey("/teams/t/coach/temporada/atleta/a"), "calendario")
  assert.equal(activeCoachNavKey("/teams/t/coach/atletas/a"), "atletas")
  assert.equal(activeCoachNavKey("/teams/t/coach/zonas"), "atletas")
  assert.equal(activeCoachNavKey("/teams/t/coach/constructor/p"), "biblioteca")
  assert.equal(activeCoachNavKey("/teams/t/plantillas/nueva"), "biblioteca")
  assert.equal(activeCoachNavKey("/teams/t/rutinas"), "calendario")
  assert.equal(activeCoachNavKey("/teams/t/equipo"), "miembros")
})
