"use client";

import * as React from "react";
import Link from "next/link";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useAuthStore } from "@/stores/auth-store";
import {
  fetchPrintFormatsApi,
  previewPrintFormatApi,
  savePrintFormatApi,
  type PrintBankAccount,
  type PrintFormat,
  type PrintFormatType,
} from "@/lib/api/print-formats";

const TYPE_LABELS: Record<string, string> = {
  quote: "Quotation",
  "sales-order": "Sales order",
  "delivery-note": "Delivery note",
  invoice: "Tax invoice",
  "credit-note": "Credit note",
  "debit-note": "Debit note",
  "purchase-request": "Purchase request",
  "purchase-order": "Purchase order",
  grn: "Goods receipt (GRN)",
  bill: "Supplier bill",
  "purchase-credit-note": "Supplier credit note",
  "purchase-debit-note": "Supplier debit note",
  journal: "Journal voucher",
  "customer-statement": "Customer statement",
  "supplier-statement": "Supplier statement",
  "customer-receipt": "Customer receipt",
  "supplier-payment": "Payment voucher",
};

const GROUPS: Array<{ title: string; keys: string[] }> = [
  { title: "Sales", keys: ["quote", "sales-order", "delivery-note", "invoice", "credit-note", "debit-note"] },
  { title: "Purchasing", keys: ["purchase-request", "purchase-order", "grn", "bill", "purchase-credit-note", "purchase-debit-note"] },
  { title: "Accounts", keys: ["customer-statement", "supplier-statement", "customer-receipt", "supplier-payment", "journal"] },
];

const HEADER_LABELS: Record<string, string> = {
  logo: "Company logo",
  address: "Company address",
  phone: "Company phone",
  email: "Company email",
  website: "Company website",
  companyPin: "Company KRA PIN",
  registrationNumber: "Company registration number",
  customerPin: "Customer / supplier KRA PIN",
  customerAddress: "Customer / supplier address",
  shipTo: "Ship-to address",
  reference: "References (Ref, From)",
};

const FOOTER_LABELS: Record<string, string> = {
  totals: "Totals box (total due / goods value)",
  bankDetails: "Bank details",
  terms: "Terms and conditions",
  notes: "Document notes",
  acknowledgement: "Signature and stamp boxes",
  thankYou: "Closing line",
  generatedLine: "“Generated” line",
};

function headerKeysFor(type: PrintFormatType): string[] {
  if (type.kind === "receipt") return ["logo", "address", "phone", "email", "website", "companyPin"];
  if (type.kind === "statement") return ["logo", "address", "phone", "email", "website", "companyPin", "registrationNumber", "customerPin", "customerAddress"];
  return Object.keys(HEADER_LABELS);
}

function footerKeysFor(type: PrintFormatType): string[] {
  if (type.key === "supplier-payment") return ["terms", "thankYou", "generatedLine"];
  if (type.kind === "receipt") return ["bankDetails", "terms", "thankYou", "generatedLine"];
  if (type.kind === "statement") return ["bankDetails", "terms", "thankYou", "generatedLine"];
  return ["totals", "bankDetails", "terms", "notes", ...(type.key === "delivery-note" ? ["acknowledgement"] : []), "thankYou", "generatedLine"];
}

/** The automatic layout as an editable list, so "Choose columns" starts from what prints today. */
function startingColumns(type: PrintFormatType) {
  return type.columns.map((c) => ({ key: c.key, show: c.defaultShow }));
}

function bankLabel(account: PrintBankAccount) {
  return [account.bankName, account.branchName].filter(Boolean).join(", ") + ` · ${account.name} · ${account.accountNumber} (${account.currency})`;
}

