// Reduce la imagen de un evento en el navegador (canvas) a una versión grande y una miniatura en JPEG,
// ambas como data URL: lo que el servidor guarda y limita (ver `MAX_IMAGE_CHARS` y `MAX_THUMB_CHARS` en la API).

import { coverFit, IMAGE_SIZES } from "./events"

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024
/** Tope en caracteres del data URL; igual que la API. */
const LIMITS = { full: 700_000, thumb: 120_000 } as const
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"]

export type EventImage = { imageDataUrl: string; imageThumbDataUrl: string }

function draw(bitmap: ImageBitmap, w: number, h: number, quality: number): string {
  const canvas = document.createElement("canvas")
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("No se pudo procesar la imagen")
  // Un PNG con transparencia pasaría a negro en JPEG: se pinta sobre blanco
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, w, h)
  const { sx, sy, sw, sh } = coverFit(bitmap.width, bitmap.height, w, h)
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, w, h)
  return canvas.toDataURL("image/jpeg", quality)
}

/** Baja la calidad hasta que el data URL cabe en el tope; null si ni así cabe. */
function fit(bitmap: ImageBitmap, w: number, h: number, max: number): string | null {
  for (const q of [0.85, 0.75, 0.65, 0.55, 0.45]) {
    const url = draw(bitmap, w, h, q)
    if (url.length <= max) return url
  }
  return null
}

/** Mensaje de error si el archivo no sirve como imagen de evento, o null. */
export function imageFileError(file: File): string | null {
  if (!ACCEPTED.includes(file.type)) return "Usa una imagen JPG, PNG o WebP"
  if (file.size > MAX_UPLOAD_BYTES) return "La imagen pesa más de 12 MB"
  return null
}

export async function processEventImage(file: File): Promise<EventImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  try {
    const full = fit(bitmap, IMAGE_SIZES.full.w, IMAGE_SIZES.full.h, LIMITS.full)
    const thumb = fit(bitmap, IMAGE_SIZES.thumb.w, IMAGE_SIZES.thumb.h, LIMITS.thumb)
    if (!full || !thumb) throw new Error("La imagen es demasiado pesada. Prueba con otra")
    return { imageDataUrl: full, imageThumbDataUrl: thumb }
  } finally {
    bitmap.close()
  }
}
