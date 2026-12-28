"use client";

import * as React from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveDocumentCuNumberApi } from "@/lib/api/documents";
import { retryKraDocumentApi, signSageHistoryInvoiceApi } from "@/lib/api/kra-integration";
import type { KraSigningRecord } from "@/lib/kra/kra-signing";
import { toast } from "sonner";
import * as Icons from "lucide-react";

type CuDocType = "invoice" | "credit-note" | "debit-note";

/**
 * Sage history in the ERP.
 * - Invoice signed in Sage: type its own CU number so it prints with the CU number and KRA QR.
 * - Invoice not signed in Sage (e.g. the customer has since got a KRA PIN): confirm that, then sign it with KRA.
 * - Credit / debit note: type the ORIGINAL INVOICE's CU number, then sign the note with KRA against it;
 *   KRA returns the note's own CU number and QR.
 */
export function SageCuNumberCard(props: {
  typeKey: CuDocType;
  documentId: string;
  documentNumber?: string;
  kraSigning?: KraSigningRecord | null;
  relatedCuInvoiceNumber?: string;
  canEdit: boolean;
  canSign: boolean;
  onSaved: () => void;
}) {
  return props.typeKey === "invoice" ? <SageInvoiceCu {...props} /> : <SageNoteSign {...props} />;
}

