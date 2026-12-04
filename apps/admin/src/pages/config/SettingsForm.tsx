import { useEffect, useState } from "react";
import { api } from "../../auth";
import type { SettingsKey, SettingsMap } from "../../api/types";
import { Field, FormGrid, MoneyInput, TextInput } from "../../components/Field";
import { ErrorText } from "../../components/ui";
import { filsToInput, bpsToPct, feetToMeters, metersToFeet, pctToBps, toFils } from "../../format";
import { useAction } from "../../hooks";
import { useT } from "../../strings";

export type SettingKind = "int" | "money" | "feet" | "pct" | "text" | "time";

export interface SettingField {
  name: string;
  label: string;
  kind: SettingKind;
  hint?: string;
}

function toInput(kind: SettingKind, v: unknown): string {
  if (kind === "money") return filsToInput(typeof v === "number" ? v : null);
  if (kind === "feet") return typeof v === "number" ? String(metersToFeet(v)) : "";
  if (kind === "pct") return bpsToPct(typeof v === "number" ? v : null);
  return v == null ? "" : String(v);
}

function fromInput(kind: SettingKind, s: string): unknown {
  if (kind === "money") return toFils(s);
  if (kind === "pct") return pctToBps(s);
  if (kind === "int" || kind === "feet") {
    const n = Number(s);
    if (s.trim() === "" || !Number.isFinite(n)) return null;
    return kind === "feet" ? feetToMeters(n) : n;
  }
  if (kind === "time") return /^\d\d:\d\d$/.test(s) ? s : null;
  return s;
}

/**
 * Edits one settings key (PUT /v1/admin/settings/:key with the full object).
 * Read-only when `canEdit` is false.
 */
export function SettingsForm<K extends SettingsKey>({
  settingsKey,
  value,
  fields,
  canEdit,
  onSaved,
  cols = 2,
}: {
  settingsKey: K;
  value: SettingsMap[K];
  fields: SettingField[];
  canEdit: boolean;
  onSaved: (v: SettingsMap[K]) => void;
  cols?: 1 | 2 | 3;
}) {
  const tr = useT();
  const act = useAction();
  const [form, setForm] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const rec = value as unknown as Record<string, unknown>;

  useEffect(() => {
    setForm(Object.fromEntries(fields.map((f) => [f.name, toInput(f.kind, rec[f.name])])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  async function save() {
    setSaved(false);
    const out: Record<string, unknown> = { ...rec };
    for (const f of fields) {
      const v = fromInput(f.kind, form[f.name] ?? "");
      if (v == null) {
        act.setError(tr("set.invalidField", { field: f.label }));
        return;
      }
      out[f.name] = v;
    }
    await act.run(
      () => api.put<SettingsMap[K]>(`/v1/admin/settings/${settingsKey}`, out),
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
      <FormGrid cols={cols}>
        {fields.map((f) => (
          <Field key={f.name} label={f.label} hint={f.hint}>
            {f.kind === "money" ? (
              <MoneyInput value={form[f.name] ?? ""} onChange={(v) => setForm((s) => ({ ...s, [f.name]: v }))} disabled={!canEdit} />
            ) : (
              <TextInput
                type={f.kind === "time" ? "time" : "text"}
                inputMode={f.kind === "int" || f.kind === "feet" || f.kind === "pct" ? "decimal" : undefined}
                value={form[f.name] ?? ""}
                onChange={(e) => setForm((s) => ({ ...s, [f.name]: e.target.value }))}
                disabled={!canEdit}
              />
            )}
          </Field>
        ))}
      </FormGrid>
      <ErrorText error={act.error} />
      {canEdit && (
        <div className="row gap8">
          <button className="btn primary small" disabled={act.busy}>
            {act.busy ? tr("c.saving") : tr("c.save")}
          </button>
          {saved && <span className="badge ok">{tr("c.saved")}</span>}
        </div>
      )}
    </form>
  );
}
