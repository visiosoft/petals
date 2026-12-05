import { useEffect, useState } from "react";
import { api } from "../../auth";
import type { SettingsMap } from "../../api/types";
import { Field, FormGrid, TextArea, TextInput } from "../../components/Field";
import { ErrorText } from "../../components/ui";
import { useAction } from "../../hooks";
import { useT } from "../../strings";

type Trust = SettingsMap["trust"];
const MAX_QUOTES = 6;

/** The Google figures and customer quotes shown in the customer app. */
export function TrustForm({ value, canEdit, onSaved }: { value: Trust; canEdit: boolean; onSaved: (v: Trust) => void }) {
  const tr = useT();
  const act = useAction();
  const [rating, setRating] = useState("");
  const [count, setCount] = useState("");
  const [url, setUrl] = useState("");
  const [quotes, setQuotes] = useState<Trust["testimonials"]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setRating(value.googleRating ? String(value.googleRating) : "");
    setCount(value.googleReviewCount ? String(value.googleReviewCount) : "");
    setUrl(value.googleReviewsUrl);
    setQuotes(value.testimonials);
  }, [value]);

  const change = (i: number, patch: Partial<Trust["testimonials"][number]>) => setQuotes((q) => q.map((x, n) => (n === i ? { ...x, ...patch } : x)));

  async function save() {
    setSaved(false);
    const out: Trust = { googleRating: Number(rating || 0), googleReviewCount: Number(count || 0), googleReviewsUrl: url.trim(), testimonials: quotes };
    if (!(out.googleRating >= 0 && out.googleRating <= 5)) return act.setError(tr("set.invalidField", { field: tr("set.trust.rating") }));
    if (!Number.isInteger(out.googleReviewCount) || out.googleReviewCount < 0) return act.setError(tr("set.invalidField", { field: tr("set.trust.count") }));
    await act.run(
      () => api.put<Trust>("/v1/admin/settings/trust", out),
      (r) => {
        onSaved(r);
        setSaved(true);
      },
    );
  }

  return (
    <form
      className="stack gap12"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <FormGrid cols={3}>
        <Field label={tr("set.trust.rating")}>
          <TextInput inputMode="decimal" value={rating} onChange={(e) => setRating(e.target.value)} disabled={!canEdit} />
        </Field>
        <Field label={tr("set.trust.count")}>
          <TextInput inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} disabled={!canEdit} />
        </Field>
        <Field label={tr("set.trust.url")}>
          <TextInput type="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} disabled={!canEdit} />
        </Field>
      </FormGrid>
      {quotes.map((q, i) => (
        <div key={i} className="stack gap8">
          <FormGrid cols={2}>
            <Field label={tr("set.trust.name")}>
              <TextInput required maxLength={40} value={q.name} onChange={(e) => change(i, { name: e.target.value })} disabled={!canEdit} />
            </Field>
            <Field label={tr("set.trust.area")}>
              <TextInput maxLength={40} value={q.area} onChange={(e) => change(i, { area: e.target.value })} disabled={!canEdit} />
            </Field>
          </FormGrid>
          <Field label={tr("set.trust.text")}>
            <TextArea required minLength={10} maxLength={280} value={q.text} onChange={(e) => change(i, { text: e.target.value })} disabled={!canEdit} />
          </Field>
          {canEdit && (
            <div>
              <button type="button" className="btn secondary danger xs" onClick={() => setQuotes((all) => all.filter((_, n) => n !== i))}>
                {tr("set.trust.remove")}
              </button>
            </div>
          )}
        </div>
      ))}
      <ErrorText error={act.error} />
      {canEdit && (
        <div className="row gap8">
          {quotes.length < MAX_QUOTES && (
            <button type="button" className="btn secondary small" onClick={() => setQuotes((q) => [...q, { name: "", area: "", text: "" }])}>
              {tr("set.trust.add")}
            </button>
          )}
          <button className="btn primary small" disabled={act.busy}>
            {act.busy ? tr("c.saving") : tr("c.save")}
          </button>
          {saved && <span className="badge ok">{tr("c.saved")}</span>}
        </div>
      )}
    </form>
  );
}
