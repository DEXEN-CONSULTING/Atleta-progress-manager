// Estado plegado/abierto del catálogo del editor (docs/diseno/editor-entrenamientos.md §2.0.2). Se guarda en
// `localStorage` (`atleta:editor-catalog` = `open` | `closed`), compartido por las cuatro disciplinas y ambos modos;
// por defecto abierto. Lógica pura y un pequeño almacén externo para `useSyncExternalStore` (se lee antes del
// primer pintado del editor, sin parpadeo). Probado en test/workout-editor-logic.test.ts.

export type CatalogState = "open" | "closed"
export const CATALOG_KEY = "atleta:editor-catalog"
export const CATALOG_DEFAULT: CatalogState = "open"

type StorageLike = Pick<Storage, "getItem" | "setItem">

/** Valor guardado → estado; cualquier cosa rara vuelve al valor por defecto (abierto). */
export function parseCatalogState(raw: string | null | undefined): CatalogState {
  return raw === "closed" ? "closed" : raw === "open" ? "open" : CATALOG_DEFAULT
}

export function readCatalogState(storage?: StorageLike | null): CatalogState {
  try {
    const s = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
    return parseCatalogState(s?.getItem(CATALOG_KEY))
  } catch { return CATALOG_DEFAULT }
}

export function writeCatalogState(state: CatalogState, storage?: StorageLike | null): void {
  try {
    const s = storage ?? (typeof window !== "undefined" ? window.localStorage : null)
    s?.setItem(CATALOG_KEY, state)
  } catch { /* modo privado o cuota: el estado dura la visita */ }
}

export const toggledCatalogState = (s: CatalogState): CatalogState => (s === "open" ? "closed" : "open")

// ── Almacén externo (useSyncExternalStore) ──
let current: CatalogState | null = null
const listeners = new Set<() => void>()

export function getCatalogSnapshot(): CatalogState {
  if (current === null) current = readCatalogState()
  return current
}
export const getCatalogServerSnapshot = (): CatalogState => CATALOG_DEFAULT

export function setCatalogState(next: CatalogState): void {
  current = next
  writeCatalogState(next)
  listeners.forEach((l) => l())
}

export function subscribeCatalog(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key !== CATALOG_KEY) return
    current = parseCatalogState(e.newValue)
    listener()
  }
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage)
  return () => { listeners.delete(listener); if (typeof window !== "undefined") window.removeEventListener("storage", onStorage) }
}

/** Solo para pruebas: olvida el valor en memoria. */
export function resetCatalogStore(): void { current = null }