function CuDetails({ kraSigning }: { kraSigning: KraSigningRecord }) {
  return (
    <dl className="grid gap-2">
      <div>
        <dt className="text-muted-foreground">CU invoice number</dt>
        <dd className="font-mono">{kraSigning.cuInvoiceNumber}</dd>
      </div>
      {kraSigning.cuSerialNumber ? (
        <div>
          <dt className="text-muted-foreground">CU serial</dt>
          <dd className="font-mono">{kraSigning.cuSerialNumber}</dd>
        </div>
      ) : null}
      {kraSigning.verifyUrl ? (
        <div>
          <Link href={kraSigning.verifyUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-4 hover:underline">
            Verify on KRA
          </Link>
        </div>
      ) : null}
    </dl>
  );
}

function SageNoteSign({
  typeKey,
  documentId,
  documentNumber,
  kraSigning,
  relatedCuInvoiceNumber,
  canEdit,
  canSign,
  onSaved,
}: React.ComponentProps<typeof SageCuNumberCard>) {
  const label = typeKey === "credit-note" ? "credit note" : "debit note";
  const signed = kraSigning?.status === "signed" && Boolean(kraSigning.cuInvoiceNumber) && !kraSigning.cuEnteredAt;
  const related = relatedCuInvoiceNumber?.trim() ?? "";
  const [editing, setEditing] = React.useState(!related);
  const [cu, setCu] = React.useState(related);
  const [saving, setSaving] = React.useState(false);
  const [signing, setSigning] = React.useState(false);

  React.useEffect(() => {
    setCu(relatedCuInvoiceNumber?.trim() ?? "");
    setEditing(!relatedCuInvoiceNumber?.trim());
  }, [relatedCuInvoiceNumber]);

  const save = async () => {
    if (!cu.trim()) return;
    setSaving(true);
    try {
      await saveDocumentCuNumberApi(typeKey, documentId, { cuInvoiceNumber: cu });
      toast.success(`Invoice CU number saved. Now sign ${documentNumber ?? `this ${label}`} with KRA.`);
      setEditing(false);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The CU number could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const sign = async () => {
    setSigning(true);
    try {
      const { kraSigning: next } = await retryKraDocumentApi(typeKey, documentId);
      if (next.status === "signed") toast.success(`Signed with KRA. CU ${next.cuInvoiceNumber ?? ""}`.trim());
      else if (next.status === "pending") toast.message("Sent to KRA. Refresh in a moment for the CU number.");
      else toast.error(next.errorMessage || "KRA did not sign it.");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "KRA signing failed.");
      onSaved();
    } finally {
      setSigning(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Icons.QrCode className="h-4 w-4" />
          Sign with KRA
        </CardTitle>
        <CardDescription>
          {signed
            ? `This ${label} is signed with KRA. It prints with its CU number and QR code.`
            : `This ${label} came from Sage. Enter the CU number of the original invoice (from the Sage invoice copy), then sign it with KRA to get its own CU number and QR code.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {signed && kraSigning ? (
          <>
            <CuDetails kraSigning={kraSigning} />
            {related ? <p className="text-xs text-muted-foreground">Signed against invoice CU {related}</p> : null}
          </>
        ) : (
          <>
            {related && !editing ? (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-muted-foreground">Original invoice CU number</p>
                  <p className="font-mono">{related}</p>
                </div>
                {canEdit ? (
                  <Button size="sm" variant="ghost" onClick={() => setEditing(true)} disabled={signing}>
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
                  <Label htmlFor="sage-related-cu">Original invoice CU number</Label>
                  <Input
                    id="sage-related-cu"
                    value={cu}
                    onChange={(event) => setCu(event.target.value)}
                    placeholder="e.g. 0040075960000274443"
                    className="font-mono"
                    inputMode="numeric"
                    disabled={saving}
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={saving || !cu.trim()}>
                    {saving ? "Saving…" : "Save"}
                  </Button>
                  {related ? (
                    <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(false)}>
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </form>
            ) : (
              <p className="text-muted-foreground">No original invoice CU number yet.</p>
            )}
            {related && !editing ? (
              canSign ? (
                <Button size="sm" onClick={() => void sign()} disabled={signing}>
                  {signing ? "Signing with KRA…" : `Sign ${label} with KRA`}
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">Someone with finance access must sign it with KRA.</p>
              )
            ) : null}
            {kraSigning?.status === "failed" && kraSigning.errorMessage ? (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{kraSigning.errorMessage}</p>
            ) : null}
            {kraSigning?.status === "pending" ? (
              <p className="text-muted-foreground">Waiting for KRA. Refresh in a moment.</p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function SageInvoiceCu({ typeKey, documentId, documentNumber, kraSigning, canEdit, canSign, onSaved }: React.ComponentProps<typeof SageCuNumberCard>) {
  const current = kraSigning?.cuInvoiceNumber?.trim() ?? "";
  const signedByErp = Boolean(current) && kraSigning?.status === "signed" && !kraSigning?.cuEnteredAt;
  const [mode, setMode] = React.useState<"typed" | "sign">("typed");
  const [confirmed, setConfirmed] = React.useState(false);
  const [signing, setSigning] = React.useState(false);

  const sign = async () => {
    setSigning(true);
    try {
      const { kraSigning: next } = await signSageHistoryInvoiceApi(documentId);
      if (next.status === "signed") toast.success(`Signed with KRA. CU ${next.cuInvoiceNumber ?? next.receiptNumber ?? ""}`.trim());
      else if (next.status === "pending") toast.message("Sent to KRA. Refresh in a moment for the CU number.");
      else toast.error(next.errorMessage || "KRA did not sign it.");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "KRA signing failed.");
      onSaved();
    } finally {
      setSigning(false);
    }
  };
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
      await saveDocumentCuNumberApi(typeKey, documentId, { cuInvoiceNumber: cu, cuSerialNumber: serial });
      toast.success(`CU number saved on ${documentNumber ?? "this invoice"}. It now prints with the KRA QR.`);
      setEditing(false);
      onSaved();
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
          {signedByErp
            ? "This Sage invoice is signed with KRA. It prints with its CU number and QR code."
            : "This invoice came from Sage. If it was signed in Sage, copy its CU details from the Sage copy. If it was never signed (for example the customer has since got a KRA PIN), sign it with KRA here."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {signedByErp && kraSigning ? (
          <CuDetails kraSigning={kraSigning} />
        ) : !current && mode === "sign" ? (
          <div className="grid max-w-xl gap-3">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                disabled={signing}
              />
              <span>
                I confirm {documentNumber ?? "this invoice"} was <strong>not</strong> signed in Sage. Signing an invoice that Sage already signed reports the sale to KRA twice.
              </span>
            </label>
            {kraSigning?.status === "failed" && kraSigning.errorMessage ? (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{kraSigning.errorMessage}</p>
            ) : null}
            {kraSigning?.status === "pending" ? <p className="text-muted-foreground">Waiting for KRA. Refresh in a moment.</p> : null}
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void sign()} disabled={!confirmed || signing}>
                {signing ? "Signing with KRA…" : "Sign invoice with KRA"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setMode("typed")} disabled={signing}>
                It was signed in Sage
              </Button>
            </div>
          </div>
        ) : current && !editing && kraSigning ? (
          <div className="flex items-start justify-between gap-3">
            <CuDetails kraSigning={kraSigning} />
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
        {!current && mode === "typed" && canSign ? (
          <p className="border-t pt-3 text-muted-foreground">
            Never signed in Sage?{" "}
            <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => setMode("sign")}>
              Sign it with KRA instead
            </button>
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
