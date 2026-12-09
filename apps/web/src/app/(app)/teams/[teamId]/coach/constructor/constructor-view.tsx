"use client"

// Constructor de planes (reglas-ui §9): encabezado de detalle, gráfica de carga diaria con pestañas de semana
// (mesociclo) o L–D (plantilla de semana), tarjeta de la semana, resumen y la hoja de sesión superpuesta.
// Modelo de guardado: AUTOGUARDADO (§5.1) — cada cambio de estructura va al instante a `plans.update`
// (concurrencia optimista con `updatedAt`, en cola para no pisarse). La hoja de sesión usa guardado explícito.
// Acciones destructivas: ConfirmDialog (N1) → ejecutar → aviso con Deshacer (reaplica el estado previo).

import { Button, Card, MenuButton, PopoverButton, Reveal, Skeleton, toast, useConfirm, useUnsavedGuard, type MenuEntry, type SaveState } from "@/components/coach-ui"
import { useFeature } from "@/lib/features"
import { trpc } from "@/lib/trpc/client"
import { DEFAULT_ZONE_COUNT, emptyTemplateAttributes, type LoadModel, type TemplateAttributes } from "@atleta/endurance"
import {
  ArrowLeftIcon, ArrowRightIcon, ChevronDownIcon, CopyIcon, EraserIcon, InfoIcon, LayersIcon, LibraryIcon, MoveIcon, PencilIcon,
  PlusIcon, SaveIcon, SlidersHorizontalIcon, Trash2Icon, UsersIcon, ActivityIcon,
} from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import "./constructor.css"
import { AplicarDialog } from "../aplicar/aplicar-dialog"
import { libraryUrl } from "../biblioteca/last-url"
import { DayLabels, LoadCurve, WeekTabs } from "./load-chart"
import { PlanHeader, PropertiesDialog, UsageDialog, type HeaderPlan } from "./plan-header"
import { SessionSheet, type SheetState } from "./session-sheet"
import { WeekCard, WeekSummary } from "./week-card"
import {
  MAX_WEEKS, addWorkoutInput, canAddWeek, clearWeekInput, dayPoints, dayPhrase, deleteWeekInput, describeError, fillWeekInput, findWorkout,
  insertWeekInput, isEmptyPlan, loadUnit, moveWorkoutInput, removeWorkoutInput, restoreInput, sessionCount, swapWeeksInput, weekFocusInput,
  weekOf, weekStats, weekTemplateInput, weeksLabel, workoutsOfDay, type Phase, type PlanWeek, type PlanWorkout,
} from "./logic"

type UpdateInput = Parameters<ReturnType<typeof trpc.plans.update.useMutation>["mutateAsync"]>[0]
type Patch = Omit<UpdateInput, "planId" | "expectedUpdatedAt">

/** Escritorio ≥ 1024 px: en móvil el constructor es solo de consulta (§9.9). */
function useIsDesktop() {
  const [desk, setDesk] = useState(true)
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)")
    const on = () => setDesk(mq.matches)
    on()
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return desk
}

/** Cambia ?semana= sin entrada de historial y sin perder el estado de capas (`__sheet`). */
function replaceWeekParam(week: number) {
  const url = new URL(location.href)
  if (week <= 1) url.searchParams.delete("semana")
  else url.searchParams.set("semana", String(week))
  const { __NA: _a, __PRIVATE_NEXTJS_INTERNALS_TREE: _t, ...rest } = (history.state ?? {}) as Record<string, unknown>
  history.replaceState(rest, "", url.pathname + url.search + url.hash)
}

