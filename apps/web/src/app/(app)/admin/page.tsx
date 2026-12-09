import { redirect } from "next/navigation"

// /admin no tiene vista propia: cada sección (Solicitudes, Usuarios, Equipos) es una lista aparte
export default function AdminIndex() {
  redirect("/admin/solicitudes")
}
