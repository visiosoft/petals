import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Redirect, useLocalSearchParams } from "expo-router";
import { ErrorBanner, Loading, Screen, T, useAuth, useTheme } from "@petals/mobile";
import { usePartner } from "../lib/partner";
import { useT } from "../lib/i18n";
import type { PartnerMe, Steps } from "../lib/types";
import { AboutStep, AreasStep, BankStep, DocumentsStep, QuizStep, SelfieStep, SkillsStep } from "../components/SignupSteps";

const TOTAL = 7;
/** Which `steps` flag each screen completes (4 and 5 share "skills"). */
const STEP_KEYS: (keyof Steps)[] = ["about", "documents", "selfie", "skills", "skills", "bank", "training"];

function firstOpenStep(me: PartnerMe): number {
  if (!me.steps.about) return 1;
  if (!me.steps.documents) return 2;
  if (!me.steps.selfie) return 3;
  if (!me.profile.skills.length) return 4;
  if (!me.profile.zoneIds.length) return 5;
  if (!me.steps.bank) return 6;
  return 7;
}

/** Partner sign-up: 7 steps, then submit for review. */
export default function Signup() {
  const { me, setMe } = usePartner();
  const { api, signOut } = useAuth();
  const theme = useTheme();
  const { t, err, toggle } = useT();
  const params = useLocalSearchParams<{ step?: string }>();
  const [step, setStep] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (me && step == null) {
      const asked = Number(params.step);
      setStep(asked >= 1 && asked <= TOTAL ? asked : firstOpenStep(me));
    }
  }, [me, step, params.step]);

  if (!me) return <Redirect href="/" />;
  if (me.applicationStatus === "approved" || me.applicationStatus === "rejected" || me.applicationStatus === "submitted") return <Redirect href="/" />;
  if (step == null) return <Loading />;

  const go = (n: number) => {
    setError(null);
    setStep(Math.max(1, Math.min(TOTAL, n)));
  };
  const next = () => go(step + 1);

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const m = await api.post<PartnerMe>("/v1/partner/submit");
      setMe(m); // status is now "submitted": the redirect above sends them to the review screen
    } catch (e) {
      const details = (e as { code?: string; details?: Partial<Steps> }).details;
      if ((e as { code?: string }).code === "application_incomplete" && details) {
        const missing = STEP_KEYS.findIndex((k) => details[k] === false);
        setError(t("submit.incomplete", { steps: STEP_KEYS.map((k, i) => (details[k] === false ? i + 1 : null)).filter(Boolean).join(", ") }));
        if (missing >= 0) setStep(missing + 1);
      } else setError(err(e));
    } finally {
      setSubmitting(false);
    }
  };

  const props = { me, onSaved: setMe, onNext: next };
  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48 }}>
        {step > 1 ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.back")} onPress={() => go(step - 1)} hitSlop={10} style={{ width: 44, height: 44, justifyContent: "center" }}>
            <T variant="h3">‹</T>
          </Pressable>
        ) : null}
        <T variant="bodyS" style={{ flex: 1, fontWeight: "700" }}>{t("signup.progress", { n: step, total: TOTAL })}</T>
        <Pressable accessibilityRole="button" onPress={toggle} hitSlop={8} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
          <T variant="bodyS" style={{ color: theme.primary, fontWeight: "700" }}>{t("common.switchLanguage")}</T>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void signOut()} hitSlop={8} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
          <T variant="bodyS" muted>{t("profile.signOut")}</T>
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {Array.from({ length: TOTAL }, (_, i) => (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityLabel={t("signup.progress", { n: i + 1, total: TOTAL })}
            onPress={() => go(i + 1)}
            style={{ flex: 1, height: 18, justifyContent: "center" }}
          >
            <View style={{ height: 5, borderRadius: 3, backgroundColor: i + 1 <= step || me.steps[STEP_KEYS[i]!] ? theme.primary : theme.raised }} />
          </Pressable>
        ))}
      </View>
      {me.applicationStatus === "changes_requested" && me.reviewNote ? <ErrorBanner message={me.reviewNote} /> : null}
      {step === 1 && <AboutStep {...props} />}
      {step === 2 && <DocumentsStep {...props} />}
      {step === 3 && <SelfieStep {...props} />}
      {step === 4 && <SkillsStep {...props} />}
      {step === 5 && <AreasStep {...props} />}
      {step === 6 && <BankStep {...props} />}
      {step === 7 && <QuizStep me={me} onSaved={setMe} onSubmit={() => void submit()} submitting={submitting} />}
      <ErrorBanner message={error} />
    </Screen>
  );
}
