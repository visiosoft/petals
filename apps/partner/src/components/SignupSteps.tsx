import { useEffect, useState } from "react";
import { View } from "react-native";
import { Banner, OutlineButton } from "./common";
import { Card, PillButton } from "./ui";
import { Chip, ErrorBanner, Field, Loading, SectionTitle, T, useAuth, useTheme } from "@petals/mobile";
import { useT } from "../lib/i18n";
import { currentPoint } from "../lib/device";
import { isValidAccountNumber, isValidRoutingNumber, normalizeDigits } from "@petals/shared";
import { isoToMdy, maskDate, parseMdy, localDate } from "../lib/dates";
import type { Catalog, PartnerMe, QuizQuestion, QuizResult } from "../lib/types";
import { DocumentCard } from "./DocumentCard";

export interface StepProps {
  me: PartnerMe;
  onSaved: (me: PartnerMe) => void;
  onNext: () => void;
}

const LANGUAGES = ["English", "Spanish", "Mandarin", "Cantonese", "Tagalog", "Vietnamese", "Korean", "Armenian", "Farsi", "Russian", "Portuguese", "French"];

// ── 1 · About you ────────────────────────────────────────────────────────────
export function AboutStep({ me, onSaved, onNext }: StepProps) {
  const { t, err } = useT();
  const { api } = useAuth();
  const p = me.profile;
  const [fullName, setFullName] = useState(p.fullName ?? me.name ?? "");
  const [dob, setDob] = useState(isoToMdy(p.dateOfBirth));
  const [nationality, setNationality] = useState(p.nationality ?? "");
  const [languages, setLanguages] = useState<string[]>(p.languages ?? []);
  const [other, setOther] = useState("");
  const [homeArea, setHomeArea] = useState(p.homeArea ?? "");
  const [home, setHome] = useState<{ lat: number; lng: number } | null>(p.homeLat != null && p.homeLng != null ? { lat: p.homeLat, lng: p.homeLng } : null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleLang = (l: string) => setLanguages((ls) => (ls.includes(l) ? ls.filter((x) => x !== l) : [...ls, l].slice(0, 10)));

  const locate = async () => {
    setError(null);
    setLocating(true);
    try {
      const pt = await currentPoint();
      setHome({ lat: pt.lat, lng: pt.lng });
    } catch (e) {
      setError(err(e));
    } finally {
      setLocating(false);
    }
  };

  const save = async () => {
    setError(null);
    const dateOfBirth = parseMdy(dob);
    if (fullName.trim().length < 2) return setError(t("about.nameRequired"));
    if (!dateOfBirth || dateOfBirth >= localDate()) return setError(t("about.dobInvalid"));
    if (!nationality.trim()) return setError(t("about.nationalityRequired"));
    if (!homeArea.trim()) return setError(t("about.homeRequired"));
    setSaving(true);
    try {
      const next = await api.patch<PartnerMe>("/v1/partner/me", {
        fullName: fullName.trim(),
        dateOfBirth,
        nationality: nationality.trim(),
        languages,
        homeArea: homeArea.trim(),
        ...(home && { homeLat: home.lat, homeLng: home.lng }),
      });
      onSaved(next);
      onNext();
    } catch (e) {
      setError(err(e));
    } finally {
      setSaving(false);
    }
  };

  const extra = languages.filter((l) => !LANGUAGES.includes(l));
  return (
    <View style={{ gap: 16 }}>
      <T variant="h2">{t("about.title")}</T>
      <Field label={t("about.fullName")} value={fullName} onChangeText={setFullName} autoCapitalize="words" textContentType="name" />
      <Field label={t("about.dob")} placeholder={t("fmt.datePlaceholder")} keyboardType="number-pad" value={dob} onChangeText={(v) => setDob(maskDate(v))} maxLength={10} />
      <Field label={t("about.nationality")} value={nationality} onChangeText={setNationality} autoCapitalize="words" />
      <SectionTitle>{t("about.languages")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {[...LANGUAGES, ...extra].map((l) => (
          <Chip key={l} label={l} selected={languages.includes(l)} onPress={() => toggleLang(l)} />
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <Field label={t("about.otherLanguage")} value={other} onChangeText={setOther} />
        </View>
        <Chip
          label={t("common.add")}
          disabled={!other.trim()}
          onPress={() => {
            toggleLang(other.trim());
            setOther("");
          }}
        />
      </View>
      <Field label={t("about.homeArea")} placeholder={t("about.homeAreaPlaceholder")} value={homeArea} onChangeText={setHomeArea} />
      <OutlineButton label={locating ? t("common.locating") : home ? t("about.locationSaved") : t("about.useLocation")} onPress={() => void locate()} loading={locating} />
      <T variant="bodyS" muted>{t("about.locationWhy")}</T>
      <ErrorBanner message={error} />
      <PillButton label={t("common.continue")} onPress={() => void save()} loading={saving} />
    </View>
  );
}

// ── 2 · Documents ────────────────────────────────────────────────────────────
export function DocumentsStep({ me, onSaved, onNext }: StepProps) {
  const { t } = useT();
  const find = (type: string) => me.documents.find((d) => d.type === type);
  return (
    <View style={{ gap: 14 }}>
      <T variant="h2">{t("docs.title")}</T>
      <T muted>{t("docs.subtitle")}</T>
      {(["id_front", "id_back", "work_authorization"] as const).map((type) => (
        <DocumentCard key={`${type}-${find(type)?.id ?? "none"}`} type={type} doc={find(type)} onSaved={onSaved} />
      ))}
      <T variant="bodyS" muted>{t("docs.encrypted")}</T>
      <PillButton label={t("common.continue")} onPress={onNext} disabled={!me.steps.documents} />
    </View>
  );
}

// ── 3 · Selfie ───────────────────────────────────────────────────────────────
export function SelfieStep({ me, onSaved, onNext }: StepProps) {
  const { t } = useT();
  const doc = me.documents.find((d) => d.type === "selfie");
  return (
    <View style={{ gap: 14 }}>
      <T variant="h2">{t("selfie.title")}</T>
      <T muted>{t("selfie.subtitle")}</T>
      <DocumentCard key={doc?.id ?? "none"} type="selfie" doc={doc} onSaved={onSaved} front />
      <PillButton label={t("common.continue")} onPress={onNext} disabled={!me.steps.selfie} />
    </View>
  );
}

// ── 4 · Skills ───────────────────────────────────────────────────────────────
function useCatalog() {
  const { api } = useAuth();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = () => {
    setError(null);
    api.get<Catalog>("/v1/partner/catalog").then(setCatalog, setError);
  };
  useEffect(load, [api]); // eslint-disable-line react-hooks/exhaustive-deps
  return { catalog, error, reload: load };
}

export function SkillsPicker({ selected, onChange }: { selected: string[]; onChange: (s: string[]) => void }) {
  const tx = useT();
  const { catalog, error, reload } = useCatalog();
  if (error) return <View style={{ gap: 8 }}><ErrorBanner message={tx.err(error)} /><OutlineButton label={tx.t("common.retry")} onPress={reload} /></View>;
  if (!catalog) return <Loading />;
  const groups = [
    { key: "home" as const, title: tx.t("skills.home") },
    { key: "business" as const, title: tx.t("skills.business") },
  ];
  return (
    <View style={{ gap: 10 }}>
      {groups.map((g) => {
        const list = catalog.services.filter((s) => s.category === g.key);
        if (!list.length) return null;
        return (
          <View key={g.key} style={{ gap: 8 }}>
            <SectionTitle>{g.title}</SectionTitle>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {list.map((s) => (
                <Chip key={s.slug} label={tx.name(s)} selected={selected.includes(s.slug)} onPress={() => onChange(selected.includes(s.slug) ? selected.filter((x) => x !== s.slug) : [...selected, s.slug])} />
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function ZonesPicker({ selected, onChange }: { selected: string[]; onChange: (s: string[]) => void }) {
  const tx = useT();
  const { catalog, error, reload } = useCatalog();
  if (error) return <View style={{ gap: 8 }}><ErrorBanner message={tx.err(error)} /><OutlineButton label={tx.t("common.retry")} onPress={reload} /></View>;
  if (!catalog) return <Loading />;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {catalog.zones.map((z) => (
        <Chip key={z.id} label={tx.name(z)} selected={selected.includes(z.id)} onPress={() => onChange(selected.includes(z.id) ? selected.filter((x) => x !== z.id) : [...selected, z.id])} />
      ))}
    </View>
  );
}

export function SkillsStep({ me, onSaved, onNext }: StepProps) {
  const { t, err } = useT();
  const { api } = useAuth();
  const [skills, setSkills] = useState<string[]>(me.profile.skills);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      onSaved(await api.patch<PartnerMe>("/v1/partner/me", { skills }));
      onNext();
    } catch (e) {
      setError(err(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={{ gap: 14 }}>
      <T variant="h2">{t("skills.title")}</T>
      <T muted>{t("skills.subtitle")}</T>
      <SkillsPicker selected={skills} onChange={setSkills} />
      <ErrorBanner message={error} />
      <PillButton label={t("common.continue")} onPress={() => void save()} loading={saving} disabled={!skills.length} />
    </View>
  );
}

// ── 5 · Areas and transport ──────────────────────────────────────────────────
export function AreasStep({ me, onSaved, onNext }: StepProps) {
  const { t, err } = useT();
  const { api } = useAuth();
  const [zoneIds, setZoneIds] = useState<string[]>(me.profile.zoneIds);
  const [transport, setTransport] = useState<boolean>(me.profile.hasTransport);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      onSaved(await api.patch<PartnerMe>("/v1/partner/me", { zoneIds, hasTransport: transport }));
      onNext();
    } catch (e) {
      setError(err(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={{ gap: 14 }}>
      <T variant="h2">{t("areas.title")}</T>
      <T muted>{t("areas.subtitle")}</T>
      <ZonesPicker selected={zoneIds} onChange={setZoneIds} />
      <SectionTitle>{t("areas.transport")}</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Chip label={t("areas.ownTransport")} selected={transport} onPress={() => setTransport(true)} />
        <Chip label={t("areas.publicTransport")} selected={!transport} onPress={() => setTransport(false)} />
      </View>
      <T variant="bodyS" muted>{t("areas.nearbyFirst")}</T>
      <ErrorBanner message={error} />
      <PillButton label={t("common.continue")} onPress={() => void save()} loading={saving} disabled={!zoneIds.length} />
    </View>
  );
}

// ── 6 · Bank ─────────────────────────────────────────────────────────────────
export function BankForm({ me, onSaved, onDone, submitLabel }: { me: PartnerMe; onSaved: (me: PartnerMe) => void; onDone: () => void; submitLabel: string }) {
  const { t, err } = useT();
  const { api } = useAuth();
  const [holder, setHolder] = useState(me.bank?.holderName ?? me.profile.fullName ?? "");
  const [routing, setRouting] = useState("");
  const [account, setAccount] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const routingNumber = normalizeDigits(routing);
  const accountNumber = normalizeDigits(account);
  const routingOk = isValidRoutingNumber(routingNumber);
  const accountOk = isValidAccountNumber(accountNumber);
  const save = async () => {
    setError(null);
    if (holder.trim().length < 2) return setError(t("bank.holderRequired"));
    if (!routingOk) return setError(t("err.invalid_routing_number"));
    if (!accountOk) return setError(t("err.invalid_account_number"));
    setSaving(true);
    try {
      const bank = await api.put<{ holderName: string; last4: string; bankName: string | null }>("/v1/partner/bank", { holderName: holder.trim(), routingNumber, accountNumber });
      onSaved({ ...me, bank, steps: { ...me.steps, bank: true }, readyToSubmit: Object.values({ ...me.steps, bank: true }).every(Boolean) });
      onDone();
    } catch (e) {
      setError(err(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={{ gap: 14 }}>
      {me.bank ? (
        <Card>
          <T variant="bodyS" muted>{t("bank.current")}</T>
          <T variant="h4">{me.bank.bankName ?? t("bank.bank")} · •••• {me.bank.last4}</T>
          <T muted>{me.bank.holderName}</T>
        </Card>
      ) : null}
      <Field label={t("bank.holder")} value={holder} onChangeText={setHolder} autoCapitalize="words" />
      <Field
        label={t("bank.routing")}
        keyboardType="number-pad"
        autoCorrect={false}
        value={routing}
        onChangeText={(v) => setRouting(v.replace(/\D/g, "").slice(0, 9))}
        error={routingNumber.length === 9 && !routingOk ? t("err.invalid_routing_number") : null}
      />
      <T variant="bodyS" muted>{t("bank.routingHint")}</T>
      <Field
        label={t("bank.account")}
        keyboardType="number-pad"
        autoCorrect={false}
        value={account}
        onChangeText={(v) => setAccount(v.replace(/\D/g, "").slice(0, 17))}
      />
      <T variant="bodyS" muted>{t("bank.accountHint")}</T>
      <ErrorBanner message={error} />
      <PillButton label={submitLabel} onPress={() => void save()} loading={saving} disabled={!routingOk || !accountOk} />
    </View>
  );
}

export function BankStep({ me, onSaved, onNext }: StepProps) {
  const { t } = useT();
  return (
    <View style={{ gap: 14 }}>
      <T variant="h2">{t("bank.title")}</T>
      <T muted>{t("bank.subtitle")}</T>
      <BankForm me={me} onSaved={onSaved} onDone={onNext} submitLabel={t("bank.saveContinue")} />
      {me.bank ? <OutlineButton label={t("bank.keep")} onPress={onNext} /> : null}
      <T variant="bodyS" muted>{t("bank.encrypted")}</T>
    </View>
  );
}

// ── 7 · Training quiz ────────────────────────────────────────────────────────
export function QuizStep({ me, onSaved, onSubmit, submitting }: Omit<StepProps, "onNext"> & { onSubmit: () => void; submitting: boolean }) {
  const { t, err } = useT();
  const { api } = useAuth();
  const theme = useTheme();
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passedBefore = (me.quizScore ?? 0) >= 4;
  const [retaking, setRetaking] = useState(!passedBefore);

  const load = () => {
    setLoadError(null);
    api.get<QuizQuestion[]>("/v1/partner/quiz").then((q) => {
      setQuestions(q);
      setAnswers(q.map(() => null));
    }, setLoadError);
  };
  useEffect(load, [api]); // eslint-disable-line react-hooks/exhaustive-deps

  const check = async () => {
    if (!questions) return;
    setChecking(true);
    setError(null);
    try {
      const r = await api.post<QuizResult>("/v1/partner/quiz", { answers });
      setResult(r);
      const steps = { ...me.steps, training: r.passed };
      onSaved({ ...me, quizScore: r.score, steps, readyToSubmit: Object.values(steps).every(Boolean) });
    } catch (e) {
      setError(err(e));
    } finally {
      setChecking(false);
    }
  };

  const restart = () => {
    setResult(null);
    setIndex(0);
    setAnswers((a) => a.map(() => null));
    setRetaking(true);
  };

  const submitBlock = (
    <View style={{ gap: 10 }}>
      <Banner tone="success" text={t("quiz.passed", { score: me.quizScore ?? result?.score ?? 0, total: questions?.length ?? 5 })} />
      <T muted>{t("submit.ready")}</T>
      <PillButton label={t("submit.button")} onPress={onSubmit} loading={submitting} />
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
      <T variant="h2">{t("quiz.title")}</T>
      <T muted>{t("quiz.subtitle")}</T>
      {!retaking && passedBefore && !result ? (
        <>
          {submitBlock}
          <OutlineButton label={t("quiz.retake")} onPress={restart} />
        </>
      ) : loadError ? (
        <View style={{ gap: 8 }}>
          <ErrorBanner message={err(loadError)} />
          <OutlineButton label={t("common.retry")} onPress={load} />
        </View>
      ) : !questions ? (
        <Loading />
      ) : result ? (
        <View style={{ gap: 12 }}>
          {questions.map((q, i) => {
            const ok = answers[i] === result.correct[i];
            return (
              <Card key={i}>
                <T variant="bodyS" muted>{t("quiz.question", { n: i + 1, total: questions.length })}</T>
                <T variant="bodyM" style={{ fontWeight: "600" }}>{q.q}</T>
                <T variant="bodyS" style={{ color: ok ? (theme.dark ? "#86EFAC" : "#15803D") : theme.errorText, fontWeight: "600" }}>
                  {ok ? t("quiz.correct") : t("quiz.rightAnswer", { answer: q.options[result.correct[i] ?? 0] ?? "" })}
                </T>
              </Card>
            );
          })}
          {result.passed ? submitBlock : (
            <>
              <Banner tone="warning" text={t("quiz.failed", { score: result.score, total: result.total })} />
              <PillButton label={t("quiz.tryAgain")} onPress={restart} />
            </>
          )}
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <T variant="bodyS" muted>{t("quiz.question", { n: index + 1, total: questions.length })}</T>
          <T variant="h4">{questions[index]!.q}</T>
          <View style={{ gap: 8 }}>
            {questions[index]!.options.map((o, oi) => (
              <Chip key={oi} label={o} selected={answers[index] === oi} onPress={() => setAnswers((a) => a.map((x, i) => (i === index ? oi : x)))} />
            ))}
          </View>
          <T variant="bodyS" muted>{t("quiz.englishOnly")}</T>
          <ErrorBanner message={error} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            {index > 0 ? (
              <View style={{ flex: 1 }}>
                <OutlineButton label={t("common.back")} onPress={() => setIndex(index - 1)} />
              </View>
            ) : null}
            <View style={{ flex: 2 }}>
              {index < questions.length - 1 ? (
                <PillButton label={t("common.next")} onPress={() => setIndex(index + 1)} disabled={answers[index] == null} />
              ) : (
                <PillButton label={t("quiz.check")} onPress={() => void check()} loading={checking} disabled={answers.some((a) => a == null)} />
              )}
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