export default function PrintFormatsPage() {
  const permissions = useAuthStore((s) => s.permissions);
  const canEdit = permissions.includes("admin.settings") || permissions.includes("*");
  const [types, setTypes] = React.useState<PrintFormatType[]>([]);
  const [bankAccounts, setBankAccounts] = React.useState<PrintBankAccount[]>([]);
  const [selectedKey, setSelectedKey] = React.useState("invoice");
  const [drafts, setDrafts] = React.useState<Record<string, PrintFormat>>({});
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [previewing, setPreviewing] = React.useState(false);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchPrintFormatsApi()
      .then((res) => {
        if (cancelled) return;
        setTypes(res.types);
        setBankAccounts(res.bankAccounts);
        setDrafts(Object.fromEntries(res.types.map((t) => [t.key, t.format])));
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not load print formats."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const type = types.find((t) => t.key === selectedKey);
  const draft = drafts[selectedKey];
  const saved = type?.format;
  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));

  const patch = (next: Partial<PrintFormat>) => setDrafts((prev) => ({ ...prev, [selectedKey]: { ...prev[selectedKey], ...next } }));

  const selectType = (key: string) => {
    setSelectedKey(key);
    setPreviewUrl(null);
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const format = await savePrintFormatApi(selectedKey, draft);
      setTypes((prev) => prev.map((t) => (t.key === selectedKey ? { ...t, format } : t)));
      setDrafts((prev) => ({ ...prev, [selectedKey]: format }));
      toast.success(`${TYPE_LABELS[selectedKey] ?? selectedKey} print format saved.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  const preview = async () => {
    if (!draft) return;
    setPreviewing(true);
    try {
      const blob = await previewPrintFormatApi(selectedKey, draft);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not build the preview.");
    } finally {
      setPreviewing(false);
    }
  };

  const columns = draft?.columns ?? null;
  const moveColumn = (index: number, delta: number) => {
    if (!columns) return;
    const next = [...columns];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    patch({ columns: next });
  };
  const descKey = type?.kind === "statement" ? "description" : "desc";

  return (
    <PageShell>
      <PageHeader
        title="Print formats"
        description="Choose the columns and details each document prints: address, phone, KRA PINs, bank details, terms."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Print formats" }]}
        sticky
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={preview} disabled={!draft || previewing}>
              {previewing ? <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Icons.Eye className="mr-2 h-4 w-4" />}
              Preview
            </Button>
            {canEdit ? (
              <Button size="sm" onClick={save} disabled={!dirty || saving}>
                {saving ? <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save {TYPE_LABELS[selectedKey]?.toLowerCase() ?? ""}
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="grid gap-6 p-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav className="space-y-4" aria-label="Document types">
          {GROUPS.map((group) => (
            <div key={group.title}>
              <div className="mb-1 px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{group.title}</div>
              {group.keys
                .filter((key) => types.some((t) => t.key === key))
                .map((key) => {
                  const t = types.find((row) => row.key === key)!;
                  const custom = JSON.stringify(t.format) !== JSON.stringify(t.defaults);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => selectType(key)}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm ${key === selectedKey ? "bg-muted font-medium" : "hover:bg-muted/60"}`}
                    >
                      <span>{TYPE_LABELS[key] ?? key}</span>
                      {drafts[key] && JSON.stringify(drafts[key]) !== JSON.stringify(t.format) ? (
                        <Badge variant="outline" className="text-[10px]">Unsaved</Badge>
                      ) : custom ? (
                        <Badge variant="secondary" className="text-[10px]">Custom</Badge>
                      ) : null}
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="space-y-6">
          {loading || !type || !draft ? (
            <p className="text-sm text-muted-foreground">{loading ? "Loading print formats…" : "Choose a document type."}</p>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{TYPE_LABELS[type.key] ?? type.key}</CardTitle>
                  <CardDescription>
                    Company name, address, phone and email come from{" "}
                    <Link href="/settings/org" className="underline underline-offset-2">Organization profile</Link>. The KRA / eTIMS block
                    (QR code and CU number) always prints on signed invoices and notes.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  <Label htmlFor="pf-title">Document title</Label>
                  <Input
                    id="pf-title"
                    value={draft.title}
                    onChange={(e) => patch({ title: e.target.value })}
                    placeholder="Standard title"
                    className="max-w-sm"
                    disabled={!canEdit}
                  />
                </CardContent>
              </Card>

              {type.columns.length ? (
                <Card>
                  <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                    <div>
                      <CardTitle className="text-base">Columns</CardTitle>
                      <CardDescription>
                        {columns
                          ? "Tick the columns to print, rename them, and set their order."
                          : "Automatic: the standard columns for this document."}
                      </CardDescription>
                    </div>
                    {canEdit ? (
                      columns ? (
                        <Button size="sm" variant="ghost" onClick={() => patch({ columns: null })}>Use automatic columns</Button>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => patch({ columns: startingColumns(type) })}>Choose columns</Button>
                      )
                    ) : null}
                  </CardHeader>
                  {columns ? (
                    <CardContent>
                      <div className="divide-y rounded-md border">
                        {columns.map((col, index) => {
                          const meta = type.columns.find((c) => c.key === col.key);
                          const locked = col.key === descKey;
                          return (
                            <div key={col.key} className="flex items-center gap-3 px-3 py-2">
                              <Checkbox
                                id={`pf-col-${col.key}`}
                                checked={col.show}
                                disabled={!canEdit || locked}
                                onCheckedChange={(checked) =>
                                  patch({ columns: columns.map((c) => (c.key === col.key ? { ...c, show: checked === true } : c)) })
                                }
                              />
                              <Label htmlFor={`pf-col-${col.key}`} className="w-32 shrink-0 text-sm font-normal">
                                {meta?.label ?? col.key}
                                {col.key === "disc" ? <span className="block text-[11px] text-muted-foreground">only when used</span> : null}
                              </Label>
                              <Input
                                value={col.label ?? ""}
                                onChange={(e) =>
                                  patch({ columns: columns.map((c) => (c.key === col.key ? { ...c, label: e.target.value } : c)) })
                                }
                                placeholder={`Heading: ${meta?.label ?? col.key}`}
                                className="h-8 max-w-xs"
                                disabled={!canEdit || !col.show}
                              />
                              <div className="ml-auto flex">
                                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Move up" disabled={!canEdit || index === 0} onClick={() => moveColumn(index, -1)}>
                                  <Icons.ChevronUp className="h-4 w-4" />
                                </Button>
                                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Move down" disabled={!canEdit || index === columns.length - 1} onClick={() => moveColumn(index, 1)}>
                                  <Icons.ChevronDown className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </CardContent>
                  ) : null}
                </Card>
              ) : null}

              <div className="grid gap-6 xl:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Header details</CardTitle>
                    <CardDescription>Shown at the top when the detail is filled in.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {headerKeysFor(type).map((key) => (
                      <div key={key} className="flex items-center gap-2">
                        <Checkbox
                          id={`pf-h-${key}`}
                          checked={draft.header[key] === true}
                          disabled={!canEdit}
                          onCheckedChange={(checked) => patch({ header: { ...draft.header, [key]: checked === true } })}
                        />
                        <Label htmlFor={`pf-h-${key}`} className="font-normal">{HEADER_LABELS[key]}</Label>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Footer details</CardTitle>
                    <CardDescription>Printed below the totals.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {footerKeysFor(type).map((key) => (
                      <div key={key} className="flex items-center gap-2">
                        <Checkbox
                          id={`pf-f-${key}`}
                          checked={draft.footer[key] === true}
                          disabled={!canEdit}
                          onCheckedChange={(checked) => patch({ footer: { ...draft.footer, [key]: checked === true } })}
                        />
                        <Label htmlFor={`pf-f-${key}`} className="font-normal">{FOOTER_LABELS[key]}</Label>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>

              {footerKeysFor(type).includes("bankDetails") && draft.footer.bankDetails ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Bank details</CardTitle>
                    <CardDescription>
                      Accounts to print, from{" "}
                      <Link href="/treasury/bank-accounts" className="underline underline-offset-2">bank accounts</Link>.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {bankAccounts.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No bank accounts yet. Add one under Treasury → Bank accounts.</p>
                    ) : (
                      bankAccounts.map((account) => (
                        <div key={account.id} className="flex items-center gap-2">
                          <Checkbox
                            id={`pf-b-${account.id}`}
                            checked={draft.bankAccountIds.includes(account.id)}
                            disabled={!canEdit}
                            onCheckedChange={(checked) =>
                              patch({
                                bankAccountIds: checked === true
                                  ? [...draft.bankAccountIds, account.id]
                                  : draft.bankAccountIds.filter((id) => id !== account.id),
                              })
                            }
                          />
                          <Label htmlFor={`pf-b-${account.id}`} className="font-normal">{bankLabel(account)}</Label>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              ) : null}

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Text</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {footerKeysFor(type).includes("terms") ? (
                    <div className="space-y-2">
                      <Label htmlFor="pf-terms">Terms and conditions</Label>
                      <Textarea
                        id="pf-terms"
                        value={draft.terms}
                        onChange={(e) => patch({ terms: e.target.value })}
                        placeholder="e.g. Payment within 30 days. Goods once sold are not returnable."
                        rows={3}
                        disabled={!canEdit}
                      />
                    </div>
                  ) : null}
                  <div className="space-y-2">
                    <Label htmlFor="pf-footer">Closing line</Label>
                    <Input
                      id="pf-footer"
                      value={draft.footerText}
                      onChange={(e) => patch({ footerText: e.target.value })}
                      placeholder={type.kind === "receipt" ? "Thank you for your payment." : "Thank you for your business."}
                      disabled={!canEdit}
                    />
                  </div>
                </CardContent>
              </Card>

              {previewUrl ? (
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0">
                    <div>
                      <CardTitle className="text-base">Preview</CardTitle>
                      <CardDescription>
                        {type.kind === "receipt" ? "Sample figures with your letterhead." : "Your latest document of this type, with the settings above (not saved yet)."}
                      </CardDescription>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => setPreviewUrl(null)}>Close</Button>
                  </CardHeader>
                  <CardContent>
                    <iframe title="Print format preview" src={previewUrl} className="h-[52rem] w-full rounded-md border" />
                  </CardContent>
                </Card>
              ) : null}
            </>
          )}
        </div>
      </div>
    </PageShell>
  );
}
