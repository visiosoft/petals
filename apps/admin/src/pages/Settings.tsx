import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { ADMIN_PERMISSIONS, ADMIN_ROLES, REFUND_LIMIT_FILS, type AdminPermission, type AdminRole } from "@petals/shared";
import type { MessageKey } from "@petals/i18n";
import { api, useAuth } from "../auth";
import type { AuditRow, SettingsMap, StaffMember } from "../api/types";
import { Field, FormGrid, PasswordInput, Select, TextInput } from "../components/Field";
import { Modal } from "../components/Modal";
import { Table, type Column } from "../components/Table";
import { Icon } from "../components/Icon";
import { Badge, Card, ErrorText, Loading, Notice, PageHeader, Tabs } from "../components/ui";
import { useFmt } from "../format";
import { useAction, useApi, usePermission } from "../hooks";
import { useLocale } from "../locale";
import { useT, type StringKey } from "../strings";
import { SettingsForm } from "./config/SettingsForm";
import { TrustForm } from "./config/TrustForm";
import "../styles/config.css";

type Tab = "staff" | "cancellation" | "booking" | "referral" | "company" | "trust" | "integrations" | "audit";
const TABS: Tab[] = ["staff", "cancellation", "booking", "referral", "company", "trust", "integrations", "audit"];

export function SettingsPage() {
  const tr = useT();
  const { isSuper } = usePermission();
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab") as Tab | null;
  const tab: Tab = raw && TABS.includes(raw) ? raw : "staff";
  const settings = useApi<SettingsMap>("/v1/admin/settings");
  const s = settings.data;
  const save = <K extends keyof SettingsMap>(k: K) => (v: SettingsMap[K]) => settings.setData({ ...s!, [k]: v });

  const settingsTab = tab !== "staff" && tab !== "audit" && tab !== "integrations";

  return (
    <div className="page">
      <PageHeader title={tr("set.title")} />
      <Tabs tabs={TABS.map((k) => ({ key: k, label: tr(`set.tab.${k}` as StringKey) }))} value={tab} onChange={(k) => setParams(k === "staff" ? {} : { tab: k })} />
      {settingsTab && !isSuper && <Notice tone="warn">{tr("set.readOnly")}</Notice>}
      {settingsTab && <ErrorText error={settings.error} onRetry={() => void settings.reload()} />}
      {settingsTab && !s && settings.loading && <Loading />}

      {tab === "staff" && <StaffTab />}
      {tab === "audit" && <AuditTab />}
      {tab === "integrations" && <IntegrationsTab />}

      {tab === "cancellation" && s && (
        <Card title={tr("set.cancel.title")}>
          <p className="muted small">{tr("set.cancel.hint")}</p>
          <SettingsForm
            settingsKey="cancellation"
            value={s.cancellation}
            canEdit={isSuper}
            onSaved={save("cancellation")}
            fields={[
              { name: "freeHoursBefore", label: tr("set.cancel.freeHours"), kind: "int" },
              { name: "lateFeeFils", label: tr("set.cancel.lateFee"), kind: "money" },
              { name: "onTheWayPercentBps", label: tr("set.cancel.onTheWay"), kind: "pct" },
              { name: "partnerLateMinutes", label: tr("set.cancel.lateMinutes"), kind: "int" },
              { name: "partnerLateCreditFils", label: tr("set.cancel.lateCredit"), kind: "money" },
            ]}
          />
        </Card>
      )}

      {tab === "booking" && s && (
        <div className="grid two">
          <Card title={tr("set.booking.title")}>
            <SettingsForm
              settingsKey="booking"
              value={s.booking}
              canEdit={isSuper}
              onSaved={save("booking")}
              fields={[
                { name: "unpaidHoldMinutes", label: tr("set.booking.hold"), kind: "int", hint: tr("set.booking.holdHint") },
                { name: "autoCloseHours", label: tr("set.booking.autoClose"), kind: "int" },
                { name: "checkInRadiusM", label: tr("set.booking.radius"), kind: "feet" },
                { name: "minLeadHours", label: tr("set.booking.lead"), kind: "int" },
              ]}
            />
          </Card>
          <Card title={tr("set.pay.title")}>
            <SettingsForm
              settingsKey="partnerPay"
              value={s.partnerPay}
              canEdit={isSuper}
              onSaved={save("partnerPay")}
              fields={[
                { name: "lateDeductionFils", label: tr("set.pay.deduction"), kind: "money" },
                { name: "lateGraceMinutes", label: tr("set.pay.grace"), kind: "int" },
              ]}
            />
          </Card>
        </div>
      )}

      {tab === "referral" && s && (
        <Card title={tr("set.ref.title")}>
          <SettingsForm
            settingsKey="referral"
            value={s.referral}
            canEdit={isSuper}
            cols={3}
            onSaved={save("referral")}
            fields={[
              { name: "friendDiscountFils", label: tr("set.ref.friend"), kind: "money" },
              { name: "referrerCreditFils", label: tr("set.ref.referrer"), kind: "money" },
              { name: "bonusAfter", label: tr("set.ref.bonus"), kind: "int" },
            ]}
          />
        </Card>
      )}

      {tab === "trust" && s && (
        <Card title={tr("set.trust.title")}>
          <p className="muted small">{tr("set.trust.hint")}</p>
          <TrustForm value={s.trust} canEdit={isSuper} onSaved={save("trust")} />
        </Card>
      )}

      {tab === "company" && s && (
        <Card title={tr("set.co.title")}>
          <SettingsForm
            settingsKey="company"
            value={s.company}
            canEdit={isSuper}
            onSaved={save("company")}
            fields={[
              { name: "name", label: tr("set.co.name"), kind: "text" },
              { name: "trn", label: tr("set.co.taxId"), kind: "text" },
              { name: "address", label: tr("set.co.address"), kind: "text" },
              { name: "supportPhone", label: tr("set.co.phone"), kind: "text" },
            ]}
          />
        </Card>
      )}
    </div>
  );
}

