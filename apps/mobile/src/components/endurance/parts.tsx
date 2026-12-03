// Piezas compartidas de la vista de resistencia: icono de disciplina, chips de zona, barra de intensidad y el
// indicador de estado (por forma además de color: anillo, check relleno, anillo punteado).
import { Text } from "@/components/text"
import {
  DISCIPLINES, formatMinutes, intensitySegments, primaryZone, readableOn, zoneColor, zoneShares,
  type EnduranceDisciplineKey,
} from "@/lib/endurance"
import { colors } from "@/lib/theme"
import type { EnduranceEstimate } from "@atleta/endurance"
import { Bike, Check, Clock, Footprints, Minus, WavesLadder } from "lucide-react-native"
import { StyleSheet, View } from "react-native"

const ICONS = { swim: WavesLadder, bike: Bike, run: Footprints } as const

export function DisciplineIcon({ discipline, size = 40 }: { discipline: EnduranceDisciplineKey; size?: number }) {
  const { color } = DISCIPLINES[discipline]
  const Icon = ICONS[discipline]
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: `${color}1f`, borderWidth: 1.5, borderColor: color }}
    >
      <Icon size={Math.round(size * 0.5)} color={color} />
    </View>
  )
}

/** Chip de una zona: la principal va rellena con el color de la zona; las demás, con borde y un cuadrito de color. */
export function ZoneChip({ zone, primary, label }: { zone: number; primary?: boolean; label?: string }) {
  const bg = zoneColor(zone)
  const text = label ?? `Z${zone}`
  if (primary) {
    return (
      <View style={[styles.chip, { backgroundColor: bg, borderColor: bg }]}>
        <Text size={12} weight="bold" color={readableOn(bg)}>{text}</Text>
      </View>
    )
  }
  return (
    <View style={[styles.chip, { borderColor: colors.border }]}>
      <View style={[styles.swatch, { backgroundColor: bg }]} />
      <Text size={12} weight="semibold" color={colors.foreground}>{text}</Text>
    </View>
  )
}

/** Zonas con trabajo en la sesión; la de más minutos, resaltada. */
export function ZoneChips({ estimate }: { estimate: EnduranceEstimate }) {
  const shares = zoneShares(estimate)
  if (shares.length === 0) return null
  const main = primaryZone(shares)
  return (
    <View style={styles.chips}>
      {shares.map((s) => <ZoneChip key={s.zone} zone={s.zone} primary={s.zone === main && shares.length > 1} />)}
    </View>
  )
}

/** Barra horizontal de intensidad: ancho proporcional a los segundos de cada zona; descanso en gris. */
export function IntensityBar({ estimate }: { estimate: EnduranceEstimate }) {
  const segments = intensitySegments(estimate)
  if (segments.length === 0) return null
  return (
    <View
      accessible
      accessibilityLabel={`Intensidad: ${segments.map((s) => `${s.label} ${Math.round(s.fraction * 100)} %`).join(", ")}`}
      style={{ gap: 10 }}
    >
      <View style={styles.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {segments.map((s) => (
          <View key={s.key} style={{ flexGrow: s.seconds, flexBasis: 0, minWidth: 3, backgroundColor: s.color }} />
        ))}
      </View>
      <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {segments.map((s) => (
          <View key={s.key} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: s.color }]} />
            <Text size={12} color={colors.mutedForeground}>{s.label} · {formatMinutes(s.seconds)}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

export type DoneState = "pending" | "future" | "done" | "skipped"

/** Forma del estado: pendiente = anillo, futura = anillo con reloj, terminada = círculo relleno con ✓, saltada = anillo punteado. */
export function StateGlyph({ state, size = 26 }: { state: DoneState; size?: number }) {
  const base = { width: size, height: size, borderRadius: size / 2, alignItems: "center" as const, justifyContent: "center" as const }
  if (state === "done") {
    return (
      <View style={[base, { backgroundColor: colors.success }]}>
        <Check size={size * 0.62} color="#08090c" strokeWidth={3.5} />
      </View>
    )
  }
  if (state === "skipped") {
    return (
      <View style={[base, { borderWidth: 2, borderStyle: "dashed", borderColor: colors.mutedForeground }]}>
        <Minus size={size * 0.5} color={colors.mutedForeground} strokeWidth={3} />
      </View>
    )
  }
  if (state === "future") {
    return (
      <View style={[base, { borderWidth: 2, borderColor: colors.border }]}>
        <Clock size={size * 0.5} color={colors.mutedForeground} />
      </View>
    )
  }
  return <View style={[base, { borderWidth: 2.5, borderColor: colors.foreground }]} />
}

export const STATE_LABEL: Record<DoneState, string> = {
  pending: "Pendiente",
  future: "Planeada",
  done: "Terminada",
  skipped: "Saltada",
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  swatch: { width: 10, height: 10, borderRadius: 2, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  bar: { flexDirection: "row", height: 16, borderRadius: 8, overflow: "hidden", gap: 1.5, backgroundColor: colors.background },
})
