import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ErrorBanner, T, textStyle, withFont, useAuth, useBookingRoom, useLiveEvent, useTheme } from "@petals/mobile";
import { useT } from "../../../lib/i18n";
import { useApi } from "../../../hooks/useApi";
import type { ChatMessage } from "../../../lib/types";
import { Loader, TopBar } from "../../../components/common";

/** Chat with the customer about this job (numbers stay hidden). */
export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tx = useT();
  const { t } = tx;
  const { api, user } = useAuth();
  const theme = useTheme();
  const { data, error, loading, reload, setData } = useApi<ChatMessage[]>(`/v1/partner/jobs/${id}/messages`);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  useBookingRoom(id);
  useLiveEvent<ChatMessage>("message", (m) => {
    if (m.bookingId !== id) return;
    setData((list) => (list?.some((x) => x.id === m.id) ? list : [...(list ?? []), m]));
  });

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    setSendError(null);
    try {
      const m = await api.post<ChatMessage>(`/v1/partner/jobs/${id}/messages`, { body });
      setData((list) => (list?.some((x) => x.id === m.id) ? list : [...(list ?? []), m]));
      setText("");
    } catch (e) {
      setSendError(tx.err(e));
    } finally {
      setSending(false);
    }
  };

  const messages = [...(data ?? [])].reverse();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={{ paddingHorizontal: 20 }}>
          <TopBar title={t("chat.title")} subtitle={t("chat.subtitle")} onBack={() => router.back()} sos={false} />
        </View>
        <View style={{ flex: 1, paddingHorizontal: 16 }}>
          <Loader loading={loading} error={error} onRetry={() => void reload()} hasData={!!data}>
            <FlatList
              inverted
              data={messages}
              keyExtractor={(m) => m.id}
              contentContainerStyle={{ gap: 8, paddingVertical: 12 }}
              ListEmptyComponent={<T muted style={{ textAlign: "center", padding: 24, transform: [{ scaleY: -1 }] }}>{t("chat.empty")}</T>}
              renderItem={({ item }) => {
                const mine = item.senderId === user?.id || item.senderRole === "partner";
                return (
                  <View style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "80%", backgroundColor: mine ? theme.primary : theme.surface, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }}>
                    {!mine ? <T variant="caption" muted>{item.senderRole === "admin" ? t("chat.support") : t("chat.customer")}</T> : null}
                    <T style={{ color: mine ? theme.onPrimary : theme.text }}>{item.body}</T>
                    <T variant="caption" style={{ color: mine ? theme.onPrimary : theme.textMuted, opacity: 0.8, textAlign: "right" }}>{tx.time(item.createdAt)}</T>
                  </View>
                );
              }}
            />
          </Loader>
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 8 }}>
          <ErrorBanner message={sendError} />
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t("chat.placeholder")}
              placeholderTextColor={theme.textMuted}
              multiline
              maxLength={2000}
              style={withFont([textStyle("bodyM"), { flex: 1, minHeight: 48, maxHeight: 120, borderRadius: 24, borderWidth: 1.5, borderColor: theme.border, backgroundColor: theme.surface, color: theme.text, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }])}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("chat.send")}
              disabled={sending || !text.trim()}
              onPress={() => void send()}
              style={{ minWidth: 72, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: theme.primary, opacity: sending || !text.trim() ? 0.5 : 1, paddingHorizontal: 16 }}
            >
              <T variant="button" style={{ color: theme.onPrimary }}>{t("chat.send")}</T>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
