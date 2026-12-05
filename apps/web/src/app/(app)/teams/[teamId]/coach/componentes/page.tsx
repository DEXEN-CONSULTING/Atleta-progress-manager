"use client"

// Hoja de componentes del dashboard del coach (T0.2). Ruta interna, no enlazada desde el menú.
// Datos de ejemplo solo para ver cada componente y sus variantes.

import { FeatureGate } from "@/lib/features"
import { useCoachGuard } from "@/lib/use-coach-guard"
import { use, useState, type ReactNode } from "react"
import { ActivityIcon, GaugeIcon } from "lucide-react"
import { Button, Card, DateRangeField, FilterSelect, HeroNumber, KpiCard, KpiSkeleton, LineChart, Lollipops, Pill, PlannedDoneBars, Reveal, SegmentGauge, Skeleton, StatusMark, Table, Tabs, ZoneBar } from "@/components/coach-ui"
import type { BarDatum, LollipopDatum } from "@/components/coach-ui/logic"
import "../coach-ui.css"

export default function ComponentesPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = use(params)
  return (
    <FeatureGate feature="coach_dashboard" teamId={teamId}>
      <CoachOnly teamId={teamId} />
    </FeatureGate>
  )
}

function CoachOnly({ teamId }: { teamId: string }) {
  const isCoach = useCoachGuard(teamId)
  return isCoach ? <Sheet /> : null
}

const WEEKS: BarDatum[] = [
  { label: "S1", planned: 320, done: 300 },
  { label: "S2", planned: 400, done: 380 },
  { label: "S3", planned: 460, done: 410 },
  { label: "S4", planned: 240, done: 230 },
  { label: "S5", planned: 480, done: 250, current: true },
  { label: "S6", planned: 520, done: 0 },
]

const DAYS: LollipopDatum[] = [
  { label: "L", value: 80, done: true, discipline: "strength" },
  { label: "M", value: 140, done: true, discipline: "run" },
  { label: "X", value: 60, done: true, discipline: "swim" },
  { label: "J", value: 180, done: false, discipline: "bike" },
  { label: "V", value: 0, done: false, discipline: "run" },
  { label: "S", value: 220, done: false, discipline: "bike" },
  { label: "D", value: 100, done: false, discipline: "run" },
]

const LIMITS_8 = [
  { min: 0, max: 120 }, { min: 120, max: 160 }, { min: 160, max: 190 }, { min: 190, max: 220 },
  { min: 220, max: 250 }, { min: 250, max: 300 }, { min: 300, max: 420 }, { min: 420, max: 700 },
]

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="cu-sheet-h">{title}</h2>
      {children}
    </Card>
  )
}

