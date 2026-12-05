"use client"

import { useEffect, useState } from "react"
import { countUpValue, formatHero } from "./logic"

/** Número que cuenta de 0 al valor (≤ 600 ms, ease-out). Sin animación con `prefers-reduced-motion`. */
export function CountUp({ value, decimals = 0, duration = 600 }: { value: number; decimals?: number; duration?: number }) {
  const [shown, setShown] = useState(value)
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value)
      return
    }
    const ms = Math.min(600, duration)
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = (now - start) / ms
      setShown(countUpValue(value, t, decimals))
      if (t < 1) raf = requestAnimationFrame(tick)
      else setShown(value)
    }
    setShown(0)
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, decimals, duration])
  return <>{formatHero(shown, decimals)}</>
}
