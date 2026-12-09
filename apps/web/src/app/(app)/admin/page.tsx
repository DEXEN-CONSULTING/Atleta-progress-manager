import { Suspense } from "react"
import { AdminView } from "./admin-view"

// useSearchParams (la sección activa vive en `?tab=`) exige Suspense
export default function AdminPage() {
  return (
    <Suspense fallback={null}>
      <AdminView />
    </Suspense>
  )
}
