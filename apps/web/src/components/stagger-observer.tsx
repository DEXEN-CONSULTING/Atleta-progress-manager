"use client"

import { useEffect } from "react"

const MAX_STEP_MS = 40
const MAX_TOTAL_MS = 300

/** Paso entre filas: 40 ms, comprimido para que la última entre a los ~300 ms. */
export function staggerStep(n: number): number {
  return n > 1 ? Math.min(MAX_STEP_MS, MAX_TOTAL_MS / (n - 1)) : 0
}

/**
 * Escalona la entrada de las listas marcadas con `data-stagger` (ver globals.css).
 * Cada vez que aparecen hijos nuevos en un contenedor, les asigna `--delay` según su
 * posición entre los nuevos: la primera carga anima toda la lista; si luego se filtra o
 * crece, solo animan las filas nuevas. Las filas que ya entraron quedan con `data-seen`
 * (al acabar su animación), así que re-renders y reordenamientos no vuelven a animarlas.
 * Con `prefers-reduced-motion` el CSS no anima nada.
 */
export function StaggerObserver() {
  useEffect(() => {
    const planned = new WeakSet<Element>()

    const plan = (list: Element) => {
      const fresh = Array.from(list.children).filter((c) => !planned.has(c) && !c.hasAttribute("data-seen"))
      const step = staggerStep(fresh.length)
      fresh.forEach((child, i) => {
        planned.add(child)
        ;(child as HTMLElement).style.setProperty("--delay", `${Math.round(i * step)}ms`)
      })
    }

    const observer = new MutationObserver((records) => {
      const lists = new Set<Element>()
      for (const rec of records) {
        rec.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return
          if (node.parentElement?.hasAttribute("data-stagger")) lists.add(node.parentElement)
          if (node.hasAttribute("data-stagger")) lists.add(node)
          node.querySelectorAll("[data-stagger]").forEach((l) => lists.add(l))
        })
      }
      lists.forEach(plan)
    })
    observer.observe(document.body, { childList: true, subtree: true })

    const onEnd = (e: AnimationEvent) => {
      if (e.animationName !== "stagger-in") return
      const el = e.target as Element
      if (el.parentElement?.hasAttribute("data-stagger")) el.setAttribute("data-seen", "")
    }
    document.addEventListener("animationend", onEnd)
    document.addEventListener("animationcancel", onEnd)

    return () => {
      observer.disconnect()
      document.removeEventListener("animationend", onEnd)
      document.removeEventListener("animationcancel", onEnd)
    }
  }, [])

  return null
}
