// Vista de una sesión de resistencia (natación, ciclismo, carrera): solo lectura, sin temporizadores.
// Encabezado, barra de intensidad por zona, secciones con los pasos (`lines` del servidor) y, abajo,
// "Marcar como terminado" (RPE y comentario opcionales). Decisión D55.
import { Button } from "@/components/button"
import { DisciplineIcon, IntensityBar, StateGlyph, ZoneChip } from "@/components/endurance/parts"
import { FinishSheet } from "@/components/endurance/finish-sheet"
import { Text } from "@/components/text"
import { longDateLabel, inlineDateLabel, localDateISO } from "@/lib/dates"
import {
  DISCIPLINES, RPE_LABELS, environmentLabel, intensitySegments, isEnduranceDiscipline, sectionsFor, summaryText, zoneSpanLabel,
} from "@/lib/endurance"
import { useSession } from "@/lib/auth"
import { lockMessage } from "@/lib/session-kind"
import { colors, radius, radiusLg } from "@/lib/theme"
import { trpc } from "@/lib/trpc"
import { Stack } from "expo-router"
import { CalendarDays, CheckCircle, Info, Lock, MessageSquare, StickyNote } from "lucide-react-native"
import { useState } from "react"
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

const CONFLICT_MESSAGE = "Esta sesión cambió mientras la mirabas (ya estaba terminada o saltada). Actualizamos la información."