export function ConstructorView({ teamId, planId }: { teamId: string; planId: string }) {
  const endurance = useFeature("endurance")
  const router = useRouter()
  const sp = useSearchParams()
  const utils = trpc.useUtils()
  const planQ = trpc.plans.get.useQuery({ planId }, { retry: false })
  const modelQ = trpc.loadModel.get.useQuery({ teamId }, { enabled: endurance, retry: false })
  const teamsQ = trpc.teams.list.useQuery()
  const usageQ = trpc.plans.usage.useQuery({ planId }, { retry: false })
  const update = trpc.plans.update.useMutation()
  const publish = trpc.plans.publish.useMutation()
  const unpublish = trpc.plans.unpublish.useMutation()
  const duplicate = trpc.plans.duplicate.useMutation()
  const createPlan = trpc.plans.create.useMutation()
  const desktop = useIsDesktop()
  const { confirm, node: confirmNode } = useConfirm()

  const [week, setWeekState] = useState(() => Math.min(MAX_WEEKS, Math.max(1, Number(sp.get("semana")) || 1)))
  const [sheet, setSheet] = useState<SheetState>(null)
  const [dialog, setDialog] = useState<"apply" | "props" | "usage" | null>(null)
  const [save, setSave] = useState<SaveState>("idle")
  const [conflict, setConflict] = useState(false)
  const failed = useRef<Patch | null>(null)
  const stamp = useRef<string | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const titleRef = useRef<HTMLInputElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  // Plan recién creado (?nuevo=1 o "Nuevo …" sin sesiones): el título llega con el texto seleccionado
  const [fromNew] = useState(() => sp.get("nuevo") === "1")

  const plan = planQ.data
  useEffect(() => { if (plan) stamp.current = plan.updatedAt }, [plan?.updatedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const model = (modelQ.data?.model ?? null) as LoadModel | null
  const zoneCount = model?.zoneCount ?? DEFAULT_ZONE_COUNT
  const schedule = useMemo(() => (plan?.schedule ?? []) as unknown as PlanWeek[], [plan])
  const weeks = plan?.weeks ?? 0
  const isMeso = (plan?.kind ?? "meso") === "meso"
  const unit = loadUnit(model)
  const teamName = teamsQ.data?.find((t) => t.team.id === teamId)?.team.name ?? "Tu equipo"
  const kindWord = isMeso ? "mesociclo" : "plantilla"
  const usageCount = usageQ.data?.totalAthletes ?? 0
  const editable = desktop

  const setWeek = (n: number) => { setWeekState(n); replaceWeekParam(n) }
  useEffect(() => { if (weeks > 0 && week > weeks) setWeek(weeks) }, [weeks, week]) // eslint-disable-line react-hooks/exhaustive-deps

  const points = useMemo(() => dayPoints(schedule, weeks, model), [schedule, weeks, model])
  const stats = useMemo(() => Array.from({ length: weeks }, (_, i) => weekStats(weekOf(schedule, i + 1), i + 1, model)), [schedule, weeks, model])
  const current = weekOf(schedule, week)
  const empty = isEmptyPlan(schedule)

  // Guardar = una llamada a plans.update en cola (cada una con el updatedAt de la anterior)
  const apply = (patch: Patch): Promise<{ updatedAt: string } | null> => {
    const run = async () => {
      setSave("saving")
      setConflict(false)
      try {
        const res = await update.mutateAsync({ planId, expectedUpdatedAt: stamp.current ?? plan!.updatedAt, ...patch } as UpdateInput)
        stamp.current = res.updatedAt
        failed.current = null
        setSave("saved")
        await utils.plans.get.invalidate({ planId })
        void utils.plans.library.invalidate({ teamId })
        return res
      } catch (e) {
        const d = describeError(e)
        failed.current = patch
        setSave("error")
        if (d.code === "CONFLICT") setConflict(true)
        else toast(d.message, { tone: "error" })
        return null
      }
    }
    const next = queue.current.then(run, run)
    queue.current = next
    return next
  }
  const retry = () => { if (failed.current) void apply(failed.current) }

  // Con un guardado en curso, salir de la vista pide confirmación (autoguardado: no hay borrador)
  const pageGuard = useUnsavedGuard(update.isPending, { label: plan?.name })

  /** Ejecuta un cambio y ofrece Deshacer (reaplica el estado previo). */
  const applyWithUndo = async (patch: Patch, text: string) => {
    const snapshot = { schedule, weeks }
    if (!(await apply(patch))) return false
    const back = restoreInput(snapshot)
    toast(text, back ? { action: { label: "Deshacer", onClick: () => void apply(back) } } : {})
    return true
  }

  const blockedRewrite = () => toast("Este plan tiene sesiones sin acceso o borradas: quítalas antes de reordenar semanas.", { tone: "error" })

  // ── Semanas ──
  const addWeek = async (source: PlanWeek | null, at = weeks + 1, text?: string) => {
    const input = insertWeekInput(schedule, weeks, at, source)
    if (!input) return blockedRewrite()
    if (await applyWithUndo(input, text ?? `Semana ${at} agregada`)) setWeek(at)
  }
  const moveWeek = async (from: number, to: number) => {
    const input = swapWeeksInput(schedule, weeks, from, to)
    if (!input) return blockedRewrite()
    if (await applyWithUndo(input, `Semana ${from} movida a la posición ${to}`)) setWeek(to)
  }
  const askClearWeek = async (n: number) => {
    const k = sessionCount(weekOf(schedule, n))
    const label = isMeso ? `la semana ${n}` : "la semana"
    if (!(await confirm({
      title: `¿Vaciar ${label}?`,
      body: `Se quitarán sus ${k} ${k === 1 ? "sesión" : "sesiones"}. La semana se conserva con su enfoque.`,
      confirmLabel: "Vaciar semana",
    }))) return
    await applyWithUndo(clearWeekInput(weekOf(schedule, n)), isMeso ? `Semana ${n} vaciada` : "Semana vaciada")
  }
  const askDeleteWeek = async (n: number) => {
    const input = deleteWeekInput(schedule, weeks, n)
    if (!input) return blockedRewrite()
    const k = sessionCount(weekOf(schedule, n))
    const shift = n < weeks ? (n + 1 === weeks ? ` La semana ${weeks} pasa a ser la ${n}.` : ` Las semanas ${n + 1}–${weeks} pasan a ser ${n}–${weeks - 1}.`) : ""
    if (!(await confirm({
      title: `¿Eliminar la semana ${n}?`,
      body: `Se quitarán sus ${k} ${k === 1 ? "sesión" : "sesiones"} del plan.${shift}`,
      note: "Los entrenamientos siguen en tu biblioteca. Lo ya aplicado a atletas no cambia.",
      confirmLabel: "Eliminar semana",
    }))) return
    if (await applyWithUndo(input, `Semana ${n} eliminada`)) setWeek(Math.min(n, weeks - 1))
  }
  const saveAsTemplate = async (n: number) => {
    const w = weekOf(schedule, n)
    const input = w && weekTemplateInput(teamId, `${plan!.name} · Semana ${n}`, w)
    if (!input) return blockedRewrite()
    try {
      const res = await createPlan.mutateAsync(input)
      void utils.plans.library.invalidate({ teamId })
      toast(`Semana ${n} guardada en Biblioteca › Planes › Semana`, { action: { label: "Abrir", onClick: () => router.push(`/teams/${teamId}/coach/constructor/${res.planId}`) } })
    } catch (e) {
      toast(describeError(e).message, { tone: "error" })
    }
  }
  const openWeekLibrary = (n: number) => {
    const fill = sessionCount(weekOf(schedule, n)) === 0
    if (!isMeso && !fill) return
    if (!fill && !canAddWeek(weeks)) return toast(`Un mesociclo tiene como máximo ${MAX_WEEKS} semanas.`, { tone: "error" })
    setSheet({ mode: "weeks", target: fill ? n : n + 1, fill })
  }
  const pickWeekTemplate = async (templateId: string, target: { target: number; fill: boolean }) => {
    try {
      const tpl = await utils.plans.get.fetch({ planId: templateId })
      const src = (tpl.schedule as unknown as PlanWeek[])[0]
      if (!src) return false
      if (target.fill) {
        const input = fillWeekInput(target.target, weekOf(schedule, target.target), src)
        if (!input) { blockedRewrite(); return false }
        const ok = await applyWithUndo(input, `«${tpl.name}» usada en la semana ${target.target}`)
        if (ok) setWeek(target.target)
        return ok
      }
      const input = insertWeekInput(schedule, weeks, target.target, src)
      if (!input) { blockedRewrite(); return false }
      const ok = await applyWithUndo(input, `«${tpl.name}» insertada como semana ${target.target}`)
      if (ok) setWeek(target.target)
      return ok
    } catch (e) {
      toast(describeError(e).message, { tone: "error" })
      return false
    }
  }

  const weekMenu = (n: number): MenuEntry[] => {
    const k = sessionCount(weekOf(schedule, n))
    const full = !canAddWeek(weeks)
    if (!isMeso) {
      return [
        k === 0 && { label: "Insertar desde la biblioteca…", icon: <LibraryIcon />, onSelect: () => openWeekLibrary(n) },
        k === 0 && "sep",
        { label: "Vaciar semana", icon: <EraserIcon />, danger: true, disabled: k === 0, onSelect: () => void askClearWeek(n) },
      ]
    }
    return [
      { header: `Semana ${n}` },
      { label: "Duplicar semana", icon: <CopyIcon />, disabled: full, onSelect: () => void addWeek(weekOf(schedule, n) ?? null, n + 1, `Semana ${n} duplicada`) },
      { label: "Insertar semana vacía después", icon: <PlusIcon />, disabled: full, onSelect: () => void addWeek(null, n + 1) },
      { label: "Mover a la izquierda", icon: <ArrowLeftIcon />, disabled: n === 1, onSelect: () => void moveWeek(n, n - 1) },
      { label: "Mover a la derecha", icon: <ArrowRightIcon />, disabled: n === weeks, onSelect: () => void moveWeek(n, n + 1) },
      "sep",
      { label: "Guardar como plantilla de semana", icon: <SaveIcon />, disabled: k === 0, onSelect: () => void saveAsTemplate(n) },
      { label: "Insertar desde la biblioteca…", icon: <LibraryIcon />, disabled: k > 0 && full, onSelect: () => openWeekLibrary(n) },
      "sep",
      { label: "Vaciar semana", icon: <EraserIcon />, danger: true, disabled: k === 0, onSelect: () => void askClearWeek(n) },
      { label: "Eliminar semana", icon: <Trash2Icon />, danger: true, disabled: weeks <= 1, onSelect: () => void askDeleteWeek(n) },
    ]
  }

  // ── Sesiones ──
  const addRoutine = async (wk: number, weekday: number, routineId: string): Promise<string | null> => {
    if (!(await apply(addWorkoutInput(wk, weekday, routineId)))) return null
    const fresh = await utils.plans.get.fetch({ planId })
    const day = (fresh.schedule as unknown as PlanWeek[]).find((w) => w.week === wk)
    return workoutsOfDay(day, weekday).filter((s) => s.routineId === routineId).pop()?.workoutId ?? null
  }
  const moveSession = async (workoutId: string, to: { week: number; weekday: number }): Promise<string | null> => {
    const found = findWorkout(schedule, workoutId)
    const input = found && moveWorkoutInput(found, to)
    if (!found || !input) return null
    const res = await apply(input)
    if (!res) return null
    const fresh = await utils.plans.get.fetch({ planId })
    const day = (fresh.schedule as unknown as PlanWeek[]).find((w) => w.week === to.week)
    const moved = workoutsOfDay(day, to.weekday).filter((s) => s.routineId === found.workout.routineId).pop()
    const back = moved ? moveWorkoutInput({ week: to.week, weekday: to.weekday, workout: moved }, { week: found.week, weekday: found.weekday }) : null
    toast(`«${found.workout.routineName ?? "Sesión"}» movida al ${dayPhrase(to.weekday)}${isMeso && to.week !== found.week ? ` de la semana ${to.week}` : ""}`,
      back ? { action: { label: "Deshacer", onClick: () => void apply(back) } } : {})
    if (isMeso && to.week !== week) setWeek(to.week)
    return moved?.workoutId ?? null
  }
  const askRemoveSession = async (workoutId: string): Promise<boolean> => {
    const found = findWorkout(schedule, workoutId)
    if (!found) return false
    const name = found.workout.routineName ?? "Sesión"
    if (!(await confirm({
      title: `¿Quitar «${name}» del ${dayPhrase(found.weekday)}?`,
      body: `Se quita solo de ${isMeso ? `la semana ${found.week}` : "esta semana"}. El entrenamiento sigue en tu biblioteca y lo ya aplicado a atletas no cambia.`,
      confirmLabel: "Quitar sesión",
    }))) return false
    if (!(await apply(removeWorkoutInput(workoutId)))) return false
    const routineId = found.workout.routineId
    const notes = found.workout.notes?.trim()
    toast(`«${name}» quitada del ${dayPhrase(found.weekday)}`, routineId ? {
      action: { label: "Deshacer", onClick: () => void apply({ addWorkouts: [{ week: found.week, weekday: found.weekday, routineId, ...(notes ? { notes: notes.slice(0, 300) } : {}) }] }) },
    } : {})
    return true
  }
  const sessionMenu = (weekday: number, w: PlanWorkout): MenuEntry[] => [
    { label: "Editar", icon: <PencilIcon />, onSelect: () => setSheet({ mode: "edit", workoutId: w.workoutId }) },
    { label: "Duplicar en el mismo día", icon: <CopyIcon />, disabled: !w.routineId, onSelect: () => void (async () => {
      const snapshot = { schedule, weeks }
      if (!w.routineId || !(await apply(addWorkoutInput(week, weekday, w.routineId)))) return
      const back = restoreInput(snapshot)
      toast("Sesión duplicada", back ? { action: { label: "Deshacer", onClick: () => void apply(back) } } : {})
    })() },
    { label: "Mover…", icon: <MoveIcon />, onSelect: () => setSheet({ mode: "edit", workoutId: w.workoutId }) },
    "sep",
    { label: "Quitar del plan", icon: <Trash2Icon />, danger: true, onSelect: () => void askRemoveSession(w.workoutId) },
  ]

  // ── Plan ──
  const doDuplicate = async () => {
    try {
      const res = await duplicate.mutateAsync({ planId })
      void utils.plans.library.invalidate({ teamId })
      toast(`Copia creada: «${res.name}»`, { action: { label: "Abrir", onClick: () => router.push(`/teams/${teamId}/coach/constructor/${res.planId}`) } })
    } catch (e) { toast(describeError(e).message, { tone: "error" }) }
  }
  const togglePublish = async () => {
    const team = plan?.visibility === "team"
    try {
      await (team ? unpublish : publish).mutateAsync({ planId })
      await utils.plans.get.invalidate({ planId })
      void utils.plans.library.invalidate({ teamId })
      toast(team ? "Ahora es personal" : "Publicado: los coaches del equipo pueden usarlo")
    } catch (e) { toast(describeError(e).message, { tone: "error" }) }
  }
  const askConvert = async () => {
    if (!(await confirm({
      title: "¿Convertir en mesociclo?",
      body: "Las plantillas de semana tienen una sola semana. Para agregar más, este plan pasa a ser un mesociclo.",
      note: "Si quieres conservar la plantilla, duplícala antes.",
      confirmLabel: "Convertir y agregar semana",
      tone: "primary",
    }))) return
    if (await apply({ kind: "meso", weeks: weeks + 1 })) { toast("Ahora es un mesociclo"); setWeek(weeks + 1) }
  }
  const askDeletePlan = async () => {
    const k = schedule.reduce((a, w) => a + sessionCount(w), 0)
    const name = plan!.name
    const prevStatus = plan!.status
    if (!(await confirm({
      title: `¿Eliminar «${name}»?`,
      body: `Se quitará de la biblioteca con ${isMeso ? `sus ${weeksLabel(weeks)} y ` : "sus "}${k} ${k === 1 ? "sesión" : "sesiones"}.`,
      warning: usageCount > 0 ? <><b>{usageCount} {usageCount === 1 ? "atleta lo tiene" : "atletas lo tienen"}</b> aplicado. Sus sesiones programadas <b>no</b> cambian ni se borran.</> : undefined,
      note: "Los entrenamientos que usa siguen en tu biblioteca.",
      confirmLabel: isMeso ? "Eliminar mesociclo" : "Eliminar plantilla",
    }))) return
    const res = await apply({ status: "archived" })
    if (!res) return
    const client = utils.client
    const invalidate = () => { void utils.plans.library.invalidate({ teamId }); void utils.plans.get.invalidate({ planId }) }
    invalidate()
    router.push(libraryUrl(teamId, "planes"))
    toast(`Eliminado: «${name}»`, {
      action: {
        label: "Deshacer",
        onClick: () => void client.plans.update.mutate({ planId, expectedUpdatedAt: res.updatedAt, status: prevStatus === "archived" ? "draft" : prevStatus })
          .then(() => { invalidate(); toast(`«${name}» restaurado`) }, (e) => toast(describeError(e).message, { tone: "error" })),
      },
    })
  }

  // ── Estados de carga y error (§9.9) ──
  if (planQ.isLoading) return <ConstructorSkeleton />
  if (planQ.isError || !plan) {
    const e = describeError(planQ.error)
    const denied = e.code === "NOT_FOUND" || e.code === "FORBIDDEN"
    return (
      <div className="cons-state" role="alert">
        <p>{denied ? e.message : "No se pudo cargar el plan."}</p>
        <div className="cons-row">
          {!denied && <Button variant="secondary" onClick={() => void planQ.refetch()}>Reintentar</Button>}
          <Button variant="secondary" href={libraryUrl(teamId, "planes")}>Volver a Planes</Button>
        </div>
      </div>
    )
  }

  const autoSelect = editable && (fromNew || (empty && /^Nuev[oa] /.test(plan.name)))
  const header: HeaderPlan = { name: plan.name, kind: plan.kind, weeks, phase: (plan.phase ?? null) as Phase | null, visibility: plan.visibility }
  const busy = update.isPending
  const headerMenu: MenuEntry[] = [
    { label: "Aplicar a atletas", icon: <UsersIcon />, onSelect: () => setDialog("apply") },
    editable && { label: "Renombrar", icon: <PencilIcon />, onSelect: () => { titleRef.current?.focus(); titleRef.current?.select() } },
    { label: `Duplicar ${kindWord}`, icon: <CopyIcon />, onSelect: () => void doDuplicate() },
    { label: plan.visibility === "team" ? "Dejar de publicar" : "Publicar al equipo", icon: <UsersIcon />, hint: plan.visibility === "team" ? "Equipo" : "Personal", onSelect: () => void togglePublish() },
    editable && { label: "Propiedades…", icon: <SlidersHorizontalIcon />, onSelect: () => setDialog("props") },
    usageCount > 0 && { label: `Aplicado a ${usageCount} ${usageCount === 1 ? "atleta" : "atletas"}`, icon: <ActivityIcon />, onSelect: () => setDialog("usage") },
    editable && !isMeso && { label: "Convertir en mesociclo", icon: <LayersIcon />, onSelect: () => void askConvert() },
    editable && "sep",
    editable && { label: `Eliminar ${kindWord}`, icon: <Trash2Icon />, danger: true, onSelect: () => void askDeletePlan() },
  ]
  const plusWeek: MenuEntry[] = [
    { label: "Semana vacía", icon: <PlusIcon />, onSelect: () => void addWeek(null) },
    { label: `Copia de la semana ${week}`, icon: <CopyIcon />, onSelect: () => void addWeek(current ?? null, weeks + 1, `Semana ${week} copiada como semana ${weeks + 1}`) },
    { label: "Desde la biblioteca…", icon: <LibraryIcon />, onSelect: () => setSheet({ mode: "weeks", target: weeks + 1, fill: false }) },
  ]
  const withoutLoad = stats.reduce((a, s) => a + s.withoutLoad, 0)

  const closeSheet = () => {
    setSheet(null)
    // Si quien abrió la hoja ya no existe (se volvió a pintar), el foco vuelve al título de la semana
    setTimeout(() => { if (document.activeElement === document.body) headingRef.current?.focus() }, 260)
  }

  return (
    <div className="cons">
      {!desktop && <p className="cons-mobile-note" role="note">Edita desde escritorio: en el móvil el constructor es solo de consulta.</p>}

      <PlanHeader
        teamId={teamId} teamName={teamName} plan={header} save={save} onRetry={failed.current ? retry : undefined}
        titleRef={titleRef} autoSelect={autoSelect} editable={editable}
        onRename={(name) => void apply({ name })}
        onPhase={(phase) => void apply({ phase })}
        onApply={() => setDialog("apply")}
        menu={headerMenu}
      />

      {conflict && (
        <div className="cons-banner" role="alert">
          El plan cambió desde que lo abriste (otra pestaña o el conector).
          <Button variant="secondary" className="cu-btn-sm" onClick={() => { setConflict(false); setSave("idle"); failed.current = null; void planQ.refetch() }}>Recargar plan</Button>
        </div>
      )}

      <Reveal index={0}>
        <Card className="cons-card" aria-label="Carga diaria">
          <div className="cons-card-h">
            <h2 className="cons-h2">Carga diaria</h2>
            <span className="cons-legend">
              <span><i className="cons-lg-bar" aria-hidden />{unit === "eco" ? "ECO por día" : "Minutos por día"}</span>
              <span><i className="cons-lg-line" aria-hidden />media 7 días</span>
              {(unit !== "eco" || withoutLoad > 0) && (
                <PopoverButton label="Sobre la carga" className="cu-icon-btn cons-info" content={
                  <div className="cons-kind-info">
                    {unit !== "eco" && <p>Sin modelo de ECOs: se muestran minutos. Configúralo en Ajustes › Carga.</p>}
                    {withoutLoad > 0 && <p>{withoutLoad} {withoutLoad === 1 ? "sesión no suma" : "sesiones no suman"} carga (fuerza o sin pasos).</p>}
                  </div>
                }><InfoIcon aria-hidden /></PopoverButton>
              )}
            </span>
            <span className="cons-spacer" />
            {editable && isMeso && canAddWeek(weeks) && (
              <MenuButton label="Agregar semana" className="cu-btn cu-btn-secondary cu-btn-sm" items={plusWeek} disabled={busy}>
                <PlusIcon aria-hidden />Semana<ChevronDownIcon aria-hidden />
              </MenuButton>
            )}
          </div>
          <div className="cons-chart-scroll">
            <div className="cons-chart-in" style={{ minWidth: isMeso ? Math.max(weeks * 88, 0) : undefined }}>
              <LoadCurve points={points} week={week} weeks={weeks} unit={unit} onPick={setWeek} />
              {isMeso ? (
                <WeekTabs stats={stats} week={week} unit={unit} focus={(n) => weekOf(schedule, n)?.focus ?? null} onPick={setWeek} menuFor={editable ? weekMenu : null} />
              ) : <DayLabels />}
            </div>
          </div>
        </Card>
      </Reveal>

      <Reveal index={1}>
        <WeekCard
          week={week} weeks={weeks} isMeso={isMeso} current={current} stats={stats[week - 1]} unit={unit} model={model} empty={empty}
          editable={editable} headingRef={headingRef}
          onFocusSave={(f) => void apply(weekFocusInput(week, f))}
          onPrev={() => setWeek(Math.max(1, week - 1))} onNext={() => setWeek(Math.min(weeks, week + 1))}
          weekMenu={editable ? weekMenu(week) : null}
          sessionMenu={sessionMenu}
          onOpenSession={(id) => setSheet({ mode: "edit", workoutId: id })}
          onAdd={(weekday) => setSheet({ mode: "add", week, weekday })}
          onInsertFromLibrary={() => openWeekLibrary(week)}
        />
      </Reveal>

      <Reveal index={2}><WeekSummary stats={stats[week - 1]} zoneCount={zoneCount} /></Reveal>

      {sheet && (
        <SessionSheet
          teamId={teamId} planId={planId} state={sheet} onState={setSheet} onClose={closeSheet}
          schedule={schedule} weeks={weeks} isMeso={isMeso} model={model} zoneCount={zoneCount} readOnly={!editable} busy={busy}
          onPickRoutine={addRoutine} onMove={moveSession} onRemove={askRemoveSession}
          onPickWeek={(id) => sheet.mode === "weeks" ? pickWeekTemplate(id, sheet) : Promise.resolve(false)}
        />
      )}
      {dialog === "apply" && <AplicarDialog teamId={teamId} planId={planId} onClose={() => setDialog(null)} />}
      {dialog === "props" && (
        <PropertiesDialog initial={{ phase: (plan.phase ?? null) as Phase | null, level: plan.level ?? null, description: plan.description ?? null }}
          attributes={endurance ? (plan.attributes as TemplateAttributes | undefined) ?? emptyTemplateAttributes() : null} busy={busy}
          onClose={() => setDialog(null)}
          onSave={(v) => { setDialog(null); void apply(v).then((ok) => ok && toast("Propiedades guardadas")) }} />
      )}
      {dialog === "usage" && <UsageDialog planId={planId} onClose={() => setDialog(null)} />}
      {confirmNode}
      {pageGuard.node}
    </div>
  )
}

function ConstructorSkeleton() {
  return (
    <div className="cons" role="status" aria-busy="true" aria-label="Cargando plan">
      <div className="cons-skel-h">
        <Skeleton width={180} height={14} />
        <div className="cons-row"><Skeleton width={280} height={36} radius={8} /><Skeleton width={150} height={26} radius={999} /><Skeleton width={90} height={26} radius={999} /></div>
      </div>
      <Card className="cons-card">
        <Skeleton width={140} height={22} />
        <Skeleton height={150} radius={10} />
        <div className="cons-skel-tabs">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={64} radius={10} />)}</div>
      </Card>
      <Card className="cons-card">
        <Skeleton width={120} height={22} />
        <div className="cons-skel-days">{Array.from({ length: 7 }, (_, i) => <Skeleton key={i} height={220} radius={8} />)}</div>
      </Card>
    </div>
  )
}
