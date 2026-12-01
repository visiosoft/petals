import { useState } from "react";
import { Image, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { ErrorBanner, Field, Pill, T, useAuth, useTheme } from "@petals/mobile";
import { Timeline } from "../../components/booking";
import { Btn, Card, ErrorState, Inline, LinkBtn, LoadingBlock, Option, Page, Section } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";
import type { IssueDetail } from "../../lib/types";

/** Design CustIssues 2: status timeline, conversation, choose a resolution. */
export default function IssueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t } = tr;
  const q = useQuery<IssueDetail>(`/v1/issues/${id}`, { live: true });
  const [choice, setChoice] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const i = q.data;

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(tr.err(e));
    } finally {
      setBusy(null);
    }
  }

  if (!i) return <Page onBack title="">{q.error ? <ErrorState error={q.error} onRetry={() => q.reload()} /> : <LoadingBlock />}</Page>;

  const waiting = i.status === "waiting_customer" && !!i.offeredResolutions?.length && !i.chosenResolution;
  const supportReplied = i.messages.some((m) => m.senderRole === "admin");
  const steps = [
    { title: t("issue.step.received"), at: tr.date(i.createdAt), done: true },
    { title: t("issue.step.reviewing"), at: null, done: supportReplied || i.status !== "open", current: i.status === "open" },
    { title: t("issue.step.choice"), at: null, done: !!i.chosenResolution || i.status === "resolved", current: waiting },
    { title: t("issue.step.resolved"), at: i.resolvedAt ? tr.date(i.resolvedAt) : null, done: i.status === "resolved", current: i.status === "resolved" },
  ];
  const chosen = i.offeredResolutions?.find((o) => o.id === i.chosenResolution);

  return (
    <Page onBack title={`${t("issue.title")} #${i.ref}`} right={<Pill label={t(`issue.status.${i.status}`)} tone={i.status === "resolved" ? "success" : "warning"} />} onRefresh={q.refresh} refreshing={q.refreshing}>
      <T variant="h4">{t(`issue.type.${i.type as "other"}`)}{i.isDispute ? ` · ${t("issue.dispute")}` : ""}</T>
      {i.bookingId ? <LinkBtn label={t("issue.viewBooking")} onPress={() => router.push({ pathname: "/booking/[id]", params: { id: i.bookingId! } })} /> : null}
      <Timeline items={steps} />
      <ErrorBanner message={error} />

      {waiting ? (
        <Section title={t("issue.chooseResolution")}>
          {i.offeredResolutions!.map((o) => (
            <Option
              key={o.id}
              title={o.label}
              sub={o.kind === "refund" ? t("issue.res.refund", { amount: tr.money(o.amountFils) }) : o.kind === "credit" ? t("issue.res.credit", { amount: tr.money(o.amountFils) }) : t("issue.res.reclean")}
              selected={choice === o.id}
              onPress={() => setChoice(o.id)}
            />
          ))}
          <Btn
            label={t("common.confirm")}
            disabled={!choice}
            loading={busy === "choose"}
            onPress={() =>
              act("choose", async () => {
                q.setData(await api.post<IssueDetail>(`/v1/issues/${id}/choose`, { optionId: choice }));
              })
            }
          />
        </Section>
      ) : chosen ? (
        <Card>
          <T style={{ fontWeight: "700" }}>{t("issue.youChose", { option: chosen.label })}</T>
        </Card>
      ) : null}

      {i.photos.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {i.photos.map((p) => (
            <Image key={p.id} source={{ uri: p.url }} style={{ width: 88, height: 88, borderRadius: 12 }} />
          ))}
        </View>
      ) : null}

      <Section title={t("issue.conversation")}>
        {i.messages.map((m) => {
          const mine = m.senderRole === "customer";
          return (
            <View key={m.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "85%", backgroundColor: mine ? theme.primarySoft : theme.surface, borderRadius: 16, padding: 12, gap: 2 }}>
              {!mine ? <T variant="caption" style={{ fontWeight: "700", color: theme.primary }}>{m.senderRole === "admin" ? t("issue.support", { name: m.senderName ?? "" }) : m.senderName ?? ""}</T> : null}
              <T>{m.body}</T>
              <T variant="caption" muted>{tr.date(m.createdAt)}</T>
            </View>
          );
        })}
        {i.status !== "resolved" ? (
          <Inline gap={8} style={{ alignItems: "flex-end" }}>
            <View style={{ flex: 1 }}>
              <Field label={t("issue.reply")} value={text} onChangeText={setText} multiline maxLength={2000} />
            </View>
            <Btn
              small
              label={t("chat.send")}
              disabled={!text.trim()}
              loading={busy === "msg"}
              onPress={() =>
                act("msg", async () => {
                  await api.post(`/v1/issues/${id}/messages`, { body: text.trim() });
                  setText("");
                  await q.reload(true);
                })
              }
            />
          </Inline>
        ) : null}
      </Section>
    </Page>
  );
}
