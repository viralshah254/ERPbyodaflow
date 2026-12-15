"use client";

import * as React from "react";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { APPROVAL_DOCUMENT_TYPES, fetchApprovalPolicyApi, saveApprovalPolicyApi, type ApprovalPolicyRule } from "@/lib/api/approval-policy";
import { fetchRolesApi, fetchUsersApi } from "@/lib/api/users-roles";
import type { UserRow } from "@/lib/types/users-roles";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { fetchApprovalSwitchesApi, saveApprovalSwitchesApi } from "@/lib/api/customer-returns";
import { useHasPermission } from "@/lib/rbac/use-write-guard";

function CreditNoteApprovalSwitch() {
  const canEdit = useHasPermission("admin.settings");
  const [on, setOn] = React.useState<boolean | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    void fetchApprovalSwitchesApi()
      .then((r) => setOn(r.creditNoteApproval))
      .catch(() => setOn(null));
  }, []);
  if (on === null) return null;
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Credit notes need approval</CardTitle>
        <CardDescription>
          When on, a sales credit note goes Draft → Pending approval → Approved → Posted, and nobody approves their own.
          Credit notes for SFA customer returns are sent for approval automatically once the warehouse has verified the goods.
          Add a rule below for document type &quot;credit-note&quot; to set amount limits or a named approver.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-center gap-3">
        <Switch
          checked={on}
          disabled={!canEdit || busy}
          aria-label="Credit notes need approval"
          onCheckedChange={async (next) => {
            setBusy(true);
            try {
              const saved = await saveApprovalSwitchesApi({ creditNoteApproval: next });
              setOn(saved.creditNoteApproval);
              toast.success(saved.creditNoteApproval ? "Credit notes now need approval." : "Credit notes no longer need approval.");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not save.");
            } finally {
              setBusy(false);
            }
          }}
        />
        <span className="text-sm">{on ? "On" : "Off"}</span>
        {!canEdit ? <span className="text-xs text-muted-foreground">Only admins can change this.</span> : null}
      </CardContent>
    </Card>
  );
}

