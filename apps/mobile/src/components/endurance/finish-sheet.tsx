// Hoja inferior de cierre de una sesión de resistencia: RPE 1–10 (opcional) y comentario (opcional).
// Mismo patrón de hoja que `ConfirmSheet`; el cierre real lo hace quien la abre (`onConfirm`).
import { Button } from "@/components/button"
import { Text } from "@/components/text"
import { RPE_LABELS } from "@/lib/endurance"
import { colors, radius } from "@/lib/theme"
import { useEffect, useState } from "react"
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native"

export const COMMENT_MAX = 500

type Props = {
  visible: boolean
  loading?: boolean
  /** Mensaje de error del último intento (se muestra dentro de la hoja). */
  error?: string | null
  onConfirm: (result: { rpe?: number; comment?: string }) => void
  onCancel: () => void
}

export function FinishSheet({ visible, loading, error, onConfirm, onCancel }: Props) {
  const [rpe, setRpe] = useState<number | null>(null)
  const [comment, setComment] = useState("")
  // Cada vez que se abre, empieza limpia
  useEffect(() => {
    if (visible) { setRpe(null); setComment("") }
  }, [visible])

  const submit = () => {
    const text = comment.trim()
    onConfirm({ ...(rpe !== null ? { rpe } : {}), ...(text ? { comment: text } : {}) })
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={loading ? undefined : onCancel} accessibilityRole="button" accessibilityLabel="Cerrar" />
      <KeyboardAvoidingView behavior="padding" style={styles.kav} pointerEvents="box-none">
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.grab} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }} showsVerticalScrollIndicator={false}>
            <Text heading size={28}>Marcar como terminado</Text>

            <View style={{ gap: 8 }}>
              <Text size={14} weight="semibold" color={colors.mutedForeground}>¿Qué tan duro se sintió? (opcional)</Text>
              <View style={styles.grid} accessibilityRole="radiogroup">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
                  const on = rpe === n
                  return (
                    <Pressable
                      key={n}
                      onPress={() => setRpe(on ? null : n)}
                      disabled={loading}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`RPE ${n}, ${RPE_LABELS[n]}`}
                      style={[styles.cell, on && styles.cellOn]}
                    >
                      <Text size={20} weight="bold" color={on ? colors.primaryForeground : colors.foreground}>{n}</Text>
                    </Pressable>
                  )
                })}
              </View>
              <Text size={14} color={rpe ? colors.foreground : colors.mutedForeground} accessibilityLiveRegion="polite">
                {rpe ? `${rpe} · ${RPE_LABELS[rpe]}` : "1 Muy fácil … 10 Máximo. Toca el número otra vez para quitarlo."}
              </Text>
            </View>

            <View style={{ gap: 6 }}>
              <Text size={14} weight="semibold" color={colors.mutedForeground}>Comentario (opcional)</Text>
              <TextInput
                value={comment}
                onChangeText={setComment}
                maxLength={COMMENT_MAX}
                multiline
                editable={!loading}
                placeholder="Cómo te sentiste, molestias, clima…"
                placeholderTextColor={colors.mutedForeground}
                accessibilityLabel="Comentario"
                style={styles.input}
              />
              <Text size={12} color={comment.length >= COMMENT_MAX ? colors.warning : colors.mutedForeground} tabular style={{ alignSelf: "flex-end" }}>
                {comment.length}/{COMMENT_MAX}
              </Text>
            </View>

            {error ? <Text size={14} color={colors.destructive} accessibilityRole="alert">{error}</Text> : null}

            <View style={styles.actions}>
              <Button label="Cancelar" variant="outline" onPress={onCancel} disabled={loading} style={styles.btn} />
              <Button label="Confirmar" onPress={submit} loading={loading} style={styles.btn} />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.6)" },
  kav: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    maxHeight: "92%",
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: colors.border,
    padding: 18,
    paddingBottom: 28,
    gap: 10,
  },
  grab: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: "center", marginBottom: 2 },
  // Cuadrícula 5 × 2
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: {
    width: "17%", flexGrow: 1, minHeight: 52, borderRadius: radius, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.input, alignItems: "center", justifyContent: "center",
  },
  cellOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  input: {
    minHeight: 84, maxHeight: 160, borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input,
    color: colors.foreground, fontFamily: "Inter_400Regular", fontSize: 16, paddingHorizontal: 12, paddingVertical: 10, textAlignVertical: "top",
  },
  actions: { flexDirection: "row", gap: 10, marginTop: 4 },
  btn: { flex: 1, minHeight: 48 },
})
