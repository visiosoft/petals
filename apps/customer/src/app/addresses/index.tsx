import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { ErrorBanner, Pill, T, useAuth } from "@petals/mobile";
import { Async, Btn, Card, Empty, Inline, LinkBtn, Page } from "../../components/ui";
import { useQuery } from "../../hooks/useQuery";
import { useT } from "../../lib/i18n";
import type { Address } from "../../lib/types";
import { ask } from "../../lib/alert";

/** Design CustAccount 3: saved addresses — default, edit, delete, add. Long addresses wrap to 3 lines. */
export default function Addresses() {
  const { api } = useAuth();
  const tr = useT();
  const { t } = tr;
  const q = useQuery<Address[]>("/v1/me/addresses");
  const [error, setError] = useState<string | null>(null);

  async function setDefault(a: Address) {
    setError(null);
    try {
      await api.put(`/v1/me/addresses/${a.id}`, {
        label: a.label,
        line1: a.line1,
        area: a.area,
        city: a.city,
        lat: a.lat,
        lng: a.lng,
        propertyType: a.propertyType,
        bedrooms: a.bedrooms,
        accessNotes: a.accessNotes,
        isDefault: true,
      });
      await q.reload(true);
    } catch (e) {
      setError(tr.err(e));
    }
  }

  function remove(a: Address) {
    ask(t("address.deleteConfirm"), a.line1, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await api.del(`/v1/me/addresses/${a.id}`);
            await q.reload(true);
          } catch (e) {
            setError(tr.err(e));
          }
        },
      },
    ]);
  }

  return (
    <Page onBack title={t("account.addresses")} onRefresh={q.refresh} refreshing={q.refreshing} footer={<Btn label={t("address.addNew")} onPress={() => router.push("/addresses/edit")} />}>
      <ErrorBanner message={error} />
      <Async data={q.data} error={q.error} loading={q.loading} onRetry={() => q.reload()}>
        {(list) =>
          list.length ? (
            <View style={{ gap: 12 }}>
              {list.map((a) => (
                <Card key={a.id}>
                  <Inline style={{ justifyContent: "space-between" }}>
                    <T variant="h4" style={{ flex: 1 }}>{a.label}</T>
                    {a.isDefault ? <Pill label={t("address.default")} tone="primary" /> : null}
                  </Inline>
                  <T numberOfLines={3}>{[a.line1, a.area, a.city].filter(Boolean).join(", ")}</T>
                  {a.accessNotes ? <T variant="bodyS" muted numberOfLines={2}>{t("address.access", { notes: a.accessNotes })}</T> : null}
                  <Inline gap={16}>
                    <LinkBtn label={t("common.edit")} onPress={() => router.push({ pathname: "/addresses/edit", params: { id: a.id } })} />
                    {!a.isDefault ? <LinkBtn label={t("address.makeDefault")} onPress={() => setDefault(a)} /> : null}
                    <LinkBtn label={t("common.delete")} tone="danger" onPress={() => remove(a)} />
                  </Inline>
                </Card>
              ))}
            </View>
          ) : (
            <Empty title={t("address.empty")} body={t("address.emptyBody")} />
          )
        }
      </Async>
    </Page>
  );
}
