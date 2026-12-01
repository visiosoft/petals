import { Alert, View } from "react-native";
import { router } from "expo-router";
import { Card, Row, Segmented, T, useAuth } from "@petals/mobile";
import { formatPhone } from "@petals/shared";
import { Avatar, Btn, Inline, Page, Section } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";
import type { Summary } from "../../lib/types";

export default function Account() {
  const { user, signOut, api } = useAuth();
  const tr = useT();
  const { t, locale, setLocale } = tr;
  const q = useQuery<Summary>("/v1/me/summary");
  const s = q.data;

  return (
    <Page edges={["top"]} onRefresh={q.refresh} refreshing={q.refreshing}>
      <Inline style={{ marginTop: 8 }}>
        <Avatar name={user?.name} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="h3">{user?.name ?? ""}</T>
          <T muted>{user?.phone ? formatPhone(user.phone) : ""}</T>
          {s?.email ? <T variant="bodyS" muted>{s.email}</T> : null}
        </View>
        <Btn small variant="ghost" label={t("common.edit")} onPress={() => router.push("/account/profile")} />
      </Inline>

      {s?.businesses.length ? (
        <Section title={t("account.switchTo")}>
          {s.businesses.map((b) => (
            <Card key={b.id} onPress={() => router.push({ pathname: "/business/[id]", params: { id: b.id } })}>
              <Inline>
                <Avatar name={b.name} size={40} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: "700" }}>{t("account.businessAccount")}</T>
                  <T variant="bodyS" muted>{b.name} · {t(`biz.role.${b.role}`)}</T>
                </View>
                <T muted>›</T>
              </Inline>
            </Card>
          ))}
        </Section>
      ) : null}

      <Card style={{ paddingVertical: 4 }}>
        <Row title={t("account.wallet")} right={<T style={{ fontWeight: "700" }}>{s ? tr.money(s.wallet) : ""}</T>} onPress={() => router.push("/wallet")} />
        <Row title={t("account.addresses")} right={<T muted>{s ? `${s.addresses} ›` : "›"}</T>} onPress={() => router.push("/addresses")} />
        <Row title={t("account.favourites")} right={<T muted>{s ? `${s.favourites} ›` : "›"}</T>} onPress={() => router.push("/account/favourites")} />
        <Row title={t("account.refer")} subtitle={s?.referralCode ?? undefined} onPress={() => router.push("/account/referral")} />
        <Row title={t("notifications.title")} onPress={() => router.push("/account/notifications")} />
        <Row title={t("account.help")} onPress={() => router.push("/issues")} />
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

      <Btn
        variant="dangerGhost"
        label={t("common.signOut")}
        onPress={() =>
          Alert.alert(t("account.signOutConfirm"), undefined, [
            { text: t("common.cancel"), style: "cancel" },
            { text: t("common.signOut"), style: "destructive", onPress: () => void signOut() },
          ])
        }
      />
    </Page>
  );
}
