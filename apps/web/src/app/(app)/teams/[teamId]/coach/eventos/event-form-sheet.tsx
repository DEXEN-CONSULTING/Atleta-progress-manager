"use client"

// Crear o editar un evento: una hoja lateral (reglas-ui §3.2) con nombre, fechas (uno o varios días, sin hora),
// descripción opcional, visibilidad, etiquetas (deporte y combinaciones + libres) e imagen opcional.

import { Button, Sheet, useUnsavedGuard } from "@/components/coach-ui"
import { DisciplineIcon } from "@/components/discipline-icon"
import { imageFileError, processEventImage } from "@/lib/event-image"
import {
  describeEventError, isPresetTag, MAX_TAGS, normalizeTags, TAG_PRESETS, tagLabel, toggleTag, VISIBILITIES,
  type EventVisibility,
} from "@/lib/events"
import { trpc } from "@/lib/trpc/client"
import { ImageIcon, PlusIcon, XIcon } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { athleteChoices } from "../temporada/plantilla-logic"
import { EventCover } from "./event-cover"
import type { EventDetail } from "./types"

type Props = { teamId: string; today: string; event?: EventDetail; onClose: () => void; onSaved: (eventId: string) => void }

export function EventFormSheet({ teamId, today, event, onClose, onSaved }: Props) {
  const utils = trpc.useUtils()
  const membersQ = trpc.teams.members.useQuery({ teamId })
  const athletes = useMemo(() => athleteChoices(membersQ.data ?? []), [membersQ.data])
  const create = trpc.globalEvents.create.useMutation()
  const update = trpc.globalEvents.update.useMutation()

  const [name, setName] = useState(event?.name ?? "")
  const [start, setStart] = useState(event?.startDate ?? today)
  const [end, setEnd] = useState(event?.endDate ?? today)
  const [description, setDescription] = useState(event?.description ?? "")
  const [visibility, setVisibility] = useState<EventVisibility>(event?.visibility ?? "public")
  const [athleteId, setAthleteId] = useState(event?.athleteId ?? "")
  const [tags, setTags] = useState<string[]>(event?.tags ?? [])
  const [custom, setCustom] = useState("")
  // `undefined` = sin cambios respecto de lo guardado; `null` = quitarla
  const [image, setImage] = useState<{ imageDataUrl: string; imageThumbDataUrl: string } | null | undefined>(undefined)
  const [imageBusy, setImageBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const shownImage = image === undefined ? event?.imageDataUrl ?? null : image?.imageDataUrl ?? null
  const chosenAthlete = athleteId || (visibility === "athlete" ? athletes[0]?.userId ?? "" : "")
  const valid = name.trim().length > 0 && !!start && !!end && end >= start && (visibility !== "athlete" || !!chosenAthlete) && !imageBusy
  const customTags = tags.filter((t) => !isPresetTag(t))

  const dirty = event
    ? name !== event.name || start !== event.startDate || end !== event.endDate || description !== (event.description ?? "") || visibility !== event.visibility
      || (visibility === "athlete" && chosenAthlete !== event.athleteId) || tags.join("\n") !== event.tags.join("\n") || image !== undefined
    : name.trim().length > 0 || description.trim().length > 0 || tags.length > 0 || image !== undefined

  const pending = create.isPending || update.isPending
  const save = async (): Promise<boolean> => {
    if (!valid) return false
    setError(null)
    const body = {
      teamId, name: name.trim(), description: description.trim() || null, startDate: start, endDate: end, visibility,
      athleteId: visibility === "athlete" ? chosenAthlete : null, tags,
    }
    try {
      let id: string
      if (event) {
        const res = await update.mutateAsync({
          ...body, eventId: event.id,
          ...(image === undefined ? {} : image === null ? { imageDataUrl: null, imageThumbDataUrl: null } : image),
        })
        id = res.id
      } else {
        const res = await create.mutateAsync({ ...body, ...(image ?? {}) })
        id = res.id
      }
      await Promise.all([utils.globalEvents.list.invalidate(), utils.globalEvents.get.invalidate(), utils.globalEvents.teamRange.invalidate()])
      onSaved(id)
      return true
    } catch (e) {
      setError(describeEventError(e))
      return false
    }
  }
  const { guard, node: guardNode } = useUnsavedGuard(dirty, { label: name.trim() || "el evento", onSave: save, canSave: valid })

  const onStart = (v: string) => { setStart(v); if (!end || end < v) setEnd(v) }
  const addCustom = () => {
    const next = normalizeTags([...tags, custom])
    setCustom("")
    if (next.length <= MAX_TAGS) setTags(next)
  }
  const onFile = async (file: File | undefined) => {
    if (!file) return
    const bad = imageFileError(file)
    if (bad) { setError(bad); return }
    setError(null)
    setImageBusy(true)
    try { setImage(await processEventImage(file)) }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo procesar la imagen") }
    finally { setImageBusy(false); if (fileRef.current) fileRef.current.value = "" }
  }

  return (
    <Sheet
      title={event ? "Editar evento" : "Nuevo evento"} width={520} onClose={() => guard(onClose)}
      footer={
        <>
          {error && <p className="ev-err" role="alert">{error}</p>}
          <div className="ev-foot-row">
            <Button variant="secondary" onClick={() => guard(onClose)}>Cancelar</Button>
            <Button disabled={!valid || pending} onClick={() => void save()}>{pending ? "Guardando…" : event ? "Guardar cambios" : "Crear evento"}</Button>
          </div>
        </>
      }
    >
      {guardNode}
      <div className="ev-field">
        <label className="ev-lbl" htmlFor="ev-name">Nombre</label>
        <input id="ev-name" className="ev-input" value={name} maxLength={120} placeholder="Ej. Triatlón de Mazatlán" onChange={(e) => setName(e.target.value)} autoFocus={!event} />
      </div>

      <div className="ev-row">
        <div className="ev-field">
          <label className="ev-lbl" htmlFor="ev-start">Inicio</label>
          <input id="ev-start" type="date" className="ev-input" value={start} onChange={(e) => onStart(e.target.value)} />
        </div>
        <div className="ev-field">
          <label className="ev-lbl" htmlFor="ev-end">Fin</label>
          <input id="ev-end" type="date" className="ev-input" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      <p className="ev-hint">Para un solo día deja el mismo día en inicio y fin. Los eventos no llevan hora.</p>
      {end < start && <p className="ev-err" role="alert">El evento no puede terminar antes de empezar.</p>}

      <div className="ev-field">
        <label className="ev-lbl" htmlFor="ev-desc">Descripción <span className="ev-opt">(opcional)</span></label>
        <textarea id="ev-desc" className="ev-input ev-textarea" rows={4} maxLength={2000} value={description} placeholder="Sede, distancias, qué llevar, a quién va dirigido…" onChange={(e) => setDescription(e.target.value)} />
      </div>

      <fieldset className="ev-field ev-fieldset">
        <legend className="ev-lbl">¿Quién lo ve?</legend>
        <div className="ev-seg" role="radiogroup" aria-label="Visibilidad">
          {VISIBILITIES.map((v) => (
            <button key={v.key} type="button" role="radio" aria-checked={visibility === v.key} onClick={() => setVisibility(v.key)}>{v.label}</button>
          ))}
        </div>
        <p className="ev-hint">{VISIBILITIES.find((v) => v.key === visibility)?.hint}</p>
        {visibility === "athlete" && (
          <div className="ev-field">
            <label className="ev-lbl" htmlFor="ev-athlete">Atleta</label>
            <select id="ev-athlete" className="ev-input" value={chosenAthlete} onChange={(e) => setAthleteId(e.target.value)} disabled={membersQ.isLoading}>
              {athletes.map((a) => <option key={a.userId} value={a.userId}>{a.name}</option>)}
            </select>
            {!membersQ.isLoading && athletes.length === 0 && <p className="ev-err" role="alert">Aún no hay atletas en el equipo.</p>}
          </div>
        )}
      </fieldset>

      <fieldset className="ev-field ev-fieldset">
        <legend className="ev-lbl">Etiquetas <span className="ev-opt">({tags.length}/{MAX_TAGS})</span></legend>
        <div className="ev-chips" role="group" aria-label="Deporte">
          {TAG_PRESETS.map((p) => (
            <button key={p.key} type="button" className="ev-chip" aria-pressed={tags.includes(p.key)} onClick={() => setTags(toggleTag(tags, p.key))}>
              <span className="ev-chip-icons" aria-hidden>{p.sports.map((s) => <DisciplineIcon key={s} d={s} size={16} />)}</span>{p.label}
            </button>
          ))}
        </div>
        <div className="ev-custom">
          <input
            className="ev-input" value={custom} maxLength={30} placeholder="Otra etiqueta" aria-label="Otra etiqueta"
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addCustom() } }}
          />
          <Button variant="secondary" disabled={!custom.trim() || tags.length >= MAX_TAGS} onClick={addCustom}><PlusIcon aria-hidden />Agregar</Button>
        </div>
        {customTags.length > 0 && (
          <ul className="ev-chips" aria-label="Etiquetas propias">
            {customTags.map((t) => (
              <li key={t}>
                <button type="button" className="ev-chip ev-chip-custom" onClick={() => setTags(tags.filter((x) => x !== t))} aria-label={`Quitar la etiqueta ${tagLabel(t)}`}>{t}<XIcon aria-hidden /></button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <div className="ev-field">
        <span className="ev-lbl" id="ev-img-lbl">Imagen <span className="ev-opt">(opcional)</span></span>
        <div className="ev-img" aria-labelledby="ev-img-lbl">
          <EventCover tags={tags} image={shownImage} className="ev-img-preview" />
          <div className="ev-img-actions">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
            <Button variant="secondary" disabled={imageBusy} onClick={() => fileRef.current?.click()}><ImageIcon aria-hidden />{imageBusy ? "Procesando…" : shownImage ? "Cambiar imagen" : "Subir imagen"}</Button>
            {shownImage && <Button variant="ghost" onClick={() => setImage(null)}>Quitar</Button>}
          </div>
          <p className="ev-hint">Sin imagen se muestra el deporte de las etiquetas. Se recorta en 16:9.</p>
        </div>
      </div>
    </Sheet>
  )
}