function Sheet() {
  const [tab, setTab] = useState("semana")
  const [replay, setReplay] = useState(0)
  const [athlete, setAthlete] = useState<string | null>(null)
  const [range, setRange] = useState({ from: "2026-11-28", to: "2026-12-26" })
  return (
    <div className="coach-ui" style={{ minHeight: "100dvh", padding: "24px 16px 48px" }}>
      <p className="cu-eyebrow">Interno · coach_dashboard</p>
      <h1 className="cu-title">Hoja de componentes</h1>

      <div className="cu-row" style={{ marginTop: 8 }}>
        <Button variant="secondary" onClick={() => setReplay((n) => n + 1)}>Repetir animaciones</Button>
      </div>

      <div className="cu-sheet-grid" key={replay}>
        <Block title="Button">
          <div className="cu-row">
            <Button>Primario</Button>
            <Button variant="secondary">Secundario</Button>
            <Button variant="ghost">Ghost</Button>
            <Button disabled>Deshabilitado</Button>
            <Button href="#">Enlace</Button>
          </div>
        </Block>

        <Block title="Tabs">
          <Tabs label="Ejemplo" value={tab} onChange={setTab} items={[{ key: "semana", label: "Semana" }, { key: "mes", label: "Mes" }, { key: "temporada", label: "Temporada" }]} />
        </Block>

        <Block title="Pill (solo chips de filtro y estado)">
          <div className="cu-row">
            <Pill>Neutra</Pill>
            <Pill variant="active">Activa</Pill>
            <Pill variant="cta">Ver atleta</Pill>
            <Pill disabled>Deshabilitada</Pill>
            <Pill href="#">Enlace</Pill>
          </div>
        </Block>

        <Block title="FilterSelect y DateRangeField">
          <div className="cu-row">
            <FilterSelect label="Atleta" value={athlete} onChange={setAthlete} options={[{ value: "ana", label: "Ana" }, { value: "luis", label: "Luis" }, { value: "marta", label: "Marta" }]} />
            <DateRangeField from={range.from} to={range.to} onChange={setRange} />
          </div>
        </Block>

        <Block title="KpiCard">
          <div className="cu-row" style={{ alignItems: "stretch" }}>
            <KpiCard label="Cumplimiento" icon={ActivityIcon} value={87.6} unit="%" previous={83} delta={4.6} deltaUnit="pp" />
            <KpiCard label="Fatiga media" icon={GaugeIcon} value={6.5} decimals={1} previous={6} delta={0.5} goodWhen="down" />
            <KpiCard label="Carga hecha" value={0} previous={412} delta={0} />
            <KpiCard label="RPE medio" icon={GaugeIcon} value={null} emptyHint="Aparecerá cuando tus atletas registren una sesión." />
          </div>
        </Block>

        <Block title="SegmentGauge">
          <div className="cu-row" style={{ gap: 24 }}>
            <SegmentGauge value={78} label="Cumplimiento del equipo" />
            <SegmentGauge value={null} label="Sin datos" size={160} />
          </div>
        </Block>

        <Block title="Table">
          <Table label="Ejemplo">
            <thead><tr><th>Atleta</th><th>Cumplimiento</th><th>RPE</th></tr></thead>
            <tbody>
              {[["Ana", "92%", "6.5"], ["Luis", "74%", "7.0"], ["Marta", "58%", "5.5"]].map((r) => (
                <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>
              ))}
            </tbody>
          </Table>
        </Block>

        <Block title="Skeleton">
          <div className="cu-row" style={{ alignItems: "stretch" }}>
            <KpiSkeleton />
            <div style={{ display: "grid", gap: 8, width: 220 }}>
              <Skeleton height={14} width="60%" />
              <Skeleton height={40} />
              <Skeleton height={14} width="80%" />
            </div>
          </div>
        </Block>

        <Block title="Reveal (escalonado 40 ms)">
          <div className="cu-row">
            {[0, 1, 2, 3, 4].map((i) => (
              <Reveal key={i} index={i}><Card>{`Bloque ${i + 1}`}</Card></Reveal>
            ))}
          </div>
        </Block>

        <Block title="StatusMark">
          <div className="cu-row" style={{ gap: 20 }}>
            {(["done", "pending", "skipped", "missed"] as const).map((s) => (
              <span key={s} className="cu-row" style={{ gap: 6, fontSize: 13 }}>
                <StatusMark status={s} />
                {{ done: "Hecho", pending: "Pendiente", skipped: "Saltado", missed: "No hecho" }[s]}
              </span>
            ))}
          </div>
        </Block>

        <Block title="HeroNumber">
          <div className="cu-row" style={{ gap: 32, alignItems: "flex-start" }}>
            <HeroNumber label="Cumplimiento" value={87.6} unit="%" delta={4} deltaUnit="pp" />
            <HeroNumber label="RPE medio" value={6.5} decimals={1} delta={-0.5} goodWhen="down" />
            <HeroNumber label="Carga hecha" value={412} delta={0} />
            <HeroNumber label="Sin datos" value={null} />
          </div>
        </Block>

        <Block title="ZoneBar · 8 zonas, parejo">
          <ZoneBar count={8} label="Zonas de ciclismo" />
        </Block>
        <Block title="ZoneBar · 7 zonas">
          <ZoneBar count={7} label="Zonas de carrera" />
        </Block>
        <Block title="ZoneBar · 5 zonas">
          <ZoneBar count={5} label="Zonas de natación" />
        </Block>
        <Block title="ZoneBar · 8 zonas a escala (W)">
          <ZoneBar count={8} limits={LIMITS_8} unit="W" label="Zonas de ciclismo" />
        </Block>

        <Block title="PlannedDoneBars">
          <PlannedDoneBars data={WEEKS} title="Carga por semana del mesociclo, programado contra hecho" unit="ECO" />
        </Block>
        <Block title="LineChart">
          <LineChart values={[230, 235, 235, null, 245, 250, 258]} labels={["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul"]} unit="W" title="FTP durante la temporada" />
        </Block>
        <Block title="Lollipops L–D">
          <Lollipops data={DAYS} unit="ECO" title="Carga diaria de la semana: relleno hecho, hueco pendiente" />
          <div className="cu-row" style={{ gap: 14, marginTop: 8, fontSize: 12 }}>
            {[["Fuerza", "--cu-strength"], ["Natación", "--cu-swim"], ["Ciclismo", "--cu-bike"], ["Carrera", "--cu-run"]].map(([n, v]) => (
              <span key={n} className="cu-row" style={{ gap: 6 }}>
                <svg width="10" height="10" aria-hidden><circle cx="5" cy="5" r="5" style={{ fill: `var(${v})` }} /></svg>
                {n}
              </span>
            ))}
          </div>
        </Block>
      </div>
    </div>
  )
}
