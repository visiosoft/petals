import { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ErrorBanner, Header, T, textStyle, withFont, useAuth, useBookingRoom, useLiveEvent, useTheme } from "@petals/mobile";
import { router } from "expo-router";
import { Empty, ErrorState, LoadingBlock } from "../../../components/ui";
import { useQuery } from "../../../hooks/useQuery";
import { useT } from "../../../lib/i18n";
import type { BookingDetail, Message } from "../../../lib/types";

/** Chat with the cleaner on this booking (numbers stay hidden). */
export default function BookingChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  useBookingRoom(id);
  const booking = useQuery<BookingDetail>(`/v1/bookings/${id}`);
  const q = useQuery<Message[]>(`/v1/bookings/${id}/messages`);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList<Message>>(null);

  useEffect(() => {
    if (q.data) setMessages(q.data);
  }, [q.data]);

  useLiveEvent<Message>("message", (m) => {
    if (m.bookingId !== id) return;
    setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
  });

  async function send() {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    try {
      const m = await api.post<Message>(`/v1/bookings/${id}/messages`, { body });
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      setText("");
    } catch (e) {
      setError(tr.err(e));
    } finally {
      setSending(false);
    }
  }

  const name = booking.data?.partners.map((p) => p.name).join(" & ") || t("track.cleaner");
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={{ paddingHorizontal: 20 }}>
          <Header title={name} onBack={() => router.back()} />
        </View>
        {q.data === undefined ? (
          q.error ? <ErrorState error={q.error} onRetry={() => q.reload()} /> : <LoadingBlock />
        ) : (
          <FlatList
            ref={list}
            data={messages}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: 20, gap: 8, flexGrow: 1 }}
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
            ListEmptyComponent={<Empty title={t("chat.empty")} body={t("chat.emptyBody")} />}
            renderItem={({ item }) => {
              const mine = item.senderRole === "customer";
              return (
                <View style={[styles.bubble, mine ? { alignSelf: "flex-end", backgroundColor: theme.primary } : { alignSelf: "flex-start", backgroundColor: theme.surface }]}>
                  <T style={{ color: mine ? theme.onPrimary : theme.text }}>{item.body}</T>
                  <T variant="caption" style={{ color: mine ? theme.onPrimaryMuted : theme.textMuted, alignSelf: "flex-end" }}>{tr.time(item.createdAt)}</T>
                </View>
              );
            }}
          />
        )}
        <ErrorBanner message={error} />
        <View style={[styles.composer, { backgroundColor: theme.surface }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t("chat.placeholder")}
            placeholderTextColor={theme.textMuted}
            style={withFont([textStyle("bodyM"), styles.input, { color: theme.text, borderColor: theme.border }])}
            multiline
            maxLength={2000}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("chat.send")}
            disabled={!text.trim() || sending}
            onPress={send}
            style={[styles.send, { backgroundColor: theme.primary, opacity: !text.trim() || sending ? 0.5 : 1 }]}
          >
            <T variant="button" style={{ color: theme.onPrimary }}>{t("chat.send")}</T>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: "80%", borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 12 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderWidth: 1.5, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10 },
  send: { minHeight: 44, borderRadius: 22, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
});
