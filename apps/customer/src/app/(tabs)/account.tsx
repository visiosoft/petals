import { View } from "react-native";
import { router } from "expo-router";
import { Icon, Segmented, T, useAuth, useTheme } from "@petals/mobile";
import { formatPhone } from "@petals/shared";
import { Avatar, Btn, Card, Inline, Page, Row, Section, SoftIcon } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";
import type { Summary } from "../../lib/types";
import { ask } from "../../lib/alert";

export default function Account() {
  const { user, signOut, api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t, locale, setLocale } = tr;
  const q = useQuery<Summary>("/v1/me/summary");
  const s = q.data;

  return (
    <Page title={t("tabs.account")} edges={["top"]} onRefresh={q.refresh} refreshing={q.refreshing}>
      <Card style={{ alignItems: "center", gap: 6, paddingVertical: 24 }}>
        <Avatar name={user?.name} size={88} />
        <T variant="h2" style={{ marginTop: 6 }}>{user?.name ?? ""}</T>
        <T muted>{user?.phone ? formatPhone(user.phone) : ""}</T>
        {s?.email ? <T variant="bodyS" muted>{s.email}</T> : null}
        <Btn small variant="secondary" label={t("common.edit")} onPress={() => router.push("/account/profile")} style={{ marginTop: 8 }} />
      </Card>

      {s?.businesses.length ? (
        <Section title={t("account.switchTo")}>
          {s.businesses.map((b) => (
            <Card key={b.id} onPress={() => router.push({ pathname: "/business/[id]", params: { id: b.id } })}>
              <Inline>
                <SoftIcon name="business-outline" />
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: "700" }}>{t("account.businessAccount")}</T>
                  <T variant="bodyS" muted>{b.name} · {t(`biz.role.${b.role}`)}</T>
                </View>
                <Icon name="chevron-forward" size={18} color={theme.textMuted} />
              </Inline>
            </Card>
          ))}
        </Section>
      ) : null}

      <Card style={{ paddingVertical: 4 }}>
        <Row leading="wallet-outline" title={t("account.wallet")} right={<T style={{ fontWeight: "700" }}>{s ? tr.money(s.wallet) : ""}</T>} chevron onPress={() => router.push("/wallet")} />
        <Row leading="location-outline" title={t("account.addresses")} right={s ? <T muted>{s.addresses}</T> : undefined} chevron onPress={() => router.push("/addresses")} />
        <Row leading="heart-outline" title={t("account.favourites")} right={s ? <T muted>{s.favourites}</T> : undefined} chevron onPress={() => router.push("/account/favourites")} />
        <Row leading="gift-outline" title={t("account.refer")} subtitle={s?.referralCode ?? undefined} onPress={() => router.push("/account/referral")} />
        <Row leading="notifications-outline" title={t("notifications.title")} onPress={() => router.push("/account/notifications")} />
        <Row leading="help-buoy-outline" title={t("account.help")} onPress={() => router.push("/issues")} />
      </Card>

      <Section title={t("account.language")}>
        <Segmented
          options={[
            { value: "en", label: "English" },
            { value: "es", label: "Español" },
          ]}
          value={locale}
          onChange={(l) => {
            setLocale(l);
            // Keep SMS and push language in step (server accepts en/es).
            void api.patch("/v1/me", { locale: l }).catch(() => undefined);
          }}
        />
      </Section>

      <Card style={{ paddingVertical: 4 }}>
        <Row leading="trash-outline" title={t("delete.title")} chevron onPress={() => router.push("/account/delete")} />
      </Card>

      <Btn
        variant="dangerGhost"
        label={t("common.signOut")}
        onPress={() =>
          ask(t("account.signOutConfirm"), undefined, [
            { text: t("common.cancel"), style: "cancel" },
            { text: t("common.signOut"), style: "destructive", onPress: () => void signOut() },
          ])
        }
      />
    </Page>
  );
}
