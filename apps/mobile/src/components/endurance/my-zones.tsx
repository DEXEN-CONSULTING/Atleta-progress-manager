// "Mis zonas" del Perfil (solo lectura, solo con el flag `endurance`): pestañas por disciplina con la
// referencia (FTP, ritmo umbral, CSS, FC máx.), desde cuándo está vigente y la tabla Z1..Zn.
import { ZoneChip } from "@/components/endurance/parts"
import { Text } from "@/components/text"
import { useSession } from "@/lib/auth"
import { inlineDateLabel } from "@/lib/dates"
import { DISCIPLINES, ZONE_TAB_ORDER, isEnduranceDiscipline, referenceItems, zoneRows, type EnduranceDisciplineKey } from "@/lib/endurance"
import { colors, radius, radiusLg } from "@/lib/theme"
import { trpc, type RouterOutputs } from "@/lib/trpc"
import { useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native"

type ZoneSet = RouterOutputs["zones"]["list"]["current"][number]
type Entry = { teamName: string; discipline: EnduranceDisciplineKey; set: ZoneSet }

/** Se muestra solo si el entorno tiene algún deporte de resistencia (ENABLED_SPORTS); si no, no ocupa lugar. */
export function MyZones() {
  const config = trpc.config.get.useQuery()
  if (!config.data?.sports.some((s) => s !== "strength")) return null
  return (
    <View style={{ gap: 12 }}>
      <Text size={13} weight="semibold" color={colors.mutedForeground} style={styles.eyebrow}>Mis zonas</Text>
      <ZonesSection />
    </View>
  )
}

function ZonesSection() {
  const { data: auth } = useSession()
  const athleteId = auth?.user.id
  const teams = trpc.teams.list.useQuery()
  // Las zonas son por equipo (D24): una consulta por cada equipo del atleta
  const results = trpc.useQueries((t) =>
    (athleteId ? teams.data ?? [] : []).map((tm) => t.zones.list({ teamId: tm.team.id, athleteId: athleteId! })),
  )
  const [picked, setPicked] = useState<EnduranceDisciplineKey | null>(null)

  const loading = teams.isLoading || results.some((r) => r.isLoading)
  const failed = (teams.isError && !teams.data) || (results.length > 0 && results.every((r) => r.isError))
  if (loading) return <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
  // Reintentar vuelve a pedir los equipos y las zonas de cada equipo (el pull-to-refresh de la pantalla no las recarga)
  const retry = () => {
    void teams.refetch()
    results.forEach((r) => void r.refetch())
  }
  if (failed) {
    return (
      <View style={{ gap: 8, alignItems: "flex-start" }}>
        <Text color={colors.mutedForeground}>No pudimos cargar tus zonas.</Text>
        <RetryButton onPress={retry} />
      </View>
    )
  }
  // Un equipo que falla mientras otros cargan no se debe tomar por "sin zonas": se avisa por nombre
  const failedTeams = results.flatMap((r, i) => (r.isError && !r.data ? [teams.data?.[i]?.team.name ?? "un equipo"] : []))

  const entries: Entry[] = results.flatMap((r, i) =>
    (r.data?.current ?? []).flatMap((set) =>
      isEnduranceDiscipline(set.discipline) && set.zones.length > 0
        ? [{ teamName: teams.data?.[i]?.team.name ?? "", discipline: set.discipline, set }]
        : [],
    ),
  )
  const tabs = ZONE_TAB_ORDER.filter((d) => entries.some((e) => e.discipline === d))
  if (tabs.length === 0) {
    return (
      <View style={{ gap: 12 }}>
      {failedTeams.length > 0 && <FailedTeams names={failedTeams} onRetry={retry} />}
      <View style={styles.empty}>
        <Text weight="medium">Tu coach aún no carga tus zonas</Text>
        <Text size={14} color={colors.mutedForeground}>Cuando las cargue, las verás aquí y en el detalle de tus sesiones.</Text>
      </View>
      </View>
    )
  }
  const active = picked && tabs.includes(picked) ? picked : tabs[0]!
  const shown = entries.filter((e) => e.discipline === active)
  const multiTeam = new Set(entries.map((e) => e.teamName)).size > 1

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map((d) => {
          const on = d === active
          return (
            <Pressable
              key={d}
              onPress={() => setPicked(d)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[styles.tab, on && { backgroundColor: `${DISCIPLINES[d].color}26`, borderColor: DISCIPLINES[d].color }]}
            >
              <Text size={14} weight="semibold" color={on ? DISCIPLINES[d].color : colors.mutedForeground}>{DISCIPLINES[d].name}</Text>
            </Pressable>
          )
        })}
      </View>
      {failedTeams.length > 0 && <FailedTeams names={failedTeams} onRetry={retry} />}
      {shown.map((e) => <ZoneTable key={e.set.id} entry={e} showTeam={multiTeam} />)}
    </View>
  )
}

function RetryButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Reintentar" style={styles.retry}>
      <Text size={14} weight="semibold" color={colors.primary}>Reintentar</Text>
    </Pressable>
  )
}

function FailedTeams({ names, onRetry }: { names: string[]; onRetry: () => void }) {
  return (
    <View style={{ gap: 8, alignItems: "flex-start" }}>
      <Text size={13} color={colors.mutedForeground}>
        {names.length === 1 ? `No pudimos cargar las zonas de ${names[0]}.` : `No pudimos cargar las zonas de ${names.join(", ")}.`} Puede que falten zonas en esta lista.
      </Text>
      <RetryButton onPress={onRetry} />
    </View>
  )
}

function ZoneTable({ entry, showTeam }: { entry: Entry; showTeam: boolean }) {
  const { discipline, set } = entry
  const refs = referenceItems(discipline, set.reference)
  const rows = zoneRows(discipline, set.zones)
  return (
    <View style={styles.card}>
      <View style={{ gap: 2 }}>
        {showTeam && <Text size={12} weight="semibold" color={colors.mutedForeground}>{entry.teamName}</Text>}
        <Text size={13} color={colors.mutedForeground}>Vigente desde {inlineDateLabel(set.effectiveFrom)}</Text>
      </View>
      {refs.length > 0 && (
        <View style={styles.refs}>
          {refs.map((r) => (
            <View key={r.label} style={styles.ref}>
              <Text size={11} color={colors.mutedForeground}>{r.label}</Text>
              <Text size={15} weight="semibold">{r.value}</Text>
            </View>
          ))}
        </View>
      )}
      <View>
        {rows.map((r, i) => (
          <View key={r.zone} style={[styles.row, i > 0 && styles.divider]} accessible accessibilityLabel={`Zona ${r.zone}${r.label ? `, ${r.label}` : ""}: ${[r.main, r.hr].filter(Boolean).join(", ") || "sin rango"}`}>
            <ZoneChip zone={r.zone} primary />
            <View style={{ flex: 1 }}>
              <Text size={15} weight="medium">{r.main ?? "—"}</Text>
              {r.label ? <Text size={12} color={colors.mutedForeground}>{r.label}</Text> : null}
            </View>
            {r.hr ? <Text size={13} color={colors.mutedForeground}>{r.hr}</Text> : null}
          </View>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  eyebrow: { textTransform: "uppercase", letterSpacing: 0.6, marginTop: 8 },
  empty: { gap: 4, padding: 16, borderRadius: radiusLg, borderWidth: 1, borderStyle: "dashed", borderColor: colors.border },
  retry: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  tabs: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  tab: { minHeight: 40, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  card: { gap: 12, padding: 14, borderRadius: radiusLg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  refs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  ref: { gap: 1, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius, backgroundColor: colors.input },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, minHeight: 48 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
})
