"use client"

// Cabecera fija del calendario por atleta: el selector de atleta y la línea de tiempo quedan arriba al hacer scroll y,
// pasado cierto punto, la línea de tiempo pasa a su versión compacta. Dos centinelas con IntersectionObserver dan
// histéresis: se compacta cuando sale de la vista el centinela de ENTER_PX y se expande solo cuando vuelve a verse el de
// EXIT_PX. La banda (ENTER_PX − EXIT_PX) es mayor que lo que cambia la altura de la cabecera, así el cambio de tamaño (y
// el ajuste de scroll que hace el navegador) no la hace parpadear.

import { useEffect, useState, type ReactNode } from "react"

const ENTER_PX = 124
const EXIT_PX = 8

export function useCompactHeader(): { sentinels: ReactNode; compact: boolean } {
  // Nodos por estado (no refs): la cabecera aparece después de los estados de carga y el observador debe engancharse entonces
  const [a, setA] = useState<HTMLSpanElement | null>(null)
  const [b, setB] = useState<HTMLSpanElement | null>(null)
  const [compact, setCompact] = useState(false)

  useEffect(() => {
    if (!a || !b || typeof IntersectionObserver === "undefined") { setCompact(false); return }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const above = !e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)
        if (e.target === a && above) setCompact(true)
        else if (e.target === b && e.isIntersecting) setCompact(false)
      }
    })
    io.observe(a)
    io.observe(b)
    return () => io.disconnect()
  }, [a, b])

  const sentinels = (
    <div className="zm-sentinels" aria-hidden>
      <span ref={setB} style={{ top: EXIT_PX }} />
      <span ref={setA} style={{ top: ENTER_PX }} />
    </div>
  )
  return { sentinels, compact }
}
