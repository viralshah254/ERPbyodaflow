"use client";

import * as React from "react";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DOC_TYPE_LABELS, fetchSequencesApi, saveSequenceApi } from "@/lib/api/sequences";
import type { SequenceRow } from "@/lib/types/sequences";
import { toast } from "sonner";
import * as Icons from "lucide-react";

const DOC_TYPES = DOC_TYPE_LABELS.map((t) => t.label);

/** "org:branch:hq" → "HQ"; no branch → the counter every branch starts from. */
function branchLabel(branchId?: string): string {
  if (!branchId) return "All branches";
  const code = branchId.split(":branch:").pop() ?? branchId;
  return code.toUpperCase();
}

export default function NumberingSequencesPage() {
  const [rows, setRows] = React.useState<SequenceRow[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const refresh = React.useCallback(async () => {
    setIsLoading(true);
    try {
      setRows(await fetchSequencesApi());
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, []);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SequenceRow | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({
    documentType: "Sales Order",
    prefix: "",
    nextNumber: 1,
    suffix: "",
    padding: 4,
  });

  const openCreate = () => {
    setEditing(null);
    const documentType = DOC_TYPES.find((t) => !rows.some((r) => r.documentType === t)) ?? DOC_TYPES[0];
    setForm({ documentType, prefix: "", nextNumber: 1, suffix: "", padding: 4 });
    setDrawerOpen(true);
  };

  /** Adding a type that already has counters edits those instead (they are what documents use). */
  const onTypeChange = (documentType: string) => {
    const existing = editing ? null : rows.filter((r) => r.documentType === documentType);
    if (existing && existing.length === 1) {
      openEdit(existing[0]);
      return;
    }
    setForm((p) => ({ ...p, documentType }));
  };

  const openEdit = (r: SequenceRow) => {
    setEditing(r);
    setForm({
      documentType: r.documentType,
      prefix: r.prefix,
      nextNumber: r.nextNumber,
      suffix: r.suffix,
      padding: r.padding,
    });
    setDrawerOpen(true);
  };

  const formatExample = () => {
    const n = String(form.nextNumber).padStart(form.padding, "0");
    return `${form.prefix}${n}${form.suffix}`;
  };

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <PageShell>
      <PageHeader
        title="Numbering Sequences"
        description="Document number prefixes, next value, padding"
        breadcrumbs={[
          { label: "Settings", href: "/settings" },
          { label: "Numbering Sequences" },
        ]}
        sticky
        showCommandHint
        actions={
          <Button size="sm" onClick={openCreate}>
            <Icons.Plus className="mr-2 h-4 w-4" />
            Add Sequence
          </Button>
        }
      />
      <div className="p-6">
        <Card>
          <CardHeader>
            <CardTitle>Sequences</CardTitle>
            <CardDescription>
              {isLoading ? "Loading sequence configuration..." : `${rows.length} sequence(s). "Next number" is the number the next document gets.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Document type</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead>Prefix</TableHead>
                  <TableHead>Next number</TableHead>
                  <TableHead>Suffix</TableHead>
                  <TableHead>Padding</TableHead>
                  <TableHead>Example</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const ex = `${r.prefix}${String(r.nextNumber).padStart(r.padding, "0")}${r.suffix}`;
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.documentType}</TableCell>
                      <TableCell>{branchLabel(r.branchId)}</TableCell>
                      <TableCell>{r.prefix}</TableCell>
                      <TableCell>{r.nextNumber}</TableCell>
                      <TableCell>{r.suffix || "—"}</TableCell>
                      <TableCell>{r.padding}</TableCell>
                      <TableCell className="font-mono text-sm">{ex}</TableCell>
                      <TableCell>
                        <Button variant="ghost" size="sm" onClick={() => openEdit(r)}>
                          Edit
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="right" className="w-full">
          <SheetHeader>
            <SheetTitle>{editing ? "Edit sequence" : "Add sequence"}</SheetTitle>
            <SheetDescription>
              {editing
                ? `Numbering for ${branchLabel(editing.branchId)}. The next ${editing.documentType.toLowerCase()} gets the number shown below.`
                : "Applies to every branch. The next document gets the number shown below."}
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label>Document type</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.documentType}
                disabled={!!editing}
                onChange={(e) => onTypeChange(e.target.value)}
              >
                {DOC_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label>Prefix</Label>
              <Input
                value={form.prefix}
                onChange={(e) => setForm((p) => ({ ...p, prefix: e.target.value }))}
                placeholder="e.g. SO-"
              />
            </div>
            <div className="space-y-2">
              <Label>Next number</Label>
              <Input
                type="number"
                value={form.nextNumber}
                min={1}
                onChange={(e) => setForm((p) => ({ ...p, nextNumber: Math.max(1, parseInt(e.target.value, 10) || 1) }))}
              />
            </div>
            <div className="space-y-2">
              <Label>Suffix (optional)</Label>
              <Input
                value={form.suffix}
                onChange={(e) => setForm((p) => ({ ...p, suffix: e.target.value }))}
                placeholder="e.g. -FY25"
              />
            </div>
            <div className="space-y-2">
              <Label>Padding</Label>
              <Input
                type="number"
                value={form.padding}
                min={0}
                max={12}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10);
                  setForm((p) => ({ ...p, padding: Number.isNaN(n) ? 0 : Math.min(12, Math.max(0, n)) }));
                }}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Next number issued: <span className="font-mono">{formatExample()}</span>. Numbers already used
              by a document are skipped.
            </p>
          </div>
          <SheetFooter className="mt-6">
            <Button variant="outline" onClick={() => setDrawerOpen(false)}>Cancel</Button>
            <Button
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await saveSequenceApi({
                    documentType: form.documentType,
                    ...(editing?.branchId ? { branchId: editing.branchId } : {}),
                    prefix: form.prefix,
                    nextNumber: form.nextNumber,
                    suffix: form.suffix,
                    padding: form.padding,
                  });
                  toast.success(editing ? "Sequence updated." : "Sequence created.");
                  setDrawerOpen(false);
                  await refresh();
                } catch (error) {
                  toast.error((error as Error).message);
                } finally {
                  setSaving(false);
                }
              }}
            >
              {editing ? "Save" : "Create"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}
