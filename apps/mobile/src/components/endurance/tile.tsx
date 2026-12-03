// Tarjeta de una sesión de resistencia en la lista del día (junto a las de fuerza). Al tocarla abre la vista
// de resistencia (solo lectura), no el ejecutor.
import { StateGlyph, STATE_LABEL, type DoneState, DisciplineIcon, ZoneChips } from "@/components/endurance/parts"
import { Text } from "@/components/text"
import { DISCIPLINES, summaryText, type EnduranceDisciplineKey } from "@/lib/endurance"
import { lockMessage, type LockReason } from "@/lib/session-kind"
import { colors, radiusLg } from "@/lib/theme"
import type { EnduranceEstimate } from "@atleta/endurance"
import { Lock, Users } from "lucide-react-native"
import { Pressable, StyleSheet, View } from "react-native"

export type EnduranceTileItem = {
  routineName: string | null
  teamName: string
  discipline: EnduranceDisciplineKey
  estimate: EnduranceEstimate | null
  status: "scheduled" | "active" | "completed" | "cancelled"
  rpe: number | null
  scheduledTime: string | null
  locked: boolean
  lockReason: LockReason
}

export function EnduranceTile({ item, future, onPress }: { item: EnduranceTileItem; future: boolean; onPress: () => void }) {
  const d = DISCIPLINES[item.discipline]
  const state: DoneState =
    item.status === "completed" ? "done" : item.status === "cancelled" ? "skipped" : future ? "future" : "pending"
  const name = item.routineName ?? "Sesión libre"
  const done = state === "done"
  const skipped = state === "skipped"
  const stateText = done && item.rpe ? `${STATE_LABEL.done} · RPE ${item.rpe}` : STATE_LABEL[state]
  const lockedHint = state === "pending" && item.locked ? lockMessage(item.lockReason) : ""

  return (
    <View style={[styles.tile, (done || skipped) && styles.dim, state === "future" && styles.future]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${d.name}, ${name}, ${item.estimate ? summaryText(item.estimate) : ""}, ${stateText}`}
        style={styles.row}
      >
        <DisciplineIcon discipline={item.discipline} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text size={11} weight="semibold" color={d.color} style={styles.upper}>{d.name}</Text>
          <Text heading size={22} color={skipped ? colors.mutedForeground : colors.foreground} numberOfLines={2}>{name}</Text>
          {item.estimate && <Text size={14} weight="medium" color="#b4bdca">{summaryText(item.estimate)}</Text>}
          {item.estimate && !skipped && <ZoneChips estimate={item.estimate} />}
          <View style={styles.team}>
            <Users size={13} color={colors.mutedForeground} />
            <Text size={12} color={colors.mutedForeground} numberOfLines={1} style={{ flexShrink: 1 }}>{item.teamName}</Text>
          </View>
        </View>
        <View style={styles.state}>
          <StateGlyph state={state} />
          <Text size={11} weight="semibold" color={done ? colors.success : colors.mutedForeground}>{done && item.rpe ? `RPE ${item.rpe}` : STATE_LABEL[state]}</Text>
        </View>
      </Pressable>
      {lockedHint !== "" && (
        <View style={styles.hint}>
          <Lock size={13} color={colors.mutedForeground} />
          <Text size={12} color={colors.mutedForeground} style={{ flex: 1 }}>{lockedHint}</Text>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  tile: { borderRadius: radiusLg, padding: 14, gap: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  dim: { backgroundColor: "#0f1319", borderColor: "#1d232d" },
  future: { backgroundColor: "transparent", borderStyle: "dashed" },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, minHeight: 44 },
  upper: { textTransform: "uppercase", letterSpacing: 0.5 },
  team: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  state: { alignItems: "center", gap: 4, minWidth: 58 },
  hint: { flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 52 },
})
