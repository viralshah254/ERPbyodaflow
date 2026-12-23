"use client";

/**
 * Settings → Email templates (feature flag emailTemplates).
 * Per document type, one or more templates: a name, a subject and a message with
 * {{placeholders}}. The default one opens in the send dialog; the sender can switch or edit.
 */
import * as React from "react";
import * as Icons from "lucide-react";
import { toast } from "sonner";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useAuthStore } from "@/stores/auth-store";
import { useOrgContextStore } from "@/stores/orgContextStore";
import {
  fetchEmailTemplatesApi,
  saveEmailTemplatesApi,
  type EmailTemplateRow,
  type EmailTemplatesSettings,
} from "@/lib/api/documents";
import { cn } from "@/lib/utils";

type Row = EmailTemplateRow & { key: string };
let rowSeq = 0;
const withKey = (t: EmailTemplateRow): Row => ({ ...t, key: t.id ?? `new-${++rowSeq}` });

export default function EmailTemplatesPage() {
  const enabled = useOrgContextStore((s) => s.featureFlags.emailTemplates === true);
  const permissions = useAuthStore((s) => s.permissions);
  const canEdit = permissions.includes("admin.settings") || permissions.includes("*");
  const [settings, setSettings] = React.useState<EmailTemplatesSettings | null>(null);
  const [rows, setRows] = React.useState<Row[]>([]);
  const [saved, setSaved] = React.useState("[]");
  const [docType, setDocType] = React.useState("invoice");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const focused = React.useRef<{ key: string; field: "subject" | "body"; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);

  React.useEffect(() => {
    if (!enabled) return;
    let current = true;
    fetchEmailTemplatesApi()
      .then((data) => {
        if (!current) return;
        setSettings(data);
        const loaded = data.templates.map(withKey);
        setRows(loaded);
        setSaved(JSON.stringify(data.templates));
      })
      .catch((e: Error) => current && setError(e.message));
    return () => { current = false; };
  }, [enabled]);

  const strip = (list: Row[]) => list.map(({ key: _key, ...t }) => t);
  const dirty = JSON.stringify(strip(rows)) !== saved;
  const mine = rows.filter((r) => r.docType === docType);
  const typeInfo = settings?.docTypes.find((d) => d.key === docType);

  const patch = (key: string, change: Partial<EmailTemplateRow>) =>
    setRows((prev) => prev.map((r) => {
      if (change.isDefault && r.docType === docType) return { ...r, isDefault: r.key === key, ...(r.key === key ? change : {}) };
      return r.key === key ? { ...r, ...change } : r;
    }));

  const add = () => {
    const base = typeInfo?.standard;
    setRows((prev) => [
      ...prev,
      withKey({
        docType,
        name: mine.length ? `Template ${mine.length + 1}` : "Standard",
        subject: base?.subject ?? "{{documentType}} {{documentNumber}} from {{companyName}}",
        body: base?.body ?? "Dear {{customerName}},\n\nPlease find {{documentType}} {{documentNumber}} attached.\n\n{{companyName}}",
        isDefault: mine.length === 0,
      }),
    ]);
  };

  const remove = (key: string) =>
    setRows((prev) => {
      const next = prev.filter((r) => r.key !== key);
      // Keep one default for the type.
      if (next.some((r) => r.docType === docType && r.isDefault)) return next;
      const firstKey = next.find((r) => r.docType === docType)?.key;
      return next.map((r) => (r.key === firstKey ? { ...r, isDefault: true } : r));
    });

  /** Puts {{key}} where the cursor was in the subject or message last edited. */
  const insertPlaceholder = (placeholder: string) => {
    const f = focused.current;
    const token = `{{${placeholder}}}`;
    if (!f) {
      navigator.clipboard?.writeText(token).catch(() => {});
      toast.message(`Copied ${token}. Click in a subject or message to insert it there.`);
      return;
    }
    const row = rows.find((r) => r.key === f.key);
    if (!row) return;
    const text = f.field === "subject" ? row.subject : row.body;
    const start = f.el.selectionStart ?? text.length;
    const end = f.el.selectionEnd ?? text.length;
    patch(f.key, { [f.field]: text.slice(0, start) + token + text.slice(end) });
    requestAnimationFrame(() => {
      f.el.focus();
      f.el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      const { templates } = await saveEmailTemplatesApi(strip(rows));
      setRows(templates.map(withKey));
      setSaved(JSON.stringify(templates));
      toast.success("Email templates saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  if (!enabled) {
    return (
      <PageShell>
        <PageHeader title="Email templates" breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Email templates" }]} />
        <p className="text-sm text-muted-foreground">Email templates are not turned on for this company.</p>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        title="Email templates"
        description="The subject and message sent with invoices, credit notes, debit notes and delivery notes. The default template opens when you press Send email; you can switch template or edit the text before sending."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Email templates" }]}
        sticky
        actions={canEdit ? (
          <Button size="sm" onClick={save} disabled={!dirty || saving}>
            {saving ? <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save templates
          </Button>
        ) : null}
      />
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {!settings && !error ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {settings ? (
        <div className="grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <nav aria-label="Document types" className="space-y-1">
            {settings.docTypes.map((d) => {
              const count = rows.filter((r) => r.docType === d.key).length;
              return (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => setDocType(d.key)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm",
                    docType === d.key ? "bg-muted font-medium" : "hover:bg-muted/60",
                  )}
                >
                  {d.label}
                  <Badge variant="secondary" className="text-[10px]">{count ? `${count}` : "Standard"}</Badge>
                </button>
              );
            })}
          </nav>
          <div className="min-w-0 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Placeholders</CardTitle>
                <CardDescription>Click one to insert it where your cursor is. They fill in from the document when the email opens.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {settings.placeholders.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    title={p.label}
                    disabled={!canEdit}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertPlaceholder(p.key)}
                    className="rounded-full border px-2.5 py-1 font-mono text-xs hover:bg-muted disabled:opacity-60"
                  >
                    {`{{${p.key}}}`}
                  </button>
                ))}
              </CardContent>
            </Card>
            {mine.length === 0 ? (
              <Card>
                <CardContent className="space-y-3 pt-6">
                  <p className="text-sm text-muted-foreground">
                    No templates for {typeInfo?.label.toLowerCase()} yet; emails use the standard text:
                  </p>
                  <pre className="whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-xs">{`Subject: ${typeInfo?.standard.subject ?? ""}\n\n${typeInfo?.standard.body ?? ""}`}</pre>
                </CardContent>
              </Card>
            ) : null}
            {mine.map((row) => (
              <Card key={row.key}>
                <CardContent className="space-y-3 pt-6">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-[12rem] flex-1 space-y-1.5">
                      <Label htmlFor={`name-${row.key}`}>Template name</Label>
                      <Input id={`name-${row.key}`} value={row.name} maxLength={60} disabled={!canEdit} onChange={(e) => patch(row.key, { name: e.target.value })} />
                    </div>
                    <label className="flex h-9 items-center gap-2 text-sm">
                      <input type="radio" name={`default-${docType}`} checked={row.isDefault} disabled={!canEdit} onChange={() => patch(row.key, { isDefault: true })} />
                      Default
                    </label>
                    {canEdit ? (
                      <Button type="button" size="sm" variant="ghost" onClick={() => remove(row.key)} aria-label={`Delete ${row.name}`}>
                        <Icons.Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`subject-${row.key}`}>Subject</Label>
                    <Input
                      id={`subject-${row.key}`}
                      value={row.subject}
                      maxLength={200}
                      disabled={!canEdit}
                      onFocus={(e) => { focused.current = { key: row.key, field: "subject", el: e.currentTarget }; }}
                      onChange={(e) => patch(row.key, { subject: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`body-${row.key}`}>Message</Label>
                    <Textarea
                      id={`body-${row.key}`}
                      rows={8}
                      value={row.body}
                      maxLength={5000}
                      disabled={!canEdit}
                      onFocus={(e) => { focused.current = { key: row.key, field: "body", el: e.currentTarget }; }}
                      onChange={(e) => patch(row.key, { body: e.target.value })}
                    />
                    <p className="text-xs text-muted-foreground">Leave a blank line between paragraphs. The document PDF is attached automatically.</p>
                  </div>
                </CardContent>
              </Card>
            ))}
            {canEdit ? (
              <Button type="button" variant="outline" size="sm" onClick={add}>
                <Icons.Plus className="mr-2 h-4 w-4" />
                Add {typeInfo?.label.toLowerCase()} template
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </PageShell>
  );
}