const MIN_PASSWORD = 12; // same rule as the server

// ── Staff and roles ──────────────────────────────────────────────────────────
function StaffTab() {
  const tr = useT();
  const fmt = useFmt();
  const { t } = useLocale();
  const { can, userId } = usePermission();
  const canManage = can("admins.manage");
  const staff = useApi<StaffMember[]>("/v1/admin/staff");
  const act = useAction();
  const [inviting, setInviting] = useState(false);
  const { signOut } = useAuth();
  const [changingPassword, setChangingPassword] = useState(false);
  const [changingEmail, setChangingEmail] = useState(false);
  const [turningOff, setTurningOff] = useState<StaffMember | null>(null);
  const [created, setCreated] = useState<{ name: string; email: string; temporaryPassword?: string; emailed: boolean } | null>(null);
  const roleLabel = (r: AdminRole) => t(`admin.role.${r}` as MessageKey);

  const patch = (id: string, body: { adminRole?: AdminRole; disabled?: boolean }) => act.run(() => api.patch(`/v1/admin/staff/${id}`, body), () => staff.reload());

  const remove = (m: StaffMember) => {
    if (window.confirm(tr("set.deleteConfirm", { name: m.name ?? m.email ?? "", email: m.email ?? "" }))) void act.run(() => api.del(`/v1/admin/staff/${m.id}`), () => staff.reload());
  };
  const turnOn = () => act.run(() => api.put("/v1/admin/me/2fa", { enabled: true }), () => staff.reload());

  const cols: Column<StaffMember>[] = [
    {
      key: "name",
      header: tr("c.name"),
      render: (m) => (
        <div>
          <div className="strong">
            {m.name ?? "—"} {m.id === userId && <span className="muted small">{tr("set.you")}</span>}
          </div>
          <div className="muted small">{m.email}</div>
          {m.id === userId && (
            <div className="row gap8">
              <button className="btn xs secondary" onClick={() => setChangingEmail(true)}>
                {tr("set.emailChange")}
              </button>
              <button className="btn xs secondary" onClick={() => setChangingPassword(true)}>
                {tr("set.passwordChange")}
              </button>
            </div>
          )}
        </div>
      ),
    },
    {
      key: "role",
      header: tr("set.role"),
      render: (m) =>
        canManage && m.id !== userId ? (
          <Select value={m.adminRole} disabled={act.busy} onChange={(e) => void patch(m.id, { adminRole: e.target.value as AdminRole })} options={ADMIN_ROLES.map((r) => ({ value: r, label: roleLabel(r) }))} style={{ height: 36, width: 170 }} />
        ) : (
          roleLabel(m.adminRole)
        ),
    },
    { key: "2fa", header: tr("set.twoFactor"), render: (m) => (
        <div className="row gap8">
          {m.twoFactor ? <Badge tone="ok">{tr("set.2faOn")}</Badge> : <Badge tone="warn">{tr(m.twoFactorOff ? "set.2faTurnedOff" : "set.2faOff")}</Badge>}
          {m.id === userId && (
            <button className="btn xs secondary" disabled={act.busy} onClick={() => (m.twoFactorOff ? void turnOn() : setTurningOff(m))}>
              {tr(m.twoFactorOff ? "set.2faTurnOn" : "set.2faTurnOff")}
            </button>
          )}
        </div>
      ),
    },
    { key: "status", header: tr("c.status"), render: (m) => (m.status === "suspended" ? <Badge tone="bad">{tr("set.disabled")}</Badge> : <Badge tone="ok">{tr("c.active")}</Badge>) },
    { key: "last", header: tr("set.lastActive"), render: (m) => (m.lastLoginAt ? fmt.dateTime(m.lastLoginAt) : tr("set.invitedOn", { date: fmt.date(m.createdAt) })) },
    ...(canManage
      ? [
          {
            key: "act",
            header: "",
            align: "right" as const,
            render: (m: StaffMember) =>
              m.id === userId ? null : (
                <div className="row gap8" style={{ justifyContent: "flex-end" }}>
                  <button className="btn xs secondary" disabled={act.busy} onClick={() => void patch(m.id, { disabled: m.status !== "suspended" })}>
                    {m.status === "suspended" ? tr("set.enable") : tr("set.disable")}
                  </button>
                  <button className="btn xs secondary danger" disabled={act.busy} onClick={() => remove(m)}>
                    {tr("set.delete")}
                  </button>
                </div>
              ),
          },
        ]
      : []),
  ];

  const perms = Object.keys(ADMIN_PERMISSIONS) as AdminPermission[];

  return (
    <>
      <Card
        title={tr("set.staff", { n: staff.data?.length ?? 0 })}
        actions={
          canManage && (
            <button className="btn primary small" onClick={() => setInviting(true)}>
              <Icon name="plus" size={16} />{tr("set.invite")}
            </button>
          )
        }
      >
        {!canManage && <Notice tone="info">{tr("set.staffReadOnly")}</Notice>}
        <ErrorText error={staff.error ?? act.error} onRetry={staff.error ? () => void staff.reload() : undefined} />
        <Table columns={cols} rows={staff.data} loading={staff.loading} rowKey={(m) => m.id} empty={<p className="muted small">{tr("set.noStaff")}</p>} />
      </Card>

      <Card title={tr("set.matrix")}>
        <div className="table-wrap">
          <table className="table compact matrix">
            <thead>
              <tr>
                <th>{tr("set.permission")}</th>
                {ADMIN_ROLES.map((r) => (
                  <th key={r}>{roleLabel(r)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {perms.map((p) => (
                <tr key={p}>
                  <td>{tr(`set.perm.${p}` as StringKey)}</td>
                  {ADMIN_ROLES.map((r) => (
                    <td key={r}>{(ADMIN_PERMISSIONS[p] as readonly AdminRole[]).includes(r) ? <span className="strong" style={{ color: "var(--color-success-fg)" }}><Icon name="check" size={16} strokeWidth={2.5} /></span> : <span className="muted">—</span>}</td>
                  ))}
                </tr>
              ))}
              <tr>
                <td>{tr("set.refundLimit")}</td>
                {ADMIN_ROLES.map((r) => {
                  const lim = REFUND_LIMIT_FILS[r];
                  return <td key={r}>{lim == null ? tr("set.any") : tr("set.upTo", { amount: fmt.money(lim) })}</td>;
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {inviting && (
        <InviteDialog
          onClose={() => setInviting(false)}
          onCreated={(c) => {
            setInviting(false);
            setCreated(c);
            void staff.reload();
          }}
        />
      )}
      {changingPassword && <ChangePasswordDialog onClose={() => setChangingPassword(false)} onDone={() => void signOut()} />}
      {changingEmail && (
        <ChangeEmailDialog
          onClose={() => setChangingEmail(false)}
          onDone={() => {
            setChangingEmail(false);
            void staff.reload();
          }}
        />
      )}
      {turningOff && (
        <TurnOffTwoFactorDialog
          needsCode={turningOff.twoFactor}
          onClose={() => setTurningOff(null)}
          onDone={() => {
            setTurningOff(null);
            void staff.reload();
          }}
        />
      )}
      {created && <TempPasswordDialog created={created} onClose={() => setCreated(null)} />}
    </>
  );
}

function TurnOffTwoFactorDialog({ needsCode, onClose, onDone }: { needsCode: boolean; onClose: () => void; onDone: () => void }) {
  const tr = useT();
  const act = useAction();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const submit = () => void act.run(() => api.put("/v1/admin/me/2fa", { enabled: false, password, code: code.trim() || undefined }), onDone);

  return (
    <Modal open title={tr("set.2faOffTitle")} onClose={onClose} onSubmit={submit} submitLabel={tr("set.2faTurnOff")} busy={act.busy} error={act.error} danger submitDisabled={!password || (needsCode && code.trim().length < 6)}>
      <Notice tone="warn">{tr("set.2faOffWarn")}</Notice>
      <FormGrid cols={1}>
        <Field label={tr("set.2faPassword")}>
          <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {needsCode && (
          <Field label={tr("set.2faCode")}>
            <TextInput inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
        )}
      </FormGrid>
    </Modal>
  );
}

function ChangePasswordDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const tr = useT();
  const act = useAction();
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNext] = useState("");
  const [again, setAgain] = useState("");

  function submit() {
    if (newPassword.length < MIN_PASSWORD) return act.setError(tr("set.passwordShort", { n: MIN_PASSWORD }));
    if (newPassword !== again) return act.setError(tr("set.passwordMismatch"));
    void act.run(() => api.put("/v1/admin/me/password", { currentPassword, newPassword }), onDone);
  }

  return (
    <Modal open title={tr("set.passwordChange")} onClose={onClose} onSubmit={submit} submitLabel={tr("set.passwordSave")} busy={act.busy} error={act.error} submitDisabled={!currentPassword || !newPassword || !again}>
      <Notice tone="info">{tr("set.passwordNote", { n: MIN_PASSWORD })}</Notice>
      <FormGrid cols={1}>
        <Field label={tr("set.passwordCurrent")}>
          <PasswordInput autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label={tr("set.passwordNew")}>
          <PasswordInput autoComplete="new-password" value={newPassword} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label={tr("set.passwordAgain")}>
          <PasswordInput autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  );
}

function ChangeEmailDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const tr = useT();
  const act = useAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  function submit() {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return act.setError(tr("set.emailInvalid"));
    void act.run(() => api.put("/v1/admin/me/email", { email: email.trim().toLowerCase(), password }), onDone);
  }

  return (
    <Modal open title={tr("set.emailChange")} onClose={onClose} onSubmit={submit} submitLabel={tr("set.emailSave")} busy={act.busy} error={act.error} submitDisabled={!email || !password}>
      <Notice tone="info">{tr("set.emailNote")}</Notice>
      <FormGrid cols={1}>
        <Field label={tr("set.emailNew")}>
          <TextInput type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label={tr("set.passwordCurrent")}>
          <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  );
}

function InviteDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (c: { name: string; email: string; temporaryPassword?: string; emailed: boolean }) => void }) {
  const tr = useT();
  const { t } = useLocale();
  const act = useAction();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AdminRole>("ops");

  async function submit() {
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) return act.setError(tr("set.inviteInvalid"));
    await act.run(
      () => api.post<{ id: string; email: string; temporaryPassword?: string; emailed: boolean }>("/v1/admin/staff", { name: name.trim(), email: email.trim().toLowerCase(), adminRole: role }),
      (r) => onCreated({ name: name.trim(), email: r.email, temporaryPassword: r.temporaryPassword, emailed: r.emailed }),
    );
  }

  return (
    <Modal open title={tr("set.inviteTitle")} onClose={onClose} onSubmit={submit} submitLabel={tr("set.inviteSubmit")} busy={act.busy} error={act.error}>
      <FormGrid cols={1}>
        <Field label={tr("c.name")}>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tr("c.email")}>
          <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label={tr("set.role")}>
          <Select value={role} onChange={(e) => setRole(e.target.value as AdminRole)} options={ADMIN_ROLES.map((r) => ({ value: r, label: t(`admin.role.${r}` as MessageKey) }))} />
        </Field>
      </FormGrid>
    </Modal>
  );
}