export default function ApprovalPolicyPage() {
  const [rules, setRules] = React.useState<ApprovalPolicyRule[]>([]);
  const [version, setVersion] = React.useState(1);
  const [users, setUsers] = React.useState<UserRow[]>([]);
  const [roles, setRoles] = React.useState<Array<{ id: string; name: string }>>([]);
  React.useEffect(() => {
    // Roles only feed the optional "approver roles" choice; the policy still loads without them.
    Promise.resolve()
      .then(() => fetchRolesApi())
      .then((rows) => setRoles((rows ?? []).map((r) => ({ id: r.id, name: r.name })).sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setRoles([]));
  }, []);
  const updateRule = (index: number, patch: Partial<ApprovalPolicyRule>) =>
    setRules((current) => current.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)));
  const [saving, setSaving] = React.useState(false);

  const [ready, setReady] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    setReady(false);
    setLoadError(null);
    try {
      const [payload, nextUsers] = await Promise.all([fetchApprovalPolicyApi(), fetchUsersApi()]);
      setRules(payload.rules ?? []);
      setVersion(payload.version);
      setUsers(nextUsers.filter((user) => user.status === "ACTIVE"));
      setReady(true);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Failed to load approval policy.");
    }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  return (
    <PageShell>
      <PageHeader
        title="Approval rules"
        description="Configure maker-checker rules by document type, amount threshold, and branch."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Approval policy" }]}
        sticky
        showCommandHint
        actions={
          <Button
            disabled={saving || !ready}
            data-tutorial-hint="approval-policy-save"
            onClick={async () => {
              if (!ready) return;
              try {
                setSaving(true);
                const saved = await saveApprovalPolicyApi(version, rules);
                setRules(saved.rules);
                setVersion(saved.version);
                toast.success(`Approval policy v${saved.version} saved.`);
              } catch (error) {
                toast.error(
                  error instanceof Error
                    ? error.message
                    : "Failed to save approval policy.",
                );
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        }
      />
      <div className="p-6">
        <CreditNoteApprovalSwitch />
        {loadError ? <div role="alert" className="mb-4 rounded border border-destructive p-3">
          <p>Approval policy is unavailable. Changes cannot be saved.</p>
          <p className="text-sm">{loadError}</p>
          <Button variant="outline" onClick={() => void load()}>Retry loading policy</Button>
        </div> : !ready ? <p role="status" className="mb-4">Loading approval policy…</p> : null}
        <fieldset disabled={!ready || saving}>
        <Card data-tutorial-hint="approval-policy-rules">
          <CardHeader>
            <CardTitle>Rules · version {version}</CardTitle>
            <CardDescription>First matching rule with the highest amount threshold is applied.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {rules.map((rule, index) => (
              <div key={rule.id || index} className="grid gap-3 rounded border p-3 md:grid-cols-2">
                <select
                  aria-label="Document type"
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  value={rule.documentType}
                  onChange={(event) => updateRule(index, { documentType: event.target.value })}
                >
                  {APPROVAL_DOCUMENT_TYPES.some((t) => t.value === rule.documentType) ? null : (
                    <option value={rule.documentType}>{rule.documentType}</option>
                  )}
                  {APPROVAL_DOCUMENT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <Input
                  placeholder="Rule name (optional), e.g. Credit notes over 50,000"
                  aria-label="Rule name"
                  value={rule.label ?? ""}
                  onChange={(event) => updateRule(index, { label: event.target.value })}
                />
                <Input
                  placeholder="Min amount"
                  type="number"
                  value={rule.minAmount ?? 0}
                  onChange={(event) => {
                    const updated = [...rules];
                    updated[index] = { ...updated[index], minAmount: Number(event.target.value) };
                    setRules(updated);
                  }}
                />
                <Input
                  placeholder="Branch ID (optional)"
                  value={rule.branchId ?? ""}
                  onChange={(event) => {
                    const updated = [...rules];
                    updated[index] = { ...updated[index], branchId: event.target.value || undefined };
                    setRules(updated);
                  }}
                />
                <select
                  aria-label="Designated approver"
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                  value={rule.designatedApproverId ?? ""}
                  onChange={(event) => {
                    const updated = [...rules];
                    updated[index] = { ...updated[index], designatedApproverId: event.target.value || undefined };
                    setRules(updated);
                  }}
                >
                  <option value="">Any authorized approver</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {[user.firstName, user.lastName].filter(Boolean).join(" ") || user.email}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-sm">
                  Approvals needed
                  <select
                    aria-label="Approvals needed"
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    value={rule.designatedApproverId ? 1 : rule.requiredApprovals ?? 1}
                    disabled={Boolean(rule.designatedApproverId)}
                    onChange={(event) => updateRule(index, { requiredApprovals: Number(event.target.value) })}
                  >
                    <option value={1}>1 approver</option>
                    <option value={2}>2 different approvers</option>
                    <option value={3}>3 different approvers</option>
                  </select>
                  {rule.designatedApproverId ? (
                    <span className="text-xs text-muted-foreground">A named approver decides alone.</span>
                  ) : null}
                </label>
                {roles.length ? (
                  <div className="space-y-1 md:col-span-2">
                    <p className="text-sm">
                      Who may approve{" "}
                      <span className="text-muted-foreground">
                        {rule.approverRoleIds?.length ? "(only these roles)" : "(any role with the approve permission)"}
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {roles.map((role) => (
                        <label key={role.id} className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={rule.approverRoleIds?.includes(role.id) ?? false}
                            onCheckedChange={(checked) => {
                              const current = rule.approverRoleIds ?? [];
                              updateRule(index, {
                                approverRoleIds: checked === true ? [...current, role.id] : current.filter((id) => id !== role.id),
                              });
                            }}
                          />
                          {role.name}
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-5">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={rule.makerCheckerRequired !== false}
                      onCheckedChange={(checked) => {
                        const updated = [...rules];
                        updated[index] = { ...updated[index], makerCheckerRequired: checked === true };
                        setRules(updated);
                      }}
                    />
                    Maker-checker required
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={rule.isActive !== false}
                      onCheckedChange={(checked) => {
                        const updated = [...rules];
                        updated[index] = { ...updated[index], isActive: checked === true };
                        setRules(updated);
                      }}
                    />
                    Active
                  </label>
                </div>
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setRules(rules.filter((_, ruleIndex) => ruleIndex !== index))}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            ))}
            <Button
              variant="outline"
              data-tutorial-hint="approval-policy-add"
              onClick={() =>
                setRules([
                  ...rules,
                  {
                    id: `rule-${Date.now()}`,
                    documentType: "credit-note",
                    minAmount: 0,
                    makerCheckerRequired: true,
                    requiredApprovals: 1,
                    isActive: true,
                  },
                ])
              }
            >
              Add rule
            </Button>
          </CardContent>
        </Card>
        </fieldset>
      </div>
    </PageShell>
  );
}
