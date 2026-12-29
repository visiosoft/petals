import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Chip, ErrorBanner, Field, Pill, Segmented, StatusBadge, T, useAuth, useTheme } from "@petals/mobile";
import { normalizePhone, formatPhone } from "@petals/shared";
import { Avatar, Btn, Card, ChipRow, ErrorState, Inline, KV, LinkBtn, LoadingBlock, Page, Row, Section, Sheet } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { useQuery } from "../../hooks/useQuery";
import { clockTime, shortDate, weekdayName } from "../../lib/dates";
import { useT } from "../../lib/i18n";
import { bookHref } from "../../lib/nav";
import { openCheckout } from "../../lib/pay";
import { SQFT_PER_M2 } from "../../lib/units";
import type { BusinessOverview, BusinessRole } from "../../lib/types";
import { ask } from "../../lib/alert";

type Tab = "sites" | "contracts" | "team" | "invoices";
const ROLES: BusinessRole[] = ["owner", "site_manager", "billing"];

/** Design CustBusiness: overview stats, sites + next visit, book for a site, contracts, team, invoices. */
export default function BusinessScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useAuth();
  const theme = useTheme();
  const tr = useT();
  const { t, locale } = tr;
  const { catalog } = useCatalog();
  const q = useQuery<BusinessOverview>(`/v1/business/${id}`, { live: true });
  const [tab, setTab] = useState<Tab>("sites");
  const [bookSite, setBookSite] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<BusinessRole>("site_manager");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const biz = q.data;

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await q.reload(true);
      return true;
    } catch (e) {
      setError(tr.err(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (!biz) return <Page onBack title="">{q.error ? <ErrorState error={q.error} onRetry={() => q.reload()} /> : <LoadingBlock />}</Page>;

  const owner = biz.myRole === "owner";
  const canBook = biz.myRole !== "billing";
  const canPay = biz.myRole !== "site_manager";
  const services = (catalog?.services ?? []).filter((s) => s.category === "business");
  const tabs: { value: Tab; label: string }[] = [
    { value: "sites", label: t("biz.sites") },
    { value: "contracts", label: t("biz.contracts") },
    { value: "team", label: t("biz.team") },
    ...(canPay ? [{ value: "invoices" as const, label: t("biz.invoices") }] : []),
  ];

  return (
    <Page onBack title={t("account.businessAccount")} onRefresh={q.refresh} refreshing={q.refreshing}>
      <Inline>
        <Avatar name={biz.name} size={56} />
        <View style={{ flex: 1 }}>
          <T variant="h3">{biz.name}</T>
          <T variant="bodyS" muted>{t(`biz.role.${biz.myRole}`)}</T>
        </View>
      </Inline>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[
          { label: t("biz.monthSpend"), value: tr.money(biz.stats.monthSpendFils) },
          { label: t("biz.visits"), value: String(biz.stats.visits) },
          { label: t("biz.onTime"), value: `${biz.stats.onTimePct}%` },
        ].map((s) => (
          <Card key={s.label} style={{ flex: 1, padding: 12, gap: 2 }}>
            <T variant="caption" muted>{s.label}</T>
            <T variant="h4" numberOfLines={1} adjustsFontSizeToFit>{s.value}</T>
          </Card>
        ))}
      </View>
      <Segmented options={tabs} value={tab} onChange={setTab} />
      <ErrorBanner message={error} />

      {tab === "sites" ? (
        <Section title={t("biz.sitesCount", { n: biz.sites.length })} right={owner ? <LinkBtn label={t("biz.addSite")} onPress={() => router.push({ pathname: "/addresses/edit", params: { businessId: biz.id } })} /> : undefined}>
          {biz.sites.map((s) => (
            <Card key={s.id}>
              <Inline style={{ justifyContent: "space-between" }}>
                <T variant="h4" style={{ flex: 1 }}>{s.name}</T>
                {s.nextVisit ? <StatusBadge status={s.nextVisit.status} /> : null}
              </Inline>
              <T variant="bodyS" muted numberOfLines={3}>
                {[s.address.line1, s.address.area].filter(Boolean).join(", ")}
                {s.areaM2 ? ` · ${t("biz.sqft", { n: Math.round(s.areaM2 * SQFT_PER_M2).toLocaleString("en-US") })}` : ""}
              </T>
              {s.nextVisit ? (
                <LinkBtn label={t("biz.nextVisit", { date: tr.date(s.nextVisit.startAt) })} onPress={() => router.push({ pathname: "/booking/[id]", params: { id: s.nextVisit!.bookingId } })} />
              ) : (
                <T variant="bodyS" muted>{t("biz.noVisit")}</T>
              )}
              {s.contactName ? <T variant="bodyS" muted>{t("biz.contact", { name: s.contactName, phone: s.contactPhone ? formatPhone(s.contactPhone) : "" })}</T> : null}
              {canBook ? <Btn small variant="secondary" label={t("biz.bookForSite")} onPress={() => setBookSite(s.id)} /> : null}
            </Card>
          ))}
          {!biz.sites.length ? <T muted>{t("biz.noSites")}</T> : null}
          {biz.upcoming.length ? (
            <Section title={t("bookings.upcoming")}>
              <Card style={{ paddingVertical: 4 }}>
                {biz.upcoming.slice(0, 10).map((u) => (
                  <Row
                    key={u.id}
                    title={`#${u.ref} · ${biz.sites.find((s) => s.id === u.siteId)?.name ?? ""}`}
                    subtitle={tr.date(u.startAt)}
                    right={<StatusBadge status={u.status} />}
                    onPress={() => router.push({ pathname: "/booking/[id]", params: { id: u.id } })}
                  />
                ))}
              </Card>
            </Section>
          ) : null}
        </Section>
      ) : null}

      {tab === "contracts" ? (
        biz.contracts.length ? (
          biz.contracts.map((c) => (
            <Card key={c.id}>
              <Inline style={{ justifyContent: "space-between" }}>
                <T variant="h4" style={{ flex: 1 }}>{c.ref} · {biz.sites.find((s) => s.id === c.siteId)?.name ?? ""}</T>
                <Pill label={t(`biz.contract.${c.status}`)} tone={c.status === "active" ? "success" : "neutral"} />
              </Inline>
              <T variant="bodyS" muted>{shortDate(c.startsOn, locale)} – {shortDate(c.endsOn, locale)}</T>
              <T>{tr.pick(c.serviceEn, c.serviceEs)} · {c.description}</T>
              <T variant="bodyS" muted>
                {c.schedule.days.map((d) => weekdayName(d, locale, "short")).join(", ")} · {clockTime(c.schedule.startTime, locale)} · {t("biz.cleanersN", { n: c.schedule.cleaners })}
              </T>
              <KV label={t("biz.perVisit")} value={tr.money(c.visitPriceFils)} />
            </Card>
          ))
        ) : (
          <T muted>{t("biz.noContracts")}</T>
        )
      ) : null}

      {tab === "team" ? (
        <>
          <Card style={{ paddingVertical: 4 }}>
            {biz.members.map((m) => (
              <Row
                key={m.userId}
                icon={<Avatar name={m.name ?? m.phone} size={40} />}
                title={m.name ?? (m.phone ? formatPhone(m.phone) : "")}
                subtitle={m.siteIds.length ? m.siteIds.map((sid) => biz.sites.find((s) => s.id === sid)?.name).filter(Boolean).join(", ") : t("biz.allSites")}
                right={<Pill label={t(`biz.role.${m.role}`)} tone={m.role === "owner" ? "primary" : "neutral"} />}
                onPress={
                  owner
                    ? () =>
                        ask(m.name ?? "", undefined, [
                          { text: t("common.cancel"), style: "cancel" },
                          { text: t("biz.removeMember"), style: "destructive", onPress: () => void act(`rm-${m.userId}`, () => api.del(`/v1/business/${biz.id}/members/${m.userId}`)) },
                        ])
                    : undefined
                }
              />
            ))}
            {biz.invites.map((i) => (
              <Row key={i.phone} icon={<Avatar name="?" size={40} />} title={formatPhone(i.phone)} subtitle={t("biz.invited", { date: tr.date(i.createdAt, { time: false }) })} right={<Pill label={t(`biz.role.${i.role}`)} />} />
            ))}
          </Card>
          <Card style={{ backgroundColor: theme.primarySoft }}>
            <T style={{ fontWeight: "700" }}>{t("biz.rolesTitle")}</T>
            <T variant="bodyS">{t("biz.rolesBody")}</T>
          </Card>
          {owner ? <Btn label={t("biz.invite")} onPress={() => setInviteOpen(true)} /> : null}
        </>
      ) : null}

      {tab === "invoices" ? (
        biz.invoices.length ? (
          biz.invoices.map((inv) => (
            <Card key={inv.id}>
              <Inline style={{ justifyContent: "space-between" }}>
                <T variant="h4" style={{ flex: 1 }}>{shortDate(inv.periodStart, locale)} – {shortDate(inv.periodEnd, locale)}</T>
                <Pill label={t(`biz.invoice.${inv.status}`)} tone={inv.status === "paid" ? "success" : inv.status === "void" ? "neutral" : "warning"} />
              </Inline>
              <T variant="bodyS" muted>{inv.ref} · {t("biz.due", { date: shortDate(inv.dueOn, locale) })}</T>
              {inv.lines.map((l, i) => (
                <KV key={i} label={l.label} value={tr.money(l.amountFils)} />
              ))}
              <KV label={t("price.subtotal")} value={tr.money(inv.subtotalFils)} />
              {inv.vatFils ? <KV label={t("price.vat")} value={tr.money(inv.vatFils)} /> : null}
              <KV label={t("price.total")} value={tr.money(inv.totalFils)} strong />
              {inv.status === "issued" ? (
                <Btn
                  label={t("biz.payByCard")}
                  loading={busy === inv.id}
                  onPress={() =>
                    void act(inv.id, async () => {
                      const r = await api.post<{ checkoutUrl: string | null }>(`/v1/business/invoices/${inv.id}/pay`);
                      if (r.checkoutUrl) await openCheckout(r.checkoutUrl);
                    })
                  }
                />
              ) : null}
            </Card>
          ))
        ) : (
          <T muted>{t("biz.noInvoices")}</T>
        )
      ) : null}

      <Sheet visible={!!bookSite} onClose={() => setBookSite(null)} title={t("biz.pickService")}>
        {(services.length ? services : catalog?.services ?? []).map((s) => (
          <Card
            key={s.id}
            onPress={() => {
              const site = bookSite!;
              setBookSite(null);
              router.push(bookHref({ serviceId: s.id, businessId: biz.id, siteId: site }));
            }}
          >
            <T style={{ fontWeight: "700" }}>{tr.name(s)}</T>
            <T variant="bodyS" muted>{t("service.from")} {tr.money(s.rateFils)}</T>
          </Card>
        ))}
      </Sheet>

      <Sheet
        visible={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t("biz.invite")}
        footer={
          <Btn
            label={t("biz.sendInvite")}
            disabled={!normalizePhone(phone)}
            loading={busy === "invite"}
            onPress={async () => {
              const ok = await act("invite", () => api.post(`/v1/business/${biz.id}/members`, { phone: normalizePhone(phone), role }));
              if (ok) {
                setInviteOpen(false);
                setPhone("");
              }
            }}
          />
        }
      >
        <Field label={t("auth.phone")} prefix="+1" keyboardType="phone-pad" value={phone} onChangeText={setPhone} placeholder="(310) 555-0123" />
        <T style={{ fontWeight: "700" }}>{t("biz.role")}</T>
        <ChipRow>
          {ROLES.map((r) => (
            <Chip key={r} label={t(`biz.role.${r}`)} selected={role === r} onPress={() => setRole(r)} />
          ))}
        </ChipRow>
        <ErrorBanner message={error} />
      </Sheet>
    </Page>
  );
}