export function EnduranceSessionView({ id }: { id: string }) {
  const utils = trpc.useUtils()
  const { data: auth } = useSession()
  const localDate = localDateISO()
  const { data, isLoading, isError, refetch } = trpc.sessions.get.useQuery({ id, localDate })
  const [sheet, setSheet] = useState(false)
  const [sheetError, setSheetError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const refreshAll = () =>
    Promise.all([
      utils.sessions.get.invalidate(),
      utils.sessions.myProgress.invalidate(),
      utils.sessions.myCalendar.invalidate(),
      utils.sessions.myPending.invalidate(),
      utils.sessions.myList.invalidate(),
      utils.sessions.myMomentum.invalidate(),
    ])

  const complete = trpc.sessions.completeMySession.useMutation({
    onSuccess: async () => {
      setSheet(false)
      setSheetError(null)
      setNotice(null)
      await refreshAll()
    },
    onError: async (e) => {
      if (e.data?.code === "CONFLICT") {
        // Otro dispositivo (o el coach) cambió el estado: se cierra la hoja, se avisa y se refresca
        setSheet(false)
        setSheetError(null)
        setNotice(CONFLICT_MESSAGE)
        await refreshAll()
        return
      }
      setSheetError(e.message || "No se pudo marcar como terminado. Inténtalo de nuevo.")
    },
  })

  if (isLoading) {
    return <View style={styles.center}><ActivityIndicator color={colors.primary} size="large" /></View>
  }
  if (isError || !data || !isEnduranceDiscipline(data.discipline)) {
    return (
      <View style={[styles.center, { gap: 16, padding: 24 }]}>
        <Text center color={colors.mutedForeground}>No pudimos cargar esta sesión.</Text>
        <Button label="Reintentar" onPress={() => refetch()} />
      </View>
    )
  }

  const discipline = data.discipline
  const d = DISCIPLINES[discipline]
  const mine = data.athletes.find((a) => a.athleteId === auth?.user.id)
  const coachCancelled = data.status === "cancelled"
  const skipped = !coachCancelled && mine?.status === "cancelled"
  const done = mine?.status === "completed"
  const estimate = data.estimate
  const endurance = data.endurance
  const sections = endurance && data.lines ? sectionsFor(endurance, data.lines) : []
  const env = endurance ? environmentLabel(endurance.environment, discipline) : null
  const coachNotes = endurance?.notes?.trim()
  const hasBar = estimate ? intensitySegments(estimate).length > 0 : false

  // Se puede marcar si está pendiente, es de hoy o anterior y no hay otro bloque del día antes (reglas del día)
  // Sin `mine` (todavía no se sabe quién es el usuario o no es atleta de la sesión) no se ofrece terminarla
  const canFinish = !!mine && !done && !skipped && !coachCancelled
  const blocked = canFinish && data.locked
  const blockedText = blocked
    ? lockMessage(data.lockReason, data.scheduledDate ? inlineDateLabel(data.scheduledDate) : undefined) || "Todavía no puedes marcarla."
    : ""

  return (
    <SafeAreaView edges={["bottom"]} style={styles.safe}>
      <Stack.Screen options={{ title: "" }} />
      <ScrollView contentContainerStyle={styles.content}>
        {/* Encabezado */}
        <View style={styles.head}>
          <DisciplineIcon discipline={discipline} size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={12} weight="semibold" color={d.color} style={styles.upper}>{d.name}</Text>
            <Text heading size={34} numberOfLines={3}>{data.routineName ?? "Sesión libre"}</Text>
          </View>
        </View>

        <View style={styles.facts}>
          {estimate && <Fact label="Duración y distancia" value={summaryText(estimate)} />}
          {env && <Fact label="Ambiente" value={env} />}
          {data.scheduledDate && (
            <View style={styles.inline}>
              <CalendarDays size={16} color={colors.mutedForeground} />
              <Text size={14} color={colors.mutedForeground}>{longDateLabel(data.scheduledDate)}</Text>
            </View>
          )}
          {estimate?.estimated && (
            <View style={[styles.inline, { alignItems: "flex-start" }]}>
              <Info size={16} color={colors.mutedForeground} style={{ marginTop: 3 }} />
              <Text size={13} color={colors.mutedForeground} style={{ flex: 1 }}>
                ≈ Estimado con ritmos por defecto: tu entrenador aún no carga todos tus datos de zonas.
              </Text>
            </View>
          )}
        </View>

        {notice && (
          <View style={[styles.banner, { backgroundColor: colors.warningSoft, borderColor: colors.warningBorder }]} accessibilityRole="alert">
            <Info size={20} color={colors.warning} />
            <Text style={{ flex: 1 }} size={15}>{notice}</Text>
          </View>
        )}

        {/* Estado */}
        {done && (
          <View style={[styles.banner, { backgroundColor: colors.successSoft, borderColor: colors.successBorder, alignItems: "flex-start" }]}>
            <StateGlyph state="done" size={28} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text size={18} weight="semibold">Terminada</Text>
              {mine?.rpe ? <Text size={15}>RPE {mine.rpe} · {RPE_LABELS[mine.rpe]}</Text> : <Text size={14} color={colors.mutedForeground}>Sin RPE.</Text>}
              {mine?.comment ? (
                <View style={[styles.inline, { alignItems: "flex-start" }]}>
                  <MessageSquare size={15} color={colors.mutedForeground} style={{ marginTop: 3 }} />
                  <Text size={14} color={colors.mutedForeground} style={{ flex: 1 }}>{mine.comment}</Text>
                </View>
              ) : null}
            </View>
          </View>
        )}
        {skipped && (
          <View style={[styles.banner, { backgroundColor: colors.mutedSoft }]}>
            <StateGlyph state="skipped" size={28} />
            <Text style={{ flex: 1 }}>Saltaste esta sesión.</Text>
          </View>
        )}
        {coachCancelled && (
          <View style={[styles.banner, { backgroundColor: colors.mutedSoft }]}>
            <StateGlyph state="skipped" size={28} />
            <Text style={{ flex: 1 }}>Tu entrenador canceló esta sesión.</Text>
          </View>
        )}

        {/* Intensidad */}
        {estimate && hasBar && (
          <View style={{ gap: 10 }}>
            <Text size={12} weight="semibold" color={colors.mutedForeground} style={styles.upper}>Intensidad</Text>
            <IntensityBar estimate={estimate} />
          </View>
        )}

        {/* Pasos por sección */}
        {sections.map((s, si) => (
          <View key={`${s.key ?? "all"}-${si}`} style={{ gap: 8 }}>
            {s.title && <Text size={12} weight="semibold" color={colors.mutedForeground} style={styles.upper}>{s.title}</Text>}
            {s.items.map((item, ii) => (
              <View key={ii} style={styles.step}>
                <View style={styles.stepRow}>
                  <Text size={16} weight="medium" style={{ flex: 1 }}>{item.line}</Text>
                  {item.zone && <ZoneChip zone={item.zone.from} label={zoneSpanLabel(item.zone)} primary />}
                </View>
                {item.notes.map((n, k) => (
                  <View key={k} style={[styles.inline, { alignItems: "flex-start" }]}>
                    <MessageSquare size={14} color={colors.mutedForeground} style={{ marginTop: 3 }} />
                    <Text size={14} color={colors.mutedForeground} style={{ flex: 1 }}>{n}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ))}
        {sections.length === 0 && <Text color={colors.mutedForeground}>Esta sesión no tiene pasos.</Text>}

        {coachNotes ? (
          <View style={[styles.banner, { alignItems: "flex-start", backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}>
            <StickyNote size={18} color={colors.primary} style={{ marginTop: 2 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={13} weight="semibold" color={colors.primary}>Notas de tu entrenador</Text>
              <Text size={15}>{coachNotes}</Text>
            </View>
          </View>
        ) : null}

        {/* Leyenda */}
        <View style={styles.legend}>
          <Text size={12} weight="semibold" color={colors.mutedForeground}>Cómo leerlo</Text>
          <Text size={12} color={colors.mutedForeground}>
            Z = zona de intensidad (con tu rango entre paréntesis) · desc. = descanso fijo · c/ = salida: el reloj incluye el nado y el descanso · ≈ = estimado con ritmos por defecto.
          </Text>
        </View>
      </ScrollView>

      {canFinish && (
        <View style={styles.footer}>
          <Button
            label="Marcar como terminado"
            icon={CheckCircle}
            size="lg"
            disabled={blocked}
            onPress={() => { setSheetError(null); setSheet(true) }}
          />
          {blocked && (
            <View style={[styles.inline, { justifyContent: "center" }]}>
              <Lock size={14} color={colors.mutedForeground} />
              <Text size={14} color={colors.mutedForeground} center style={{ flexShrink: 1 }}>{blockedText}</Text>
            </View>
          )}
        </View>
      )}

      <FinishSheet
        visible={sheet}
        loading={complete.isPending}
        error={sheetError}
        onCancel={() => setSheet(false)}
        onConfirm={(r) => complete.mutate({ sessionId: id, localDate: localDateISO(), ...r })}
      />
    </SafeAreaView>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.fact}>
      <Text size={12} color={colors.mutedForeground}>{label}</Text>
      <Text size={18} weight="semibold">{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  content: { padding: 16, paddingTop: 4, paddingBottom: 24, gap: 20 },
  upper: { textTransform: "uppercase", letterSpacing: 0.6 },
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  facts: { gap: 10 },
  fact: { gap: 1, borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 14, paddingVertical: 10 },
  banner: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radiusLg, borderWidth: 1, borderColor: colors.border, padding: 14 },
  step: { gap: 6, borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 12 },
  stepRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  legend: { gap: 4, paddingTop: 4 },
  footer: { padding: 16, paddingTop: 12, gap: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background },
})
