"use client";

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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuthStore } from "@/stores/auth-store";
import {
  COMPLIANCE_DOCUMENT_TYPES,
  deleteComplianceDocumentApi,
  downloadComplianceDocument,
  fetchComplianceDocumentsApi,
  openComplianceDocument,
  uploadComplianceDocumentApi,
  type ComplianceDocument,
} from "@/lib/api/compliance-documents";

const typeLabel = (value: string) => COMPLIANCE_DOCUMENT_TYPES.find((t) => t.value === value)?.label ?? value;

function sizeLabel(bytes?: number) {
  if (!bytes) return "";
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function dateLabel(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });
}

export default function ComplianceDocumentsPage() {
  const permissions = useAuthStore((s) => s.permissions);
  const canEdit = permissions.includes("admin.settings") || permissions.includes("*");
  const [items, setItems] = React.useState<ComplianceDocument[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [docType, setDocType] = React.useState("kra_pin");
  const [name, setName] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchComplianceDocumentsApi()
      .then((rows) => !cancelled && setItems(rows))
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not load compliance documents."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const upload = async () => {
    if (!file) {
      toast.error("Choose the file to upload.");
      return;
    }
    setUploading(true);
    try {
      const row = await uploadComplianceDocumentApi({ docType, name: name.trim() || typeLabel(docType), notes, file });
      setItems((prev) => [row, ...prev]);
      setName("");
      setNotes("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      toast.success("Document uploaded.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const remove = async (doc: ComplianceDocument) => {
    if (!window.confirm(`Delete ${doc.name}? The file is removed too.`)) return;
    try {
      await deleteComplianceDocumentApi(doc.id);
      setItems((prev) => prev.filter((row) => row.id !== doc.id));
      toast.success("Document deleted.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete.");
    }
  };

  const grouped = COMPLIANCE_DOCUMENT_TYPES.map((t) => ({ ...t, rows: items.filter((row) => row.docType === t.value) })).filter((g) => g.rows.length);

  return (
    <PageShell>
      <PageHeader
        title="Compliance documents"
        description="Keep the company's certificates and registrations in one place: KRA PIN, incorporation, KEBS, permits."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Compliance documents" }]}
        sticky
      />
      <div className="space-y-6 p-6">
        {canEdit ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Upload a document</CardTitle>
              <CardDescription>PDF or photo, up to 12 MB. You can upload several of the same type, e.g. one KEBS certificate per product.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={docType} onValueChange={setDocType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COMPLIANCE_DOCUMENT_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="cd-name">Name</Label>
                <Input id="cd-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={typeLabel(docType)} />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="cd-notes">Notes (optional)</Label>
                <Textarea id="cd-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="e.g. KEBS standardisation mark for maize flour 2kg" />
              </div>
              <div className="flex flex-wrap items-center gap-3 md:col-span-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/pdf,image/*"
                  className="text-sm"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
                <Button onClick={upload} disabled={uploading || !file}>
                  {uploading ? <Icons.Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Icons.Upload className="mr-2 h-4 w-4" />}
                  Upload
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Documents</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : grouped.length === 0 ? (
              <p className="text-sm text-muted-foreground">No documents uploaded yet.</p>
            ) : (
              <div className="space-y-5">
                {grouped.map((group) => (
                  <div key={group.value}>
                    <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{group.label}</div>
                    <div className="divide-y rounded-md border">
                      {group.rows.map((doc) => (
                        <div key={doc.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                          <Icons.FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">{doc.name}</div>
                            <div className="truncate text-xs text-muted-foreground">
                              {[doc.fileName, sizeLabel(doc.sizeBytes), dateLabel(doc.uploadedAt) && `uploaded ${dateLabel(doc.uploadedAt)}`].filter(Boolean).join(" · ")}
                            </div>
                            {doc.notes ? <div className="text-xs text-muted-foreground">{doc.notes}</div> : null}
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              if (!(await openComplianceDocument(doc.id))) toast.error("Could not open the file.");
                            }}
                          >
                            <Icons.Eye className="mr-1 h-4 w-4" /> View
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => void downloadComplianceDocument(doc, (m) => toast.error(m))}>
                            <Icons.Download className="mr-1 h-4 w-4" /> Download
                          </Button>
                          {canEdit ? (
                            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void remove(doc)} aria-label={`Delete ${doc.name}`}>
                              <Icons.Trash2 className="h-4 w-4" />
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </PageShell>
  );
}
