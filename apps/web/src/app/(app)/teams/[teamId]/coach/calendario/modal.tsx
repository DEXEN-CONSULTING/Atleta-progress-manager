"use client"

// Cajón lateral y diálogo del calendario: ahora son el Sheet y el Modal genéricos de coach-ui
// (superposición con scrim, salida animada, Esc / Atrás cierran). Se conservan los nombres y props.

import { Modal, Sheet } from "@/components/coach-ui"

export const Drawer = Sheet
export const Dialog = Modal