function TempPasswordDialog({ created, onClose }: { created: { name: string; email: string; temporaryPassword?: string; emailed: boolean }; onClose: () => void }) {
  const tr = useT();
  const [copied, setCopied] = useState(false);
  return (
    <Modal
      open
      title={tr("set.tempTitle")}
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={onClose}>
          {tr("set.done")}
        </button>
      }
    >
      {created.emailed ? (
        <Notice tone="info">{tr("set.linkEmailed", { email: created.email })}</Notice>
      ) : (
        <>
          <Notice tone="warn">{tr("set.tempWarn")}</Notice>
          <p>{tr("set.tempBody", { name: created.name, email: created.email })}</p>
          <div className="row gap8">
            <div className="secret-box grow">{created.temporaryPassword}</div>
            <button
              className="btn secondary small"
              onClick={() =>
                void navigator.clipboard.writeText(created.temporaryPassword ?? "").then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }
            >
              {copied ? tr("c.copied") : tr("c.copy")}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

// ── Audit log ────────────────────────────────────────────────────────────────
function AuditTab() {
  const tr = useT();
  const fmt = useFmt();
  const audit = useApi<AuditRow[]>("/v1/admin/audit");
  const [filter, setFilter] = useState("");

  const details = (meta: unknown) => {
    if (meta == null) return "";
    const s = JSON.stringify(meta);
    return s.length > 140 ? `${s.slice(0, 140)}…` : s;
  };

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!audit.data || !q) return audit.data;
    return audit.data.filter(({ a, actor }) => [a.action, a.entity, a.entityId, actor, a.actorRole, JSON.stringify(a.meta ?? "")].some((v) => v?.toLowerCase().includes(q)));
  }, [audit.data, filter]);

  const cols: Column<AuditRow>[] = [
    { key: "at", header: tr("set.audit.when"), render: ({ a }) => fmt.dateTime(a.at) },
    { key: "actor", header: tr("set.audit.actor"), render: ({ a, actor }) => actor ?? (a.actorRole ? a.actorRole : tr("set.audit.system")) },
    { key: "action", header: tr("set.audit.action"), render: ({ a }) => <span className="mono">{a.action}</span> },
    { key: "entity", header: tr("set.audit.entity"), render: ({ a }) => (a.entity ? <span className="small">{a.entity}{a.entityId ? <span className="muted"> · {a.entityId.slice(0, 8)}</span> : null}</span> : "—") },
    { key: "meta", header: tr("set.audit.details"), wrap: true, render: ({ a }) => <span className="mono small muted">{details(a.meta)}</span> },
  ];

  return (
    <Card
      title={tr("set.audit.title")}
      actions={<TextInput className="search" style={{ width: 280, height: 40 }} placeholder={tr("set.audit.filter")} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={tr("set.audit.filter")} />}
    >
      <ErrorText error={audit.error} onRetry={() => void audit.reload()} />
      <Table columns={cols} rows={rows} loading={audit.loading} rowKey={({ a }) => a.id} maxHeight={640} />
    </Card>
  );
}

