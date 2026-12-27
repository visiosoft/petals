import { useState } from "react";
import { api } from "../auth";
import { Field, Select, TextArea } from "../components/Field";
import { Modal } from "../components/Modal";
import { Table, type Column } from "../components/Table";
import { Badge, Card, ErrorText, KV, PageHeader, Tabs, type Tone } from "../components/ui";
import { useFmt } from "../format";
import { useAction, useApi, useInterval } from "../hooks";
import { useT } from "../strings";

type Status = "new" | "contacted" | "done";
interface Consultation {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  service: string | null;
  bestTime: string | null;
  message: string | null;
  status: Status;
  handledNote: string | null;
  createdAt: string;
}

const STATUSES: Status[] = ["new", "contacted", "done"];
const TONE: Record<Status, Tone> = { new: "info", contacted: "warn", done: "ok" };

export function ConsultationsPage() {
  const tr = useT();
  const fmt = useFmt();
  const list = useApi<Consultation[]>("/v1/admin/consultations");
  useInterval(() => void list.reload(), 30_000);
  const [tab, setTab] = useState<Status | "all">("new");
  const [open, setOpen] = useState<Consultation | null>(null);

  const count = (s: Status) => list.data?.filter((r) => r.status === s).length ?? null;
  const rows = list.data && (tab === "all" ? list.data : list.data.filter((r) => r.status === tab));
  const badge = (s: Status) => <Badge tone={TONE[s]}>{tr(`cons.tab.${s}`)}</Badge>;
  const phone = (p: string) => <a href={`tel:${p.replace(/[^\d+]/g, "")}`}>{p}</a>;

  const cols: Column<Consultation>[] = [
    { key: "received", header: tr("cons.received"), render: (r) => fmt.dateTime(r.createdAt) },
    { key: "name", header: tr("cons.name"), render: (r) => <span className="strong">{r.name}</span> },
    { key: "phone", header: tr("cons.phone"), render: (r) => phone(r.phone) },
    { key: "service", header: tr("cons.service"), wrap: true, render: (r) => r.service ?? "—" },
    { key: "bestTime", header: tr("cons.bestTime"), render: (r) => r.bestTime ?? "—" },
    { key: "status", header: tr("c.status"), render: (r) => badge(r.status) },
    { key: "open", header: "", align: "right", render: (r) => <button className="btn ghost xs" onClick={() => setOpen(r)}>{tr("cons.open")}</button> },
  ];

  return (
    <div className="page">
      <PageHeader title={tr("cons.title")} subtitle={list.data ? tr("cons.subtitle", { n: count("new") ?? 0 }) : undefined} />
      <Card>
        <Tabs<Status | "all">
          tabs={[...STATUSES.map((s) => ({ key: s, label: tr(`cons.tab.${s}`), count: count(s) })), { key: "all" as const, label: tr("cons.tab.all") }]}
          value={tab}
          onChange={setTab}
        />
        <ErrorText error={list.error} onRetry={() => void list.reload()} />
        <Table columns={cols} rows={rows} loading={list.loading && !list.data} rowKey={(r) => r.id} empty={<p className="muted small">{tr("cons.empty")}</p>} />
      </Card>
      {open && <RequestDialog request={open} phone={phone} onClose={() => setOpen(null)} onSaved={() => void list.reload()} />}
    </div>
  );
}

function RequestDialog({ request, phone, onClose, onSaved }: { request: Consultation; phone: (p: string) => React.ReactNode; onClose: () => void; onSaved: () => void }) {
  const tr = useT();
  const fmt = useFmt();
  const act = useAction();
  const [status, setStatus] = useState<Status>(request.status);
  const [note, setNote] = useState(request.handledNote ?? "");

  return (
    <Modal
      open
      title={request.name}
      onClose={onClose}
      error={act.error}
      busy={act.busy}
      submitLabel={tr("c.save")}
      onSubmit={() =>
        act.run(
          () => api.patch<Consultation>(`/v1/admin/consultations/${request.id}`, { status, handledNote: note.trim() || null }),
          () => {
            onSaved();
            onClose();
          },
        )
      }
    >
      <KV
        items={[
          [tr("cons.received"), fmt.dateTime(request.createdAt)],
          [tr("cons.phone"), phone(request.phone)],
          [tr("cons.email"), request.email ?? "—"],
          [tr("cons.service"), request.service ?? "—"],
          [tr("cons.bestTime"), request.bestTime ?? "—"],
          [tr("cons.message"), request.message ?? "—"],
        ]}
      />
      <Field label={tr("c.status")}>
        <Select value={status} onChange={(e) => setStatus(e.target.value as Status)} options={STATUSES.map((s) => ({ value: s, label: tr(`cons.tab.${s}`) }))} />
      </Field>
      <Field label={tr("cons.note")}>
        <TextArea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}
