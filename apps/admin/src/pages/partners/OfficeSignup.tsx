/** Signs a cleaner up from the office: details, document photos, then approval. */
import { useState } from "react";
import type { PartnerDetail } from "../../api/types";
import { api } from "../../auth";
import { Chips, Field, FormGrid, Select, TextInput } from "../../components/Field";
import { FileUpload } from "../../components/FileUpload";
import { useNames } from "../../components/pickers";
import { Card, ErrorText, Notice } from "../../components/ui";
import { useAction } from "../../hooks";
import { useT } from "../../strings";
import { docLabel } from "./shared";

const DOC_TYPES = ["id_front", "id_back", "work_authorization", "selfie", "driving_licence"] as const;
const REQUIRED = ["id_front", "id_back", "work_authorization"];

export function OfficeSignup({ partner: p, onChange }: { partner: PartnerDetail; onChange: () => Promise<unknown> }) {
  const tr = useT();
  const { name, catalog } = useNames();
  const base = `/v1/admin/partners/${p.userId}`;

  const details = useAction();
  const [fullName, setFullName] = useState(p.profile.fullName ?? p.name ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(p.profile.dateOfBirth ?? "");
  const [homeArea, setHomeArea] = useState(p.profile.homeArea ?? "");
  const [skills, setSkills] = useState<string[]>(p.profile.skills);
  const [zoneIds, setZoneIds] = useState<string[]>(p.profile.zoneIds);
  const [saved, setSaved] = useState(false);

  const doc = useAction();
  const [type, setType] = useState<(typeof DOC_TYPES)[number]>("id_front");
  const [expiresOn, setExpiresOn] = useState("");
  const [fileKey, setFileKey] = useState<string | null>(null);

  const approval = useAction();
  const missing = [
    ...REQUIRED.filter((t) => !p.documents.some((d) => d.type === t && d.status !== "rejected")).map((t) => docLabel(tr, t)),
    ...(p.profile.skills.length ? [] : [tr("pt.office.services")]),
    ...(p.profile.zoneIds.length ? [] : [tr("pt.office.zones")]),
  ];

  const saveDetails = () => {
    setSaved(false);
    void details.run(
      () => api.put(`${base}/profile`, { fullName: fullName.trim() || undefined, dateOfBirth: dateOfBirth || undefined, homeArea: homeArea.trim() || undefined, skills, zoneIds }),
      async () => {
        await onChange();
        setSaved(true);
      },
    );
  };
  const addDocument = () =>
    void doc.run(
      () => api.post(`${base}/documents`, { type, fileKey, expiresOn: expiresOn || null }),
      async () => {
        setFileKey(null);
        setExpiresOn("");
        setType(DOC_TYPES[Math.min(DOC_TYPES.indexOf(type) + 1, DOC_TYPES.length - 1)]!);
        await onChange();
      },
    );

  return (
    <Card title={tr("pt.office.title")}>
      <div className="stack">
        <p className="muted small">{tr("pt.office.help")}</p>

        <FormGrid cols={3}>
          <Field label={tr("pt.office.fullName")}>
            <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label={tr("pt.office.dob")}>
            <TextInput type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
          </Field>
          <Field label={tr("pt.office.homeArea")}>
            <TextInput value={homeArea} onChange={(e) => setHomeArea(e.target.value)} />
          </Field>
        </FormGrid>
        <div className="stack gap8">
          <span className="strong small">{tr("pt.office.services")}</span>
          <Chips multiple options={(catalog?.services ?? []).map((s) => ({ value: s.slug, label: name(s) }))} value={skills} onChange={setSkills} />
          <span className="strong small">{tr("pt.office.zones")}</span>
          <Chips multiple options={(catalog?.zones ?? []).map((z) => ({ value: z.id, label: name(z) }))} value={zoneIds} onChange={setZoneIds} />
        </div>
        <div className="row gap8">
          <button className="btn secondary small" disabled={details.busy} onClick={saveDetails}>
            {tr("pt.office.save")}
          </button>
          {saved && <span className="muted small">{tr("pt.office.saved")}</span>}
        </div>
        <ErrorText error={details.error} />

        <FormGrid cols={3}>
          <Field label={tr("pt.office.docType")}>
            <Select value={type} onChange={(e) => setType(e.target.value as typeof type)} options={DOC_TYPES.map((t) => ({ value: t, label: docLabel(tr, t) }))} />
          </Field>
          <Field label={tr("pt.office.expiry")}>
            <TextInput type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
          </Field>
          <Field label={tr("pt.office.file")}>
            <FileUpload purpose="document" value={fileKey} onChange={setFileKey} />
          </Field>
        </FormGrid>
        <div className="row gap8">
          <button className="btn secondary small" disabled={doc.busy || !fileKey} onClick={addDocument}>
            {tr("pt.office.addDoc")}
          </button>
        </div>
        <ErrorText error={doc.error} />

        {missing.length > 0 && <Notice tone="info">{tr("pt.office.missing", { list: missing.join(", ") })}</Notice>}
        <div className="row gap8">
          <button
            className="btn primary small"
            disabled={approval.busy || missing.length > 0}
            onClick={() => void approval.run(() => api.post(`${base}/review`, { decision: "approve" }), async () => void (await onChange()))}
          >
            {tr("pt.office.approve")}
          </button>
        </div>
        <ErrorText error={approval.error} />
      </div>
    </Card>
  );
}