function IntegrationsTab() {
  const tr = useT();
  const { isSuper } = usePermission();
  const status = useApi<{ connected: boolean; email?: string }>("/v1/admin/integrations/google");
  const act = useAction();
  const [params] = useSearchParams();
  const flag = params.get("google");

  const connect = () =>
    void act.run(
      () => api.get<{ url: string }>("/v1/admin/integrations/google/connect-url"),
      ({ url }) => {
        window.location.href = url;
      },
    );
  const disconnect = () => void act.run(() => api.del("/v1/admin/integrations/google"), () => status.reload());

  return (
    <Card title={tr("set.int.title")}>
      <p className="muted small">{tr("set.int.hint")}</p>
      {!isSuper && <Notice tone="warn">{tr("set.readOnly")}</Notice>}
      {flag === "connected" && <Notice tone="ok">{tr("set.int.justConnected")}</Notice>}
      {flag === "error" && <Notice tone="warn">{tr("set.int.connectFailed")}</Notice>}
      <ErrorText error={status.error ?? act.error} onRetry={() => void status.reload()} />
      {status.loading && <Loading />}
      {status.data && (
        <div className="integration-row">
          <div>
            <strong>{tr("set.int.google")}</strong>
            <p className="muted small">{status.data.connected ? tr("set.int.connectedAs", { email: status.data.email! }) : tr("set.int.notConnected")}</p>
          </div>
          {isSuper &&
            (status.data.connected ? (
              <button type="button" className="btn secondary" disabled={act.busy} onClick={disconnect}>
                {tr("set.int.disconnect")}
              </button>
            ) : (
              <button type="button" className="btn primary" disabled={act.busy} onClick={connect}>
                {tr("set.int.connect")}
              </button>
            ))}
        </div>
      )}
    </Card>
  );
}
