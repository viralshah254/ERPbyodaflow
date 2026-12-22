"use client";

import * as React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveDocumentCuNumberApi } from "@/lib/api/documents";
import type { KraSigningRecord } from "@/lib/kra/kra-signing";
import { toast } from "sonner";
import * as Icons from "lucide-react";

type CuDocType = "invoice" | "credit-note" | "debit-note";

/**
 * Sage history was signed by the old control unit outside the ERP. Typing its CU number here makes the
 * document print with the CU number and KRA QR, like a document signed in the ERP.
 */
export function SageCuNumberCard({
  typeKey,
  documentId,
  documentNumber,
  kraSigning,
  canEdit,
  onSaved,
}: {
  typeKey: CuDocType;
  documentId: string;
  documentNumber?: string;
  kraSigning?: KraSigningRecord | null;
  canEdit: boolean;
  onSaved: (kraSigning: KraSigningRecord | null | undefined) => void;
}) {
  const current = kraSigning?.cuInvoiceNumber?.trim() ?? "";
  const typed = Boolean(kraSigning?.cuEnteredAt);
  // A number from ERP signing is final; a typed one may be corrected.
  const locked = Boolean(current) && !typed;
  const [editing, setEditing] = React.useState(!current);
  const [cu, setCu] = React.useState(current);
  const [serial, setSerial] = React.useState(kraSigning?.cuSerialNumber ?? "");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setCu(kraSigning?.cuInvoiceNumber?.trim() ?? "");
    setSerial(kraSigning?.cuSerialNumber ?? "");
    setEditing(!kraSigning?.cuInvoiceNumber?.trim());
  }, [kraSigning?.cuInvoiceNumber, kraSigning?.cuSerialNumber]);

  const save = async () => {
    if (!cu.trim()) return;
    setSaving(true);
    try {
      const result = await saveDocumentCuNumberApi(typeKey, documentId, { cuInvoiceNumber: cu, cuSerialNumber: serial });
      toast.success(`CU number saved on ${documentNumber ?? "this document"}. It now prints with the KRA QR.`);
      setEditing(false);
      onSaved(result.kraSigning);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The CU number could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Icons.QrCode className="h-4 w-4" />
          Sage CU number
        </CardTitle>
        <CardDescription>
          This document came from Sage and was signed there. Copy the CU details from the Sage copy so it prints with them and the KRA QR code.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {current && !editing ? (
          <div className="flex items-start justify-between gap-3">
            <dl className="grid gap-2">
              <div>
                <dt className="text-muted-foreground">CU invoice number</dt>
                <dd className="font-mono">{current}</dd>
              </div>
              {kraSigning?.cuSerialNumber ? (
                <div>
                  <dt className="text-muted-foreground">CU serial</dt>
                  <dd className="font-mono">{kraSigning.cuSerialNumber}</dd>
                </div>
              ) : null}
            </dl>
            {canEdit && !locked ? (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                Correct
              </Button>
            ) : null}
          </div>
        ) : canEdit ? (
          <form
            className="grid max-w-md gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="sage-cu-number">CU invoice number</Label>
              <Input
                id="sage-cu-number"
                value={cu}
                onChange={(event) => setCu(event.target.value)}
                placeholder="e.g. 0040075960000284988"
                className="font-mono"
                inputMode="numeric"
                disabled={saving}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sage-cu-serial">CU serial number (optional)</Label>
              <Input
                id="sage-cu-serial"
                value={serial}
                onChange={(event) => setSerial(event.target.value)}
                placeholder="e.g. KRAMW004202110007596 10.11.2026 12:00:00"
                className="font-mono"
                disabled={saving}
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={saving || !cu.trim()}>
                {saving ? "Saving…" : "Save CU number"}
              </Button>
              {current ? (
                <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              ) : null}
            </div>
          </form>
        ) : (
          <p className="text-muted-foreground">No CU number recorded yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
