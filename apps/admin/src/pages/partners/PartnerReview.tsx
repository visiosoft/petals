import { Icon } from "../../components/Icon";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { PartnerDetail, PartnerDocument } from "../../api/types";
import { api } from "../../auth";
import { Checkbox, Field, Select, TextArea, TextInput } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { useNames } from "../../components/pickers";
import { Avatar, Badge, Card, Empty, ErrorText, KV, Loading, Notice, PageHeader } from "../../components/ui";
import { useAction, useApi, usePermission } from "../../hooks";
import { useFmt } from "../../format";
import { useT } from "../../strings";
import { PartnerStatusBadge, docLabel, isImageUrl, tierLabel } from "./shared";
import "../../styles/people.css";

type Decision = "approve" | "request_changes" | "reject";

export function PartnerReviewPage() {
  const { id = "" } = useParams();
  const tr = useT();
  const fmt = useFmt();
  const navigate = useNavigate();
  const { can } = usePermission();
  const { zone } = useNames();
  const { data: p, loading, error, reload, setData } = useApi<PartnerDetail>(`/v1/admin/partners/${id}`);
  const [selected, setSelected] = useState<string | null>(null);
  const [rejected, setRejected] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [tier, setTier] = useState("bronze");
  const [confirm, setConfirm] = useState<Decision | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const act = useAction();

  useEffect(() => {
    if (p && !selected && p.documents[0]) setSelected(p.documents[0].id);
  }, [p, selected]);

  if (loading) return <div className="page"><Loading /></div>;
  if (!p) return <div className="page"><ErrorText error={error} onRetry={() => void reload()} /></div>;

  const doc = p.documents.find((d) => d.id === selected) ?? null;
  const allowed = can("partners.approve");
  const rejectedList = Object.entries(rejected).map(([docId, reason]) => ({ id: docId, reason: reason.trim() || tr("pt.review.defaultReject") }));

  async function decide(decision: Decision) {
    const body = {
      decision,
      note: note.trim() || undefined,
      rejectedDocuments: decision === "request_changes" && rejectedList.length ? rejectedList : undefined,
      tier: decision === "approve" ? tier : undefined,
    };
    await act.run(
      () => api.post<PartnerDetail>(`/v1/admin/partners/${id}/review`, body),
      (out) => {
        setData(out);
        setConfirm(null);
        setDone(tr(`pt.review.done.${decision}`));
      },
    );
  }

  const changesNeedNote = !note.trim() && !rejectedList.length;

  return (
    <div className="page">
      <PageHeader
        back={{ to: "/partners?tab=queue", label: tr("pt.tab.queue") }}
        title={
          <span className="row gap12">
            <Avatar name={p.name} size={40} />
            <span>{tr("pt.review.title", { name: p.name ?? p.code })}</span>
          </span>
        }
        subtitle={
          <span className="row wrap gap8">
            <span>{p.code}</span>
            <PartnerStatusBadge status={p.status ?? "pending"} application={p.applicationStatus} />
            {p.profile.nationality && <span>· {p.profile.nationality}</span>}
            {p.profile.homeArea && <span>· {p.profile.homeArea}</span>}
          </span>
        }
        actions={<Link className="btn secondary small" to={`/partners/${p.userId}`}>{tr("pt.review.openProfile")}</Link>}
      />

      {done && (
        <Notice tone="ok">
          <div className="row between wrap gap8">
            <span>{done}</span>
            <button className="btn primary small" onClick={() => navigate("/partners?tab=queue")}>{tr("pt.review.backToQueue")}</button>
          </div>
        </Notice>
      )}
      {p.reviewNote && <Notice tone="info">{tr("pt.review.lastNote", { note: p.reviewNote })}</Notice>}

      <div className="split wide-side">
        <Card title={tr("pt.review.documents")}>
          {p.documents.length === 0 ? (
            <Empty title={tr("pt.review.noDocs")} />
          ) : (
            <>
              <div className="doc-tabs">
                {p.documents.map((d) => (
                  <button key={d.id} type="button" className={`doc-thumb${d.id === selected ? " on" : ""}`} onClick={() => setSelected(d.id)}>
                    {isImageUrl(d.url) ? <img src={d.url} alt="" loading="lazy" /> : <span className="ph">PDF</span>}
                    <span className="small strong">{docLabel(tr, d.type)}</span>
                    <DocBadge d={d} />
                  </button>
                ))}
              </div>
              {doc && (
                <div className="stack gap12">
                  <div className="doc-viewer">
                    {isImageUrl(doc.url) ? (
                      <a href={doc.url} target="_blank" rel="noreferrer">
                        <img src={doc.url} alt={docLabel(tr, doc.type)} />
                      </a>
                    ) : (
                      <a className="btn secondary small" href={doc.url} target="_blank" rel="noreferrer">{tr("pt.review.openPdf")}</a>
                    )}
                  </div>
                  <KV
                    items={[
                      [tr("pt.review.docType"), docLabel(tr, doc.type)],
                      [tr("c.status"), <DocBadge d={doc} />],
                      [tr("pt.review.expires"), doc.expiresOn ? `${fmt.plainDate(doc.expiresOn)}${doc.daysLeft != null ? ` · ${tr("pt.daysLeft", { n: doc.daysLeft })}` : ""}` : "—"],
                      ...(doc.rejectReason ? [[tr("pt.review.rejectReason"), doc.rejectReason] as [string, string]] : []),
                    ]}
                  />
                  {allowed && (
                    <div className="stack gap8">
                      <Checkbox
                        checked={doc.id in rejected}
                        onChange={(v) =>
                          setRejected((r) => {
                            const next = { ...r };
                            if (v) next[doc.id] = "";
                            else delete next[doc.id];
                            return next;
                          })
                        }
                        label={tr("pt.review.markReject")}
                      />
                      {doc.id in rejected && (
                        <Field label={tr("pt.review.rejectReason")}>
                          <TextInput value={rejected[doc.id] ?? ""} maxLength={200} placeholder={tr("pt.review.rejectPlaceholder")} onChange={(e) => setRejected((r) => ({ ...r, [doc.id]: e.target.value }))} />
                        </Field>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </Card>

        <div className="stack">
          <Card title={tr("pt.review.profile")}>
            <KV
              items={[
                [tr("pt.f.fullName"), p.profile.fullName],
                [tr("pt.f.dob"), p.profile.dateOfBirth ? fmt.plainDate(p.profile.dateOfBirth) : null],
                [tr("pt.f.nationality"), p.profile.nationality],
                [tr("pt.f.languages"), p.profile.languages.join(", ") || null],
                [tr("pt.f.homeArea"), p.profile.homeArea],
                [tr("pt.col.skills"), p.profile.skills.join(", ") || null],
                [tr("pt.col.zones"), p.profile.zoneIds.map((z) => zone(z)).join(", ") || null],
                [tr("pt.f.transport"), p.profile.hasTransport ? tr("c.yes") : tr("c.no")],
                [tr("pt.f.emergency"), p.profile.emergencyContact],
                [tr("c.phone"), p.phone ? fmt.phone(p.phone) : null],
                [tr("pt.f.bank"), p.bank ? `${p.bank.holderName} · ${p.bank.bankName ?? ""} •••• ${p.bank.last4}` : tr("pt.noBank")],
              ]}
            />
          </Card>
          <Card title={tr("pt.review.checks")}>
            <ul className="checks">
              {Object.entries(p.steps).map(([k, ok]) => (
                <li key={k} className={ok ? "ok" : "bad"}>
                  <span aria-hidden><Icon name={ok ? "check" : "x"} size={12} strokeWidth={2.5} /></span> {stepLabel(tr, k)}
                </li>
              ))}
              <li className={(p.quizScore ?? 0) >= 4 ? "ok" : "bad"}>
                <span aria-hidden><Icon name={(p.quizScore ?? 0) >= 4 ? "check" : "x"} size={12} strokeWidth={2.5} /></span> {tr("pt.review.quiz", { score: p.quizScore ?? 0 })}
              </li>
            </ul>
          </Card>
          <Card title={tr("pt.review.decision")}>
            {!allowed && <Notice tone="warn">{tr("c.noPermission")}</Notice>}
            <Field label={tr("pt.review.noteLabel")} hint={tr("pt.review.noteHint")}>
              <TextArea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} disabled={!allowed} />
            </Field>
            <Field label={tr("pt.review.tier")}>
              <Select value={tier} onChange={(e) => setTier(e.target.value)} disabled={!allowed} options={["bronze", "silver", "gold"].map((x) => ({ value: x, label: tierLabel(tr, x) }))} />
            </Field>
            {rejectedList.length > 0 && <Notice tone="warn">{tr("pt.review.docsMarked", { n: rejectedList.length })}</Notice>}
            <div className="row wrap gap8">
              <button className="btn primary" disabled={!allowed || act.busy} onClick={() => setConfirm("approve")}>{tr("pt.review.approve")}</button>
              <button className="btn secondary" disabled={!allowed || act.busy || changesNeedNote} onClick={() => setConfirm("request_changes")}>{tr("pt.review.requestChanges")}</button>
              <button className="btn secondary danger" disabled={!allowed || act.busy || !note.trim()} onClick={() => setConfirm("reject")}>{tr("pt.review.reject")}</button>
            </div>
            <p className="hint">{tr("pt.review.logged")}</p>
          </Card>
        </div>
      </div>

      <Modal
        open={confirm != null}
        title={confirm ? tr(`pt.review.confirm.${confirm}`) : ""}
        onClose={() => setConfirm(null)}
        onSubmit={() => (confirm ? decide(confirm) : undefined)}
        submitLabel={tr("c.confirm")}
        busy={act.busy}
        error={act.error}
        danger={confirm === "reject"}
      >
        <p className="muted">{confirm ? tr(`pt.review.confirmText.${confirm}`, { name: p.name ?? p.code, tier: tierLabel(tr, tier), n: rejectedList.length }) : null}</p>
        {note.trim() && <Notice tone="neutral">{note}</Notice>}
      </Modal>
    </div>
  );
}

function DocBadge({ d }: { d: PartnerDocument }) {
  const tr = useT();
  if (d.status === "rejected") return <Badge tone="bad">{tr("pt.docStatus.rejected")}</Badge>;
  if (d.daysLeft != null && d.daysLeft <= 0) return <Badge tone="bad">{tr("pt.docExpired")}</Badge>;
  if (d.daysLeft != null && d.daysLeft <= 30) return <Badge tone="warn">{tr("pt.daysLeft", { n: d.daysLeft })}</Badge>;
  return <Badge tone={d.status === "approved" ? "ok" : "neutral"}>{tr(`pt.docStatus.${d.status}`)}</Badge>;
}

export { DocBadge };

function stepLabel(tr: ReturnType<typeof useT>, k: string) {
  const known = ["about", "documents", "selfie", "skills", "bank", "training"] as const;
  return (known as readonly string[]).includes(k) ? tr(`pt.step.${k as (typeof known)[number]}`) : k;
}
